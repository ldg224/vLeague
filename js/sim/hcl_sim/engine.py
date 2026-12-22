"""The match engine: one physical world advanced in 0.1 s ticks.

Continuity rules the engine never breaks (and `validate.py` checks):
* Players move with limited speed and acceleration. Nobody teleports during play.
* The ball is either held (at the holder's feet), free (moving under physics), or dead
  (out of play). It only becomes held when a player physically reaches it.
* Every change of holder produces a `control` event saying how it happened.
"""

import math
import random

from . import physics, tactics, decisions
from .config import (PITCH_LENGTH, PITCH_WIDTH, GOAL_Y1, GOAL_Y2, GOAL_HEIGHT, BOX_DEPTH, BOX_Y1, BOX_Y2,
                     TICK, HALF_SECONDS, PERIODS, DEFAULT_FPS, MAX_PLAYER_SPEED, TUNING, PENALTY_SPOT, SIX_DEPTH, SIX_Y1, SIX_Y2)
from .geometry import clamp, dist, unit, seg_point_dist, sigmoid, rotate
from .models import Ball
from . import rating as match_rating
from . import items as match_items

# Boosted captain (S-33): about how long a match lasts on the clock (for the captain's live rating).
BOOST_MATCH_SECONDS = 99 * 60

KICK_TYPES = ('pass', 'shoot', 'cross', 'clear')
OFFSIDE_EXEMPT = ('throw', 'goal_kick', 'corner')
SPEEDS = (1.3, 2.5, 5.0)  # walk, jog, run; sprint = vmax


class Match:
    def __init__(self, home, away, seed=1, fps=DEFAULT_FPS, info=None):
        self.home, self.away = home, away
        home.side, away.side = 0, 1
        self.players = home.players + away.players
        for i, p in enumerate(self.players):
            p.idx = i
            p.side = 0 if p in home.players else 1
            p.setup_physical()
        self.rng = random.Random(seed)
        self.seed = seed
        self.fps = fps
        self.info = info or {}

        self.ball = Ball()
        self.tick = 0
        self.t = 0.0
        self.period = 0
        self.period_start = 0.0
        self.added = None
        self.phase = 'dead'
        self.restart = None
        self.restart_kind = None
        self.restart_targets = {}
        self._corner_jobs = (None, {})
        self.possession = None
        self.poss_id = 0
        self.score = [0, 0]
        self.shootout = None            # S-52: the penalty shootout of a knockout match level after extra time
        self.events = []
        self.frames = []
        self.periods = []
        self.next_frame = 0.0
        self.pending_pass = None
        self.pending_shot = None
        self.loose_shot = None   # B-55: a shot on target just blocked or parried, until someone controls the ball or it goes dead
        self._box_roles = {}
        self._shot_t = {0: [], 1: []}   # Engine 0.5.5 shots: per side, match times of its shots (decisions._shot_selection)
        self._unset_cache = [None, False]   # 0.5.8: ((time, side), defence caught out) (Match._defence_unset)
        self._open_ball = {0: False, 1: False}   # S-40 (0.5.4): per side, the other team's carrier has time on the ball (Match._update_targets)
        self.offside_flags = set()
        self._held = {}                 # player id -> [spell start, last seen carrying]
        self.last_pass_to = {}          # player id -> (passer, poss_id) of the last completed pass they received
        self.next_chaser_update = 0.0
        self.stoppages = 0.0            # seconds of stoppage accumulated this half
        self.poss_time = [0.0, 0.0]
        self.in_play_time = 0.0
        self.gk_dive = {}               # gk idx -> dive plan
        # Test matches (the Editor's Test tab): events the office asked for at set minutes, e.g. a penalty at 30' or a red card at 60'.
        # [{'minute': 30, 'team': 'home'|'away', 'kind': 'penalty_scored'|'penalty_saved'|'penalty_missed'|'yellow'|'red'|'second_yellow'}]
        self.script = [dict(x, done=False) for x in sorted(self.info.get('script') or [], key=lambda x: int(x.get('minute', 1)))]
        self.only_script_goals = bool(self.info.get('only_script_goals'))   # no goals except the scripted penalties: an exact scoreline
        self.pending_goals = []         # open-play goals the office asked for: [{'side': 0 | 1, 'since': minute}]; that team's next shot is forced in
        self.protect_next = False       # the shot about to be struck can't be touched in flight: True = by nobody, 'field' = by no outfield player (a scripted goal)
        self.sure_next = False          # the shot about to be struck is a routine save the keeper always makes (an exact-score test's unscripted shot on target)
        self.scripted_goal = False      # a scripted scored penalty is in flight, so the goal counts in an exact-score test
        self.force_pen = None           # the outcome the next penalty must have ('scored' | 'saved' | 'missed'), or None

    # ---------- helpers ----------

    def team_of(self, p):
        return self.home if p.side == 0 else self.away

    def other(self, team):
        return self.away if team is self.home else self.home

    def _update_mood(self):
        """The score and the clock lean on how a team plays (0.4.0): from minute TUNING['mood_from_min'] a team behind chases the game more and more
        (quicker, more direct, higher line, more pressing, more shots: Team.tactic and decisions._shot_option), and a team ahead protects its lead
        a little (the opposite, at TUNING['mood_protect'] of the strength). Level, nothing changes."""
        if not self.period:
            return
        base, length, _ = PERIODS[self.period]
        gm = base + min(max(0.0, self.t - self.period_start), length) / 60
        late = clamp((gm - TUNING['mood_from_min']) / (90 - TUNING['mood_from_min']), 0.0, 1.0)
        for team in (self.home, self.away):
            d = self.score[team.side] - self.score[1 - team.side]
            team.mood = late * (1.0 if d < 0 else -TUNING['mood_protect'] if d > 0 else 0.0)
        # Engine 0.5.5 shots: a side well on top (many shots in the last few minutes) settles into patient possession (Team.tactic).
        if TUNING['top_from'] < 99:
            for team in (self.home, self.away):
                ts = self._shot_t[team.side]
                recent = 0
                for t in reversed(ts):
                    if self.t - t > TUNING['sel_window']:
                        break
                    recent += 1
                team.on_top = clamp((recent - TUNING['top_from']) / TUNING['top_span'], 0.0, 1.0)

    def offside_x(self, team):
        return tactics.offside_line(team, self.other(team).players)

    def clock(self):
        el = self.t - self.period_start
        start_min, length, _ = PERIODS.get(self.period, PERIODS[1])
        secs = start_min * 60 + el
        if el <= length:
            minute = str(int(secs // 60) + 1)
        else:
            minute = f'{start_min + length // 60}+{int((el - length) // 60) + 1}'
        return f'{int(secs // 60):02d}:{int(secs % 60):02d}', minute

    def ev(self, kind, p=None, team=None, x=None, y=None, **fields):
        clock, minute = self.clock()
        e = {'id': len(self.events), 't': round(self.t, 2), 'period': self.period, 'clock': clock,
             'minute': minute, 'type': kind}
        if p is not None:
            e['team'] = p.team
            e['player'] = p.id
        elif team is not None:
            e['team'] = team.code
        e['x'] = round(p.x if x is None and p is not None else (x if x is not None else self.ball.x), 1)
        e['y'] = round(p.y if y is None and p is not None else (y if y is not None else self.ball.y), 1)
        e['poss'] = self.poss_id
        e.update(fields)
        if kind == 'shot' and e.get('team') in (self.home.code, self.away.code):
            self._shot_t[0 if e['team'] == self.home.code else 1].append(self.t)
        self.events.append(e)
        return e

    def in_own_box(self, p, x=None, y=None):
        ax, ay = self.team_of(p).to_att(p.x if x is None else x, p.y if y is None else y)
        return ax <= BOX_DEPTH and BOX_Y1 <= ay <= BOX_Y2

    # ---------- main loop ----------

    def run(self, on_progress=None):
        """Play the match. `on_progress(fraction)` is called now and then with 0..1."""
        first_home_dir = self.rng.choice((1, -1))
        first_kick = self.rng.choice((self.home, self.away))
        # S-52: a knockout match (info['knockout']) level after 90 minutes plays two halves of extra time, then a penalty shootout.
        # A league match draws a fresh random number only when it is a knockout, so league results are unchanged.
        # A fixture with a stage (league finals EF/SF/GF/TP, cup SF/GF) is a knockout; info['knockout'] forces it either way.
        knockout = bool(self.info.get('knockout', self.info.get('stage')))
        period = 0
        while True:
            period += 1
            if period == 3:
                if not knockout or self.score[0] != self.score[1]:
                    break
                first_home_dir = self.rng.choice((1, -1))   # a new toss for extra time
                first_kick = self.rng.choice((self.home, self.away))
                for team in (self.home, self.away):
                    self._extra_time_subs(team)
            if period == 5:
                if self.score[0] == self.score[1]:
                    self._shootout()
                break
            self.home.direction = first_home_dir if period % 2 == 1 else -first_home_dir
            self.away.direction = -self.home.direction
            kicker = first_kick if period % 2 == 1 else self.other(first_kick)
            self._start_period(period, kicker)
            length = PERIODS[period][1]
            while not self._period_over():
                self._tick()
                if on_progress and self.tick % 500 == 0:
                    el = self.t - self.period_start
                    done = PERIODS[period][0] * 60 + min(el, length)
                    on_progress(min(0.99, done / (120 * 60 if period > 2 else 90 * 60 + 180)))
            self._resolve_pass('end_of_period')
            self._record_frame(force=True)
            self.ev('period_end', team=None, x=self.ball.x, y=self.ball.y)
            self.periods[-1]['end_t'] = round(self.t, 2)
            self.periods[-1]['added_minutes'] = self.added
        return self

    def _extra_time_subs(self, team):
        """S-52: before extra time each team brings on up to TUNING['et_subs'] fresh players from its bench for its most tired outfield
        players, like for like (same position), so a tired side is not stuck for 30 more minutes. The engine makes no substitutions in
        the 90 minutes."""
        bench = [p for p in team.bench if p.position != 'GK']
        tired = sorted((p for p in team.active() if not p.is_gk and p.energy < TUNING['et_sub_energy']), key=lambda p: (p.energy, p.id))
        made = 0
        for out in tired:
            if made >= TUNING['et_subs']:
                break
            sub = max((p for p in bench if p.position == out.position), key=lambda p: (p.ability, p.id), default=None)
            if sub is None:
                continue
            bench.remove(sub)
            team.bench.remove(sub)
            out.sent_off = True     # off the pitch for good (output counts his minutes from the substitution event)
            out.chasing = False
            sub.slot, sub.line, sub.side = out.slot, out.line, team.side
            sub.idx = len(self.players)
            sub.seat = (52.5 + (-4 if team.side == 0 else 4), -1.5)
            sub.x, sub.y = sub.seat
            sub.setup_physical()
            team.players.append(sub)
            self.players.append(sub)
            self.ev('substitution', sub, off=out.id, reason='extra_time')
            made += 1

    def _shootout(self):
        """S-52: a penalty shootout. Five kicks each, then sudden death; it ends as soon as one side cannot be caught. Each side uses as
        many takers as the side with fewer players on the pitch has (the best by finishing and composure; its named penalty taker first,
        the keeper last), and goes round them again if it gets that far. The kicks are worked out, not played on the pitch: they are
        listed in the result (shootout goals are not goals: they don't change the score or any player's goals)."""
        rng = self.rng
        n = min(len(self.home.active()), len(self.away.active()))

        def order(team):
            ps = team.active()
            named = next((p for p in ps if p.id == team.takers.get('penalty')), None)
            out = sorted((p for p in ps if not p.is_gk and p is not named),
                         key=lambda p: (-(p.a('finishing') + 0.6 * p.a('composure')), p.id))
            out = ([named] if named and not named.is_gk else []) + out
            gks = [p for p in ps if p.is_gk]
            return (out + gks)[:n] if len(out) >= n else out + gks[:n - len(out)]

        takers = {0: order(self.home), 1: order(self.away)}
        keeper = {s: next((p for p in t.active() if p.is_gk), None) for s, t in ((0, self.home), (1, self.away))}
        first = rng.choice((0, 1))
        goals, taken, kicks = [0, 0], [0, 0], []
        rnd = 0
        while True:
            rnd += 1
            for side in (first, 1 - first):
                p = takers[side][(taken[side]) % len(takers[side])]
                gk = keeper[1 - side]
                save = (gk.a('reflexes') + gk.a('diving')) / 2 if gk else 0.0
                score = (TUNING['shootout_base'] + 0.16 * (p.a('finishing') - 0.5) + 0.12 * (p.a('composure') - 0.5)
                         - 0.14 * (save - 0.5) - 0.05 * (1 - p.energy) - (0.25 if p.is_gk else 0.0))
                r = rng.random()
                outcome = 'scored' if r < score else 'saved' if gk and r < score + 0.7 * (1 - score) else 'missed'
                taken[side] += 1
                goals[side] += outcome == 'scored'
                kicks.append({'round': rnd, 'team': (self.home, self.away)[side].code, 'player': p.id, 'keeper': gk.id if gk else None,
                              'outcome': outcome, 'score': [goals[0], goals[1]]})
                # Decided: one side can't catch up even scoring all its remaining kicks of the first five.
                if rnd <= 5:
                    left = [5 - taken[0], 5 - taken[1]]
                    if goals[0] + left[0] < goals[1] or goals[1] + left[1] < goals[0]:
                        break
            else:
                if rnd >= 5 and taken[0] == taken[1] and goals[0] != goals[1]:
                    break
                continue
            break
        winner = 0 if goals[0] > goals[1] else 1
        self.shootout = {'home': goals[0], 'away': goals[1], 'winner': (self.home, self.away)[winner].code, 'first': (self.home, self.away)[first].code,
                         'kicks': kicks}
        self.ev('shootout_end', team=(self.home, self.away)[winner], x=52.5, y=34, home=goals[0], away=goals[1])

    def _start_period(self, period, kicker):
        self.period = period
        self.period_start = self.t
        self.added = None
        self.stoppages = 0.0
        self.periods.append({'period': period, 'start_t': round(self.t, 2),
                             'home_attacks': 'right' if self.home.direction == 1 else 'left'})
        for team in (self.home, self.away):
            if period == 2 and team.mods and team.mods.oranges and team.mods.set('oranges', (match_items.ORANGES, match_items.ORANGES, frozenset())):
                team.mods.refresh(team)   # Half-time oranges (S-53): the whole team, the second half
        for p in self.players:
            if period in (2, 3):   # half-time, and the short break before extra time (S-52)
                p.energy = min(1.0, p.energy + (0.3 if period == 2 else TUNING['et_break_recovery']) * (1 - p.energy))
            p.vx = p.vy = 0.0
            p.action = None
            p.run_until = 0
        taker = self._kickoff_taker(kicker)
        targets = tactics.setpiece_targets('kickoff', kicker, self.other(kicker), (52.5, 34), taker, 52.5)
        for p, (x, y) in targets.items():
            p.x, p.y = x, y
            p.fx = 1.0 if self.team_of(p).direction == 1 else -1.0
            p.fy = 0.0
        for p in self.players:
            if p.sent_off:
                p.x, p.y = 30 + p.idx * 2, -3
        self.ev('period_start', team=kicker, x=52.5, y=34)
        self._start_restart('kickoff', kicker, (52.5, 34), (1.0, 3.0), taker=taker)
        self._record_frame(force=True)

    def _kickoff_taker(self, team):
        fw = [p for p in team.active() if p.line == 'FWD'] or [p for p in team.active() if not p.is_gk]
        return max(fw, key=lambda p: (p.slot in ('ST', 'LST', 'CAM'), p.attrs['passing']))

    def _period_over(self):
        el = self.t - self.period_start
        _, length, (least, most) = PERIODS[self.period]
        if el < length:
            return False
        if self.added is None:
            self.added = int(clamp(least + self.stoppages / 60 * length / HALF_SECONDS + self.rng.uniform(0, 1.5), least, most))
            self.ev('added_time', team=None, minutes=self.added)
        limit = length + self.added * 60
        if el < limit:
            return False
        if self.phase == 'dead' and self.restart and self.restart['kind'] != 'penalty':
            return True
        if self.phase == 'play' and 35 < self.ball.x < 70:
            return True
        return el > limit + 25

    # ---------- scripted events (test matches) ----------

    def _minute_now(self):
        return PERIODS[self.period][0] + int((self.t - self.period_start) // 60) + 1

    def _script_tick(self):
        if self.phase != 'play' or self.restart_kind == 'penalty':
            return
        minute = self._minute_now()
        pg = next((g for g in self.pending_goals if minute >= g['since'] + 6 or (self.period == 2 and g['since'] <= 45)), None)
        if pg:
            # The team never got a shot away in time: a scored penalty instead, so the goal still happens.
            self.pending_goals.remove(pg)
            self._script_fire({'minute': minute}, self.home if pg['side'] == 0 else self.away, 'penalty_scored')
            return
        for it in self.script:
            if it['done'] or (int(it.get('minute', 1)) <= 45) != (self.period == 1) or minute < int(it.get('minute', 1)):
                continue
            team = self.home if it.get('team') in ('home', self.home.code) else self.away
            kind = it.get('kind', '')
            if kind.startswith('penalty'):
                # A penalty waits for the team to have the ball near the box (so the foul isn't at the halfway line), but not for long.
                ax, _ = team.to_att(self.ball.x, self.ball.y)
                if not (self.possession is team and ax > 72) and minute < int(it.get('minute', 1)) + 4:
                    continue
            if self._script_fire(it, team, kind):
                it['done'] = True
            break

    def _script_fire(self, it, team, kind):
        b = self.ball
        opp = self.other(team)
        if kind.startswith('penalty'):
            att = min((p for p in team.active() if not p.is_gk), key=lambda p: dist(p.x, p.y, b.x, b.y), default=None)
            dfn = min((p for p in opp.active() if not p.is_gk), key=lambda p: dist(p.x, p.y, att.x, att.y), default=None) if att else None
            if att is None or dfn is None:
                return True
            self.ev('foul', dfn, on=att.id, x=att.x, y=att.y)
            self.stoppages += 4
            self.force_pen = kind.split('_', 1)[1] if '_' in kind else 'scored'
            self._start_restart('penalty', team, team.from_att(PITCH_LENGTH - PENALTY_SPOT, 34), (8, 14))
            return True
        if kind == 'goal':
            self.pending_goals.append({'side': team.side, 'since': self._minute_now()})
            return True
        if kind == 'keeper_red':   # a test match can send the keeper off (the backup keeper comes on)
            kind, it = 'red', dict(it, keeper=True)
        if kind in ('yellow', 'red', 'second_yellow'):
            pool = [p for p in team.active() if not p.is_gk]
            if kind == 'red' and it.get('keeper'):
                pool = [p for p in team.active() if p.is_gk]
            if kind == 'yellow':
                pool = [p for p in pool if p.yellow == 0]
            elif kind == 'second_yellow':
                booked = [p for p in pool if p.yellow == 1]
                if not booked:   # nobody booked yet: the first yellow now, the second three minutes later
                    first = [p for p in pool if p.yellow == 0]
                    if first:
                        self._script_card(min(first, key=lambda p: dist(p.x, p.y, b.x, b.y)), opp, 'yellow')
                    it['minute'] = int(it.get('minute', 1)) + 3
                    return False
                pool = booked
            if not pool:
                return True
            self._script_card(min(pool, key=lambda p: dist(p.x, p.y, b.x, b.y)), opp, kind)
            return True
        return True

    def _script_card(self, o, opp, card):
        victim = min(opp.active(), key=lambda p: dist(p.x, p.y, o.x, o.y), default=None)
        if victim is not None:
            self._foul(o, victim, False, force_card=card)

    def _mods_check(self, team):
        """Once a match minute, for a team with the Boosted Captain or a Team talk (S-33, S-53, items.py). Uses no random numbers, so a
        match without either plays exactly as before.
        Boosted Captain: while the captain's live rating is below 6.0, every teammate plays at -0.5. The rating is rating.py's (as
        js/live-rating.js) without the out-of-position penalty, read only from what has happened so far.
        Team talk: from the 75th minute, while the team is behind, everyone plays at +0.3."""
        m = team.mods
        m.next += 60.0
        changed = False
        b = team.boost
        if b:
            cap = b['captain']
            # B-48: the same FotMob-style rating as the match file's (rating.py), on the events so far, without the out-of-position penalty.
            view = {'players': [{'id': p.id, 'team': p.team, 'slot': p.slot, 'position': p.position} for p in self.players],
                    'teams': {side: {'code': t.code, 'formation': t.formation} for side, t in (('home', self.home), ('away', self.away))},
                    'periods': self.periods, 'events': self.events}
            rating = match_rating.ratings(view, t=self.t, end=BOOST_MATCH_SECONDS, penalty=False)[cap.id]
            down = round(rating, 1) < 6.0
            if down:
                b['low_minutes'] += 1
            b['down'] = down
            changed |= m.set('boost', (match_items.BOOST_DROP, match_items.BOOST_DROP, frozenset({str(cap.id)})) if down else None)
        if m.talk:
            on = self._game_minute() >= match_items.TALK_FROM_MINUTE and self.score[team.side] < self.score[1 - team.side]
            if on:
                m.talk_minutes += 1
            changed |= m.set('team_talk', (match_items.TALK, match_items.TALK, frozenset()) if on else None)
        if changed:
            m.refresh(team)

    def _game_minute(self):
        """Minutes played on the match clock (0 to 90; added time counts as 45 or 90)."""
        if not self.period:
            return 0.0
        return ((0 if self.period == 1 else HALF_SECONDS) + min(max(0.0, self.t - self.period_start), HALF_SECONDS)) / 60

    def _tick(self):
        self.tick += 1
        self.t = self.tick * TICK
        for team in (self.home, self.away):
            if team.mods and (team.boost or team.mods.talk) and self.t >= team.mods.next:
                self._mods_check(team)
        if self.tick % 10 == 0:
            self._update_mood()
        b = self.ball
        if self.script:
            self._script_tick()
        if self.phase == 'dead':
            if self.restart.get('offside'):
                self._offside_ball()
            self._dead_update()
        else:
            if b.holder is not None:
                self._carrier_update(b.holder)
            if b.holder is not None and not b.in_hands and self.phase == 'play':
                self._duel_update(b.holder)
            if b.holder is None and self.phase == 'play':
                prev = (b.x, b.y, b.z)
                physics.step(b)
                self._free_ball_contacts(prev)
                if b.holder is None and self.phase == 'play':
                    self._check_boundaries(prev)
                f = b.flight
                if b.holder is None and self.phase == 'play' and f and f.get('kind') == 'shot' and b.z < 0.05 and b.speed() < 2.0:
                    # A shot that dies on the pitch (stops short of the goal line) is a loose ball: anyone may chase and play it.
                    # Before 0.5.5.1 nobody chased a ball in a shot's flight, so one that stopped inside the field froze the match
                    # until the end of the half (CFC v PRF, 8 Dec 2026: 42:46 to half-time).
                    if self.pending_shot is not None and not self.pending_shot.get('on_target'):
                        self._resolve_shot('off_target')
                    b.flight = {'kind': 'loose', 'kicker': f.get('kicker'), 'receiver': None, 'event': None, 't': self.t}
            if self.phase == 'play':
                self.in_play_time += TICK
                if self.possession is not None:
                    self.poss_time[self.possession.side] += TICK
        self._update_targets()
        self._move_players()
        if b.holder is not None:
            self._attach_ball(b.holder)
        self._record_frame()

    # ---------- on-ball ----------

    def _attach_ball(self, p):
        b = self.ball
        if b.in_hands:
            b.x, b.y, b.z = p.x + p.fx * 0.3, p.y + p.fy * 0.3, 1.2 if p.is_gk else 2.0
        else:
            b.x, b.y, b.z = p.x + p.fx * 0.45, p.y + p.fy * 0.45, 0.0
        b.vx, b.vy, b.vz = p.vx, p.vy, 0.0

    def _carrier_update(self, p):
        t = self.t
        # How long this player has had the ball (a spell ends when he hasn't been the carrier for half a second).
        spell = self._held.get(p.id)
        if spell is None or t - spell[1] > 0.5:
            spell = self._held[p.id] = [t, t]
        spell[1] = t
        p.held_for = t - spell[0]
        act = p.action
        if act and act['kind'] in KICK_TYPES:
            if t >= p.kick_at:
                p.action = None
                self._kick(p, act)
            return
        if act and act['kind'] == 'shield':
            if dist(p.x, p.y, *act['target']) < 0.8 or t >= p.decide_at:
                p.action = None
                p.decide_at = t
            return
        if act and act['kind'] == 'dribble':
            near = min((dist(p.x, p.y, o.x, o.y) for o in self.other(self.team_of(p)).active()), default=99)
            if act.get('clear') and t < p.decide_at and dist(p.x, p.y, *act['target']) >= 0.8:
                return      # 0.5.6: in the clear he keeps running though a chaser is at his shoulder (stopping to think every half second let them back)
            if dist(p.x, p.y, *act['target']) < 0.8 or t >= p.decide_at or (near < 1.4 and t - act['at'] > 0.35):
                p.action = None
                p.decide_at = t
            if not act.get('clear'):
                return      # (in the clear he decides again in his stride, without a step of braking)
        if t < p.decide_at:
            return
        ctx, opt = decisions.choose(self, p, self.rng)
        if opt is None:
            p.decide_at = t + 0.4
            return
        opt['at'] = t
        if opt['kind'] == 'dribble':
            p.action = opt
            p.decide_at = t + self.rng.uniform(0.6, 1.1)
        elif opt['kind'] == 'hold':
            p.action = None
            o = min(self.other(self.team_of(p)).active(), key=lambda o: dist(p.x, p.y, o.x, o.y), default=None)
            duel = o is not None and dist(p.x, p.y, o.x, o.y) < TUNING['duel_r']
            if duel and TUNING['shield_turn']:
                # 0.5.5: in a duel he keeps it by turning his back on his man and carrying it away from him, not by standing still.
                ux, uy, _ = unit(p.x - o.x, p.y - o.y)
                if abs(ux) + abs(uy) < 1e-6:
                    ux, uy = -p.fx, -p.fy
                step = TUNING['shield_step']
                p.action = {'kind': 'shield', 'at': t, 'target': (clamp(p.x + ux * step, 2.0, PITCH_LENGTH - 2.0), clamp(p.y + uy * step, 2.0, PITCH_WIDTH - 2.0))}
            if duel and TUNING['duel_rethink']:
                p.decide_at = t + self.rng.uniform(*TUNING['duel_rethink'])
            else:
                p.decide_at = t + self.rng.uniform(0.3, 0.6) * (1 + TUNING['tempo_time'] * (0.5 - self.team_of(p).tactic('tempo')))
        else:
            p.action = opt
            p.kick_at = t + opt['windup']

    def _kick(self, p, opt, header=False, z0=None):
        b = self.ball
        T = self.team_of(p)
        rng = self.rng
        kind = opt['kind']
        ctx_pressure = decisions.pressure_on(*T.to_att(p.x, p.y), [(*T.to_att(o.x, o.y), 0, o) for o in self.other(T).active()])
        z_start = opt.get('z0', 0.0) if z0 is None else z0
        b.x, b.y = (b.x, b.y) if b.holder is p or header else (p.x, p.y)
        restart = self.restart_kind
        subtype = opt.get('subtype') or kind
        if restart in ('corner', 'goal_kick', 'free_kick', 'kickoff') and kind != 'shoot':
            subtype = restart
        e = None

        # A passer who sees his receiver is offside as he is about to strike the ball holds it and looks again (vision decides
        # how often he notices). Without this the intended receiver was flagged offside far more often than in real matches.
        rcv = opt.get('receiver')
        if rcv is not None and kind != 'shoot' and not header and subtype not in OFFSIDE_EXEMPT:
            line = self.offside_x(T)
            bax, _ = T.to_att(b.x, b.y)
            qax, _ = T.to_att(rcv.x, rcv.y)
            # S-40: the further offside he is, the more obvious it is (offside_obvious per metre).
            if qax > line + 0.1 and qax > bax and qax > PITCH_LENGTH / 2 \
                    and rng.random() < 0.45 + 0.5 * p.a('vision') + TUNING['offside_obvious'] * (qax - line):
                p.action = None
                p.decide_at = self.t + 0.3
                return

        if kind == 'shoot':
            e = self._shoot(p, opt, header=header, z0=z_start, pressure=min(ctx_pressure, 1.5))
        else:
            tx, ty = opt['target']
            dx, dy = tx - b.x, ty - b.y
            d = math.hypot(dx, dy)
            skill = p.a('crossing') if kind == 'cross' else (max(p.a('kicking'), p.a('passing')) if p.is_gk else p.a('passing'))
            if header:
                skill = p.a('heading') * 0.8
            if opt.get('loft'):
                angle = opt['loft']
                err = TUNING['loft_error'] * (1.4 - skill) * d * (1.6 if header else 1.0) * (1 + 0.5 * min(ctx_pressure, 1))
                tx2, ty2 = tx + rng.gauss(0, err), ty + rng.gauss(0, err * 0.8)
                d2 = max(3.0, math.hypot(tx2 - b.x, ty2 - b.y))
                # S-40: a cross is struck to come down past its target, so it reaches the runner there at head height (cross_overshoot; the
                # speed was worked out for that in decisions._cross_options, but recomputing it here for the target alone used to undo it).
                carry = TUNING['cross_overshoot'] if kind == 'cross' else 0.0
                speed = physics.loft_speed_for(d2 + carry, angle, z0=z_start) or opt['speed']
                vx, vy, vz = physics.launch_velocity(tx2 - b.x, ty2 - b.y, speed, angle)
            else:
                sigma = (TUNING['pass_error_base'] + TUNING['pass_error_skill'] * (1 - skill)
                         + TUNING['pass_error_pressure'] * min(ctx_pressure, 1.0)) * (1.8 if header else 1.0)
                ang = math.radians(rng.gauss(0, sigma))
                ux, uy = rotate(dx / (d or 1), dy / (d or 1), ang)
                speed = opt['speed'] * (1 + rng.gauss(0, TUNING['pass_power_error'] * (1.5 - skill)))
                vx, vy, vz = ux * speed, uy * speed, 0.0
                if header:
                    vz = speed * 0.25
            b.vx, b.vy, b.vz = vx, vy, vz
            b.z = z_start
            etype = 'clearance' if kind == 'clear' else 'pass'
            e = self.ev(etype, p, subtype=subtype, end_x=round(tx, 1), end_y=round(ty, 1),
                        receiver_intended=opt['receiver'].id if opt.get('receiver') else None,
                        height='high' if opt.get('loft') else 'ground', header=header or None,
                        expected_success=round(opt['p'], 2) if 'p' in opt else None)
            if etype == 'pass':
                e['outcome'] = None
                self.pending_pass = e
            # Snapshot who is offside at the moment the ball is played.
            self.offside_flags = set()
            if subtype not in OFFSIDE_EXEMPT:
                line = self.offside_x(T)
                bax, _ = T.to_att(b.x, b.y)
                for q in T.active():
                    qax, _ = T.to_att(q.x, q.y)
                    if q is not p and qax > line + 0.1 and qax > bax and qax > PITCH_LENGTH / 2:
                        self.offside_flags.add(q.id)
            self.offside_team = T

        if restart in ('throw_in', 'corner', 'goal_kick', 'free_kick', 'penalty', 'kickoff') and e is not None:
            e['restart'] = restart
        b.holder = None
        b.in_hands = False
        b.last_touch = p
        b.flight = {'kind': 'shot' if kind == 'shoot' else subtype, 'kicker': p, 'receiver': opt.get('receiver'),
                    'event': e, 't': self.t, 'x0': b.x, 'y0': b.y, 'fk': kind == 'shoot' and restart == 'free_kick', 'protected': kind == 'shoot' and self.protect_next, 'sure': kind == 'shoot' and self.sure_next}
        self.protect_next = False
        self.sure_next = False
        p.touch_ready_at = self.t + 0.4
        self.restart_kind = None
        if kind != 'shoot':
            self._gk_watch_flight(T)

    def _gk_watch_flight(self, T):
        """S-40 (30 Nov 2026): a cross, long ball or clearance by T that is on its way into the other side's goal is read and gone for by the
        keeper as he would a shot. Only shots used to set his dive, so he stood and watched an overhit cross drop in under the bar (about one
        match in twelve had a goal 'from a cross' struck from 30-80 m out, and they won Goal of the week week after week)."""
        b = self.ball
        gk = next((q for q in self.other(T).active() if q.is_gk), None)
        if gk is None:
            return
        gx = PITCH_LENGTH if T.direction == 1 else 0.0
        path = physics.predict(b.x, b.y, b.z, b.vx, b.vy, b.vz, 5.0, every=0.1)
        cross = None
        for tt, x, y, z, _ in path:
            if (T.direction == 1 and x >= PITCH_LENGTH) or (T.direction == -1 and x <= 0):
                cross = (tt, y, z)
                break
        if cross is None or not (GOAL_Y1 - 0.5 < cross[1] < GOAL_Y2 + 0.5 and cross[2] < GOAL_HEIGHT + 0.3):
            return
        reaction = self._gk_reaction(gk, cross[2])
        pl = self._plane_point([(0.0, b.x, b.y, b.z)] + [(tt, x, y, z) for tt, x, y, z, _ in path], gk.x, gx)
        err = self.rng.gauss(0, TUNING['gk_read_error'] + 0.9 * (1.0 - gk.a('gk_positioning')))
        read_y = (pl[1] if pl else cross[1]) + err
        plan = {'at': self.t + reaction, 'y': clamp(read_y, GOAL_Y1 - 0.5, GOAL_Y2 + 0.5), 'until': self.t + max(reaction + 1.4, cross[0] + 0.8)}
        # A dropping ball: he gets back toward his line to meet it where it comes down within his reach (the first point on its path,
        # in front of the line, low enough for his hands and that he can get to in time), instead of watching it loop over his head.
        met = False
        for tt, x, y, z, _ in path:
            if tt >= cross[0] - 0.05:
                break
            if tt < reaction or z > TUNING['gk_reach_high'] - 0.2 or abs(x - gx) > 6.0:
                continue
            ty = clamp(y + err, GOAL_Y1 - 0.5, GOAL_Y2 + 0.5) if abs(x - gx) < 2.5 else y + err   # out from his line a diagonal ball is still wide of the post
            if reaction + math.hypot(x - gk.x, ty - gk.y) / (TUNING['gk_dive_speed'] * 0.9) <= tt:
                plan['x'], plan['y'] = x, ty
                plan['until'] = self.t + max(plan['until'] - self.t, tt + 0.8)
                met = True
                break
        if not met:
            # No such point he is sure to reach: he backpedals toward where it crosses his line anyway, to tip it over or meet it there.
            plan['x'] = gx - (0.8 if gx == PITCH_LENGTH else -0.8)
            plan['y'] = clamp(cross[1] + err, GOAL_Y1 - 0.5, GOAL_Y2 + 0.5)
        self.gk_dive[gk.idx] = plan

    @staticmethod
    def _plane_point(pts, kx, gx):
        """Where a ball on the path `pts` [(t, x, y, z)...] passes the keeper's own depth, kx: (t, y, z), or None if it never does before the line."""
        sgn = 1 if gx == PITCH_LENGTH else -1
        for i in range(1, len(pts)):
            (t0, x0, y0, z0), (t1, x1, y1, z1) = pts[i - 1], pts[i]
            if sgn * (x1 - kx) >= 0 and sgn * (x0 - kx) < 0:
                f = (kx - x0) / (x1 - x0) if x1 != x0 else 1.0
                return t0 + (t1 - t0) * f, y0 + (y1 - y0) * f, z0 + (z1 - z0) * f
            if sgn * (x1 - gx) >= 0:
                break
        return None

    def _gk_reaction(self, gk, z):
        """Seconds from the strike to the keeper's first move: his reflexes, plus a little longer to read and jump for a ball going high."""
        return TUNING['gk_reaction'] + 0.15 * (1 - gk.a('reflexes')) + (TUNING['gk_high_delay'] if z > 1.5 else 0.0)

    def _shot_height(self, p, header, gk, gx, calm=0.0):
        """Where up the goal this shot is aimed (metres at the line). Headers keep their old spread. A footed shot is a low drive along the
        ground, a drive at keeper height, or (more often from a good finisher or a good long-range shot) placed high into the top corner.
        Higher shots are harder to keep on target, so they are only taken where the shooter has the quality for them."""
        rng = self.rng
        if header:
            return rng.choice((rng.uniform(0.15, 0.6), rng.uniform(0.3, 2.1)))
        quality = 0.5 * p.a('finishing') + 0.5 * p.a('long_shots')
        high = TUNING['shot_high_base'] + TUNING['shot_high_skill'] * quality
        high *= 1.0 - 0.6 * calm   # B-45: one on one, a finisher with time passes it low past the keeper rather than smashing it at the top corner
        mid = TUNING['shot_mid_share']
        r = rng.random()
        if r < high:
            return rng.uniform(1.6, 2.3)
        if r < high + mid * (1 - high):
            return rng.uniform(0.6, 1.5)
        return rng.uniform(0.1, 0.6)

    def _unsaveable_aim(self, gk, gx, speed, z0):
        """The corner to aim a scripted goal at: (y, z, margin), the margin being how far (metres) the ball stays out of this keeper's reach at the
        nearest point, given where he stands now, his reaction and his dive speed. A keeper who reads the shot perfectly is assumed."""
        b = self.ball
        best = (34.0, 1.0, -9.0)
        reach = TUNING['gk_reach_dive']
        cands = [(y, z) for y in (GOAL_Y1 + 0.45, GOAL_Y2 - 0.45) for z in (0.2, 0.6, 1.1, 1.9)]
        self.rng.shuffle(cands)
        for ay_, az_ in cands:
            dx, dy = gx - b.x, ay_ - b.y
            d = math.hypot(dx, dy)
            t_flight = d / (speed * 0.93)
            vz = (az_ - z0 + 0.5 * physics.GRAVITY * t_flight * t_flight) / t_flight
            h = math.sqrt(max(speed * speed - vz * vz, 1.0))
            path = physics.predict(b.x, b.y, z0, dx / d * h, dy / d * h, vz, 4.0, every=0.1)
            pts = [(0.0, b.x, b.y, z0)] + [(tt, x, y, z) for tt, x, y, z, _ in path]
            cross = None
            for i in range(1, len(pts)):
                if (gx == PITCH_LENGTH and pts[i][1] >= gx) or (gx == 0 and pts[i][1] <= gx):
                    cross = i
                    break
            if cross is None or not (GOAL_Y1 < pts[cross][2] < GOAL_Y2) or pts[cross][3] >= GOAL_HEIGHT:
                continue
            if gk is None:
                return ay_, az_, 9.0
            react = self._gk_reaction(gk, pts[cross][3])
            pl = self._plane_point(pts, gk.x, gx)
            ty = clamp(pl[1] if pl else pts[cross][2], GOAL_Y1 - 0.5, GOAL_Y2 + 0.5)
            margin = 9.0
            for i in range(1, cross + 1):
                (t0, x0, y0, z0_), (t1, x1, y1, z1_) = pts[i - 1], pts[i]
                for k in range(4):
                    f = k / 4.0
                    tt = t0 + (t1 - t0) * f
                    bx_, by_, bz_ = x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, z0_ + (z1_ - z0_) * f
                    if bz_ >= 2.65:
                        continue
                    move = max(0.0, tt - react) * TUNING['gk_dive_speed']
                    ky = gk.y + clamp(ty - gk.y, -move, move)
                    margin = min(margin, math.hypot(bx_ - gk.x, by_ - ky) - reach)
            if margin > best[2]:
                best = (ay_, az_, margin)
        return best

    def _shoot(self, p, opt, header=False, z0=0.0, pressure=0.0):
        b = self.ball
        T = self.team_of(p)
        rng = self.rng
        gx = PITCH_LENGTH if T.direction == 1 else 0.0
        finishing = p.a('heading') if header else p.a('finishing')
        penalty = opt.get('subtype') == 'penalty'
        if T.mods and T.mods.deadball and not header and (penalty or self.restart_kind == 'free_kick'):
            finishing = min(0.99, finishing + match_items.DEADBALL_FINISHING)   # Dead-ball socks (S-53): a penalty or a direct free kick
        gk = next((q for q in self.other(T).active() if q.is_gk), None)
        forced = self.force_pen if penalty else None
        self.force_pen = None
        pg = next((g for g in self.pending_goals if g['side'] == T.side), None) if forced is None and not penalty else None
        if pg:
            forced = 'scored'; self.pending_goals.remove(pg)   # the goal the office asked for
        self.scripted_goal = forced == 'scored'
        self.protect_next = False
        self.sure_next = False
        if penalty and forced is None and self.only_script_goals:
            forced = 'missed'   # a penalty nobody asked for does not score in an exact-score test

        # Aim: inside a post, usually away from the keeper; better finishers aim tighter.
        inset = 0.35 + 0.9 * (1 - finishing)
        d_goal = math.hypot(gx - b.x, 34 - b.y)
        # Outfield pressure only: the keeper coming out is what a one on one is, not a reason to snatch at it.
        opps_out = [(*T.to_att(o.x, o.y), 0, o) for o in self.other(T).active() if not o.is_gk]
        press_out = decisions.pressure_on(*T.to_att(p.x, p.y), opps_out)
        # B-45: time and space close in, with a clear sight of goal (nobody in the way): a one on one, not a shot through a crowd.
        # S-40: a first-time volley is never an unhurried, placed finish, however much space he has.
        clear = not header and not penalty and opt.get('subtype') != 'volley' and d_goal < TUNING['shot_calm_range'] \
            and decisions.blockers_in_cone(*T.to_att(b.x, b.y), opps_out) == 0
        calm = clear * (1.0 - clamp(press_out, 0.0, 1.0))
        inset += TUNING['shot_calm_inset'] * calm   # B-45: with time he picks a spot inside the post and passes it there, not at the post
        if gk and rng.random() < 0.75 + 0.2 * calm:
            side = GOAL_Y1 if gk.y > 34 else GOAL_Y2
        else:
            side = rng.choice((GOAL_Y1, GOAL_Y2))
        if penalty:
            inset += TUNING['pen_inset']   # nobody aims a penalty at the post itself
        aim_y = side + inset if side == GOAL_Y1 else side - inset
        if penalty and rng.random() < 0.12:
            aim_y = 34 + rng.uniform(-0.8, 0.8)
        aim_z = self._shot_height(p, header, gk, gx, calm)
        keeper_guess = None
        power = 0.55 + 0.45 * rng.random() * (0.5 + 0.5 * finishing)
        speed = (11 + 5 * finishing) if header else (19 + 13 * power * (0.7 + 0.3 * finishing))
        if forced == 'scored' and penalty:
            aim_y = (GOAL_Y1 + 0.5) if side == GOAL_Y2 else (GOAL_Y2 - 0.5)
            keeper_guess = (GOAL_Y2 - 1.2) if aim_y < 34 else (GOAL_Y1 + 1.2)   # a penalty that goes in: he dives the other way
            aim_z = rng.uniform(0.3, 1.6)
            self.protect_next = True
        elif forced == 'scored':
            # A goal the office asked for is a real beaten keeper: of the corners (and a harder strike if the pace of the shot is not enough),
            # the one he can least get to given where he stands, his reaction and his dive speed. He goes the right way and is still beaten.
            # Only if no corner is out of his reach does the ball become untouchable, and then he is wrong-footed rather than watching it
            # go through his hands.
            aim_y = aim_z = margin = None
            for sp in (speed, max(speed, 31.0), 34.0):
                ay_, az_, m_ = self._unsaveable_aim(gk, gx, sp, z0)
                if margin is None or m_ > margin:
                    aim_y, aim_z, margin, speed = ay_, az_, m_, sp
                if m_ >= 0.4:
                    break
            keeper_guess = aim_y
            if margin >= 0.25:
                self.protect_next = 'field'
            else:
                self.protect_next = True
                keeper_guess = (GOAL_Y2 - 1.2) if aim_y < 34 else (GOAL_Y1 + 1.2)
        elif forced == 'saved':
            aim_y = 34 + rng.uniform(-1.4, 1.4); aim_z = rng.uniform(0.3, 0.9)
            keeper_guess = aim_y                                                  # he picks the right corner
        elif forced == 'missed':
            aim_y = (GOAL_Y1 - 3.0) if rng.random() < 0.5 else (GOAL_Y2 + 3.0); aim_z = rng.uniform(0.4, 1.2)
        elif self.only_script_goals and not penalty:
            if gk and not header and rng.random() < 0.45:
                # Open play never scores in an exact-score test, but a real shot on target is still made: straight at a keeper who always saves it.
                aim_y = clamp(gk.y + rng.uniform(-0.9, 0.9), GOAL_Y1 + 0.6, GOAL_Y2 - 0.6); aim_z = rng.uniform(0.25, 1.1)
                keeper_guess = aim_y; self.sure_next = True
            else:
                aim_y = (GOAL_Y1 - 4.0) if rng.random() < 0.5 else (GOAL_Y2 + 4.0)

        dx, dy = gx - b.x, aim_y - b.y
        d = math.hypot(dx, dy)
        sigma = TUNING['shot_error_base'] + TUNING['shot_error_skill'] * (1 - finishing) + TUNING['shot_error_pressure'] * pressure
        if header:
            sigma += TUNING['header_error_extra']
            # S-40 (0.5.3): a header is aimed by turning the ball coming in, like a volley: a corner or a square cross headed toward goal is
            # turned about 90 degrees and is much harder to place than one glanced on. Free headers scored 1.4 times their xG (from corners 42%).
            s_in = math.hypot(b.vx, b.vy)
            if TUNING['header_turn_err'] and s_in > 1.0 and d > 0.1:
                turn = math.degrees(math.acos(clamp((b.vx * dx + b.vy * dy) / (s_in * d), -1.0, 1.0))) / 90.0
                sigma += TUNING['header_turn_err'] * min(turn, 2.0) * (1.3 - finishing)
        if opt.get('subtype') == 'volley':
            sigma += TUNING['volley_error_extra']   # S-40: hitting a cross first time is harder to place (volleys went in 65% of the time)
            # S-40 (30 Nov 2026): how hard a first-time volley is depends on the ball coming in: its pace and how far he has to turn it toward
            # goal (a square cross is turned about 90 degrees). Volleys from crosses scored 30% and from corners 47% (real about 10-15%).
            s_in = math.hypot(b.vx, b.vy)
            if s_in > 1.0 and d > 0.1:
                turn = math.degrees(math.acos(clamp((b.vx * dx + b.vy * dy) / (s_in * d), -1.0, 1.0))) / 90.0
                pace = max(0.0, s_in - 8.0) / 10.0
                sigma += (TUNING['ft_turn_err'] * min(turn, 2.0) + TUNING['ft_pace_err'] * pace) * (1.3 - finishing)
        if penalty:
            sigma *= TUNING['pen_error']
        elif aim_z > 1.5 and not header:
            sigma *= TUNING['shot_high_error']   # going for the top corner: more shots miss, so it pays off only for the good finisher
        sigma *= 1.0 - TUNING['shot_clear_calm'] * calm   # B-45: an unhurried finish close in is placed, not snatched
        if forced or (self.only_script_goals and not penalty and not header):
            sigma = 0.0
        sigma *= 1 + max(0.0, d - 18) / 40
        ang = math.radians(rng.gauss(0, sigma))
        ux, uy = rotate(dx / d, dy / d, ang)
        t_flight = d / (speed * 0.93)
        vz = (aim_z - z0 + 0.5 * physics.GRAVITY * t_flight * t_flight) / t_flight
        vz += rng.gauss(0, speed * math.tan(math.radians(sigma)) * (TUNING['shot_error_height'] + TUNING['shot_error_height_long'] * min(1.0, max(0.0, (d - 12) / 20))))
        h = math.sqrt(max(speed * speed - vz * vz, 1.0))
        b.vx, b.vy, b.vz = ux * h, uy * h, vz
        b.z = z0

        # Where will it cross the goal line (ignoring deflections)?
        cross = None
        path = physics.predict(b.x, b.y, b.z, b.vx, b.vy, b.vz, 4.0, every=0.1)
        for tt, x, y, z, _ in path:
            if (T.direction == 1 and x >= PITCH_LENGTH) or (T.direction == -1 and x <= 0):
                cross = (tt, y, z)
                break
        on_target = bool(cross and GOAL_Y1 < cross[1] < GOAL_Y2 and cross[2] < GOAL_HEIGHT)

        ax, ay = T.to_att(b.x, b.y)
        opps = [(*T.to_att(o.x, o.y), 0, o) for o in self.other(T).active()]
        xg = decisions.expected_goals(ax, ay, header=header, pressure=pressure,
                                      blockers=decisions.blockers_in_cone(ax, ay, opps), penalty=penalty, rate=True)
        assist = None
        last = self.last_pass_to.get(p.id)
        if last and last[1] == self.poss_id:
            assist = last[0].id
        e = self.ev('shot', p, xg=round(xg, 3), on_target=on_target, body='head' if header else 'foot',
                    subtype=opt.get('subtype', 'open'), speed=round(speed, 1), assist_candidate=assist, outcome=None,
                    end_y=round(cross[1], 2) if cross else None, end_z=round(cross[2], 2) if cross else None)
        self.pending_shot = e
        if self.pending_pass is not None and self.pending_pass.get('outcome') is None:
            self.pending_pass = None

        if gk and cross:
            reaction = self._gk_reaction(gk, cross[2])
            if penalty:
                guess = rng.choice((GOAL_Y1 + 1.2, 34.0, GOAL_Y2 - 1.2)) if rng.random() >= TUNING['pen_read'] else cross[1]
                if keeper_guess is not None:
                    guess = keeper_guess
                self.gk_dive[gk.idx] = {'at': self.t + (TUNING['pen_gk_delay'] if keeper_guess is None else 0.0), 'y': guess, 'until': self.t + 1.5}
            else:
                # Keeper reads the shot with an error that shrinks with positioning skill.
                # Nobody reads the exact spot at the strike: the error is smaller for a positioning-minded keeper and larger for a harder-hit shot.
                pl = self._plane_point([(0.0, b.x, b.y, b.z)] + [(tt, x, y, z) for tt, x, y, z, _ in path], gk.x, gx)
                ref_y = pl[1] if pl else cross[1]   # he has to be where the ball passes HIS depth, not where it will later cross the line
                read_y = ref_y + rng.gauss(0, (TUNING['gk_read_error'] + 0.9 * (1.0 - gk.a('gk_positioning'))) * (0.7 + speed / 35.0))
                if keeper_guess is not None:
                    read_y = keeper_guess
                plan = {'at': self.t + reaction, 'y': clamp(read_y, GOAL_Y1 - 0.5, GOAL_Y2 + 0.5),
                        'until': self.t + max(reaction + 1.4, cross[0] + 0.8)}
                # B-26: a keeper steps to meet a shot he can reach (a slow or central one) instead of only sliding along his line: the first point
                # on the ball's path, in front of the line, that he can get to in time at his dive speed.
                if keeper_guess is None:
                    line_x = PITCH_LENGTH if T.direction == 1 else 0.0
                    for tt, x, y, z, _ in path:
                        if tt >= cross[0] - 0.05:
                            break
                        if tt < reaction or z > 2.3 or abs(x - line_x) > 11.0:
                            continue
                        ty = clamp(y + (plan['y'] - cross[1]), GOAL_Y1 - 0.5, GOAL_Y2 + 0.5) if abs(x - line_x) < 2.5 else y
                        if reaction + math.hypot(x - gk.x, ty - gk.y) / (TUNING['gk_dive_speed'] * 0.9) <= tt:
                            plan['x'], plan['y'] = x, ty
                            plan['until'] = self.t + max(plan['until'] - self.t, tt + 0.8)
                            break
                self.gk_dive[gk.idx] = plan
        return e

    # ---------- free ball ----------

    def _reach(self, q, z, hands):
        if hands:
            dive = self.gk_dive.get(q.idx)
            ext = TUNING['gk_reach_dive'] if dive and self.t >= dive['at'] else TUNING['gk_reach_stand']
            return ext if z < TUNING['gk_reach_high'] else 0.0
        # B-45: a defender throws himself in front of a shot (a stretched leg or the body), so he gets to more of them than a pass.
        # Only for a man already goal-side of the shooter (in the line of it); one coming across from the side cannot throw himself into it.
        f = self.ball.flight or {}
        extra = 0.0
        if f.get('kind') == 'shot' and f.get('kicker') is not None:
            kt = self.team_of(f['kicker'])
            if kt.to_att(q.x, q.y)[0] > kt.to_att(f.get('x0', f['kicker'].x), f.get('y0', f['kicker'].y))[0] + 0.5:
                extra = TUNING['shot_block_reach']
        if z < 0.6:
            # Harder to get a foot to a fast ball.
            sp = math.hypot(self.ball.vx, self.ball.vy)
            return 0.95 - clamp((sp - 10) * 0.03, 0.0, 0.35) + extra
        if z < 1.7:
            return 0.6 + extra
        if z < 2.75:
            return 0.5 + 0.1 * q.a('heading')
        return 0.0

    def _gk_hands_allowed(self, q):
        if not q.is_gk or not self.in_own_box(q):
            return False
        f = self.ball.flight
        # Back-pass rule: no hands from a teammate's deliberate kick or throw-in. A headed one is allowed, as in the laws (B-56, 0.5.5.2).
        if f and f.get('kicker') is not None and f['kicker'].side == q.side and f['kind'] not in ('shot', 'deflection', 'loose', 'header'):
            return False
        return True

    def _free_ball_contacts(self, prev):
        b = self.ball
        f = b.flight or {}
        prot = f.get('protected')
        if prot is True:
            return   # a scripted goal no corner of which the keeper is beaten by: nobody gets a touch
        px, py, pz = prev
        cands = []
        for q in self.players:
            if q.sent_off or self.t < q.touch_ready_at:
                continue
            if f.get('kind') == 'shot' and q.side == f['kicker'].side:
                continue
            if prot == 'field' and not q.is_gk:
                continue   # a scripted goal: no outfield player gets in the way; the keeper is simply beaten
            dh, tp = seg_point_dist(px, py, b.x, b.y, q.x, q.y)
            if dh > 2.0:
                continue
            if tp <= 0.0 and (b.vx - q.vx) * (q.x - px) + (b.vy - q.vy) * (q.y - py) <= 0.0 and not (q.is_gk and self._gk_hands_allowed(q)):
                # The ball is already past him (or beside him) and moving away faster than he is: he can't get a foot to it. Without
                # this a presser standing next to the passer touched almost every pass struck away from him (0.4.0).
                continue
            z = pz + (b.z - pz) * tp
            hands = self._gk_hands_allowed(q)
            r = self._reach(q, z, hands)
            if dh <= r:
                cands.append((dh, q, z, hands, tp))
        if not cands:
            return

        # Aerial duel: players from both teams competing for a high ball.
        high = [c for c in cands if c[2] >= 1.5 and not c[3]]
        if len(high) >= 2 and len({c[1].side for c in high}) == 2 and not any(c[3] for c in cands):
            def power(c):
                q = c[1]
                return q.a('heading') * 0.6 + q.a('strength') * 0.3 + q.a('agility') * 0.1 + self.rng.gauss(0, 0.18)
            ranked = sorted(high, key=power, reverse=True)
            winner, loser = ranked[0], next(c for c in ranked if c[1].side != ranked[0][1].side)
            self._set_ball_at(px, py, pz, winner[4], winner[2])
            if self.rng.random() < 0.06 + 0.08 * loser[1].a('aggression'):
                # A push or a leading arm in the challenge.
                self._foul(loser[1], winner[1], False)
                return
            self.ev('aerial_duel', winner[1], won=True, opponent=loser[1].id)
            self._header(winner[1])
            return

        cands.sort(key=lambda c: (c[0], self.rng.random()))
        dh, q, z, hands, tp = cands[0]
        self._set_ball_at(px, py, pz, tp, z)
        d = self._cross_challenger(q, f, z) if not hands else None
        if d is not None:
            q, dh = d, 0.0
        self._contact(q, z, hands, dh)

    def _cross_challenger(self, q, f, z):
        """S-40: an attacker meeting a cross or corner in the box has defenders around him who attack the ball too (jumping, stretching,
        stepping across). Each one close enough gets a go at winning it first; the winner's touch is played as his (header away, a
        clearance, or he takes it). None if the attacker gets there."""
        r = TUNING['cross_contest_r']
        kicker = f.get('kicker')
        if r <= 0 or f.get('kind') not in ('cross', 'corner') or kicker is None or kicker.side != q.side or q.is_gk:
            return None
        T = self.team_of(q)
        ax, ay = T.to_att(q.x, q.y)
        if not (ax > PITCH_LENGTH - BOX_DEPTH - 2 and BOX_Y1 - 2 < ay < BOX_Y2 + 2):
            return None
        air = z >= 1.2
        def power(p):
            return (0.5 * p.a('heading') + 0.3 * p.a('strength') + 0.2 * p.a('agility')) if air \
                else (0.6 * p.a('marking') + 0.4 * p.a('tackling'))
        mine = power(q)
        base = TUNING['cross_def_base'] + (TUNING['corner_def_bonus'] if f.get('kind') == 'corner' else 0.0)
        near = sorted((o for o in self.other(T).active() if not o.is_gk and self.t >= o.touch_ready_at - 0.3
                       and dist(o.x, o.y, q.x, q.y) < r), key=lambda o: dist(o.x, o.y, q.x, q.y))
        for o in near[:3]:
            close = 1.0 - 0.5 * dist(o.x, o.y, q.x, q.y) / r   # right on him: full chance; at the edge of reach: half
            p = clamp((base + TUNING['cross_def_skill'] * (power(o) - mine)) * close, 0.05, 0.9)
            if self.rng.random() < p:
                if air:
                    self.ev('aerial_duel', o, won=True, opponent=q.id)
                return o
        if near and air:
            self.ev('aerial_duel', q, won=True, opponent=near[0].id)
        return None

    def _set_ball_at(self, px, py, pz, tp, z):
        b = self.ball
        b.x, b.y = px + (b.x - px) * tp, py + (b.y - py) * tp
        b.z = max(0.0, z)

    def _contact(self, q, z, hands, dh):
        b = self.ball
        f = b.flight or {}
        rng = self.rng
        kicker = f.get('kicker')
        speed = b.speed()
        v_rel = math.sqrt((b.vx - q.vx) ** 2 + (b.vy - q.vy) ** 2 + b.vz ** 2)
        teammate = kicker is not None and kicker.side == q.side

        # A ball just struck past a defender standing next to the kicker: he may get a block
        # in, but mostly the kicker plays it around him. No clean control from point-blank range.
        if kicker is not None and not teammate and self.t - f.get('t', -9) < 0.3 and f.get('kind') != 'shot':
            if rng.random() < (TUNING['pass_block_base'] + 0.15 * q.a('marking')) * (TUNING['pass_block_fwd'] if q.line in ('FWD', 'AM') else TUNING['pass_block_mid'] if q.line == 'MID' else 1.0):
                self.ev('block', q)
                self._resolve_pass('intercepted', q)
                # Blocked crosses keep going roughly the same way (often behind for a corner).
                self._deflect(q, 0.3, 0.6, 30 if f.get('kind') in ('cross', 'corner') else 60)
                if f.get('kind') in ('cross', 'corner'):
                    self._maybe_behind(q, TUNING['behind_block'])
            else:
                q.touch_ready_at = self.t + 0.4
            return

        # Offside: a flagged attacker becomes involved.
        if teammate and q.id in self.offside_flags and f.get('kind') not in ('shot', 'deflection', 'loose') + OFFSIDE_EXEMPT:
            self.ev('offside', q)
            self._resolve_pass('offside')
            other = self.other(self.team_of(q))
            b = self.ball
            z, vx, vy, vz = b.z, b.vx, b.vy, b.vz
            spot, taker = self._offside_spot(other, q)
            self._start_restart('free_kick', other, spot, (8, 15), taker=taker, offside=True)
            # B-43: the flag doesn't freeze the ball in mid-air. The attacker's touch takes the pace off it and it drops and rolls
            # to a stop (stepped in _tick while the ball is dead) before the taker places it.
            b.z, b.vx, b.vy, b.vz = z, vx * 0.1, vy * 0.1, min(vz, 0.0)
            return

        # Shots
        if f.get('kind') == 'shot':
            if hands:
                self._save_attempt(q, z, dh, speed)
            else:
                p_block = TUNING['shot_block_base'] + 0.3 * q.a('marking')
                if f.get('fk'):
                    p_block *= TUNING['fk_block_mult']   # B-54 (0.5.4): a free kick is struck up and over the wall, not through it
                if rng.random() < p_block:
                    self._resolve_shot('blocked')
                    self.ev('block', q)
                    # B-45: his keeper was set for the shot; with it blocked he gets up and reads the ball again instead of finishing a dive
                    # for a shot that never came (blocked shots were trickling in past him as own goals).
                    for gk in self.team_of(q).active():
                        if gk.is_gk:
                            self.gk_dive.pop(gk.idx, None)
                    # Blocked shots lose most of their pace and glance off the defender's body, off the line of the shot (often behind for a corner).
                    self._deflect(q, 0.15, 0.45, 50, min_deg=TUNING['shot_block_turn'])
                    self._maybe_behind(q, TUNING['behind_block'])
                else:
                    q.touch_ready_at = self.t + 0.6
            return

        # Headers (outfield, no hands): redirect instead of controlling.
        if z >= 1.7 and not hands:
            self._header(q)
            return

        # First-time finish from a low cross in the box.
        T = self.team_of(q)
        ax, ay = T.to_att(q.x, q.y)
        if (f.get('kind') in ('cross', 'corner') and teammate and ax > PITCH_LENGTH - BOX_DEPTH
                and BOX_Y1 < ay < BOX_Y2 and z < 1.7):
            xg = decisions.expected_goals(ax, ay)
            if rng.random() < clamp(xg * TUNING['volley_xg_mult'], 0.15, TUNING['volley_max']):   # S-40: how often he hits it first time
                self._resolve_pass('complete', q)
                self._kick(q, {'kind': 'shoot', 'subtype': 'volley'}, header=False, z0=z)
                return

        # Control attempt
        pressure = decisions.pressure_on(ax, ay, [(*T.to_att(o.x, o.y), 0, o) for o in self.other(T).active()])
        if hands:
            logit = 3.4 + 2.2 * (q.a('handling') - 0.5) - 0.12 * max(0.0, v_rel - 12)
        else:
            # 0.4.0: a professional kills a soft ball at thigh or chest height, or a dropping ball, most of the time. The penalties
            # here (with the challenger counted twice, through pressure and again as a contest) made about one reception in seven
            # of a lofted pass a miscontrol, mostly of slow balls (2-7 m/s relative) and fed the loose-ball ping-pong.
            logit = (TUNING['first_touch_base'] + 2.6 * (q.a('first_touch') - 0.5) - 0.2 * max(0.0, v_rel - 7)
                     - 0.6 * min(pressure, 1.5) - (0.6 if z > 0.6 else 0.0))
            if f.get('kind') in ('long', 'gk_kick', 'clearance', 'cross', 'corner', 'free_kick', 'goal_kick'):
                # Dropping balls are harder to kill, especially with an opponent challenging.
                contest = any(dist(o.x, o.y, q.x, q.y) < 1.8 for o in self.other(T).active())
                logit -= 0.2 + (0.5 if contest else 0.0)
            if not teammate and f.get('receiver') is not None and v_rel > 9:
                logit -= 0.7     # reading and cutting out a pass is harder than receiving it
        if rng.random() < sigmoid(logit):
            # Picking up the other side's clearance is a recovery, not an interception (nobody was meant to receive it).
            live_pass = f.get('kind') not in ('deflection', 'loose', 'clearance') and speed > 9.0
            how = 'catch' if hands else ('reception' if teammate and f.get('kind') not in ('deflection', 'loose') else
                                         'interception' if kicker is not None and not teammate and live_pass else 'recovery')
            self._gain(q, how, hands=hands)
        else:
            self.ev('miscontrol' if teammate else 'deflection', q)
            if teammate:
                self._resolve_pass('complete', q)
            else:
                self._resolve_pass('intercepted', q)
            self._deflect(q, 0.25, 0.55, 55)
            if not teammate and f.get('kind') in ('cross', 'corner', 'shot'):
                self._maybe_behind(q, TUNING['behind_miscue'])

    def _maybe_behind(self, q, p):
        """0.4.0: a defender's touch on a cross, corner or shot near his own goal often goes behind for a corner, as in real matches (where most
        corners come from blocked crosses and shots). Called after a deflection: with chance p, the ball is sent toward his own goal line, always
        wide of the posts (never an own goal), at a deadened pace."""
        T = self.team_of(q)
        b = self.ball
        ax, ay = T.to_att(q.x, q.y)
        if ax > 25 or self.rng.random() >= p:
            return
        ty = GOAL_Y2 + self.rng.uniform(2.5, 12) if ay > PITCH_WIDTH / 2 else GOAL_Y1 - self.rng.uniform(2.5, 12)
        wx, wy = T.from_att(-3.0, ty)
        ux, uy, _ = unit(wx - b.x, wy - b.y)
        sp = max(7.0, math.hypot(b.vx, b.vy) * self.rng.uniform(0.45, 0.75))
        b.vx, b.vy = ux * sp, uy * sp

    def _deflect(self, q, lo, hi, spread_deg, min_deg=0.0):
        b = self.ball
        rng = self.rng
        k = rng.uniform(lo, hi)
        ang = rng.gauss(0, spread_deg)
        ang += math.copysign(min_deg, ang)
        vx, vy = rotate(b.vx * k, b.vy * k, math.radians(ang))
        b.vx, b.vy = vx, vy
        b.vz = abs(b.vz) * 0.3 + (rng.uniform(0, 2.5) if b.z > 0.3 else 0.0)
        b.last_touch = q
        b.flight = {'kind': 'deflection', 'kicker': q, 'receiver': None, 'event': None, 't': self.t}
        q.touch_ready_at = self.t + 0.5
        self._set_possession(self.team_of(q))

    def _header(self, q):
        b = self.ball
        T = self.team_of(q)
        f = b.flight or {}
        teammate = f.get('kicker') is not None and f['kicker'].side == q.side
        self._resolve_pass('complete' if teammate else 'intercepted', q)
        ax, ay = T.to_att(q.x, q.y)
        z = b.z
        if ax > PITCH_LENGTH - BOX_DEPTH and BOX_Y1 < ay < BOX_Y2 and f.get('kind') in ('cross', 'corner', 'long', 'free_kick', 'deflection', 'throw'):
            self._set_possession(T)
            self._kick(q, {'kind': 'shoot', 'subtype': 'header'}, header=True, z0=z)
            return
        if ax < BOX_DEPTH + 2 and BOX_Y1 - 4 < ay < BOX_Y2 + 4 and self.rng.random() < 0.3 + 0.2 * (1 - q.a('heading')):
            # Under a dropping ball in his own box: glanced or headed behind for safety.
            tx, ty = decisions.behind_target(ax, ay, self.rng.uniform(4, 10))
            opt = {'kind': 'clear', 'subtype': 'header', 'target': T.from_att(tx, ty), 'loft': 25, 'z0': z,
                   'speed': physics.loft_speed_for(max(5.0, dist(ax, ay, tx, ty)), 25, z0=z) or 10.0}
        elif ax < 40 and ax > TUNING['header_pass_x'] and self._header_mate(q, T) is not None                 and min((dist(o.x, o.y, q.x, q.y) for o in self.other(T).active()), default=99) >= TUNING['header_pass_free_r']:
            # B-54 (0.5.4): outside his own box a defender heads a dropping ball to a free teammate rather than just away.
            m = self._header_mate(q, T)
            d = dist(q.x, q.y, m.x, m.y)
            opt = {'kind': 'pass', 'subtype': 'header', 'target': (m.x, m.y), 'receiver': m, 'loft': 12, 'z0': z,
                   'speed': physics.loft_speed_for(d, 12, z0=z) or 11.0}
        elif ax < 40:
            tx, ty = ax + 22, (ay - 34) * 1.3 + 34
            opt = {'kind': 'clear', 'subtype': 'header', 'target': T.from_att(clamp(tx, 5, 100), clamp(ty, 3, 65)), 'loft': 32, 'z0': z}
            opt['speed'] = physics.loft_speed_for(max(8.0, dist(ax, ay, tx, ty)), 32, z0=z) or 13.0
        else:
            mates = [m for m in T.active() if m is not q and 5 < dist(q.x, q.y, m.x, m.y) < 22]
            if mates:
                m = max(mates, key=lambda m: T.to_att(m.x, m.y)[0] - 0.4 * dist(q.x, q.y, m.x, m.y))
                d = dist(q.x, q.y, m.x, m.y)
                opt = {'kind': 'pass', 'subtype': 'header', 'target': (m.x, m.y), 'receiver': m, 'loft': 12, 'z0': z,
                       'speed': physics.loft_speed_for(d, 12, z0=z) or 11.0}
            else:
                tx, ty = T.from_att(clamp(ax + 15, 3, 102), ay)
                opt = {'kind': 'clear', 'subtype': 'header', 'target': (tx, ty), 'loft': 25, 'z0': z,
                       'speed': physics.loft_speed_for(15, 25, z0=z) or 12.0}
        self._set_possession(T)
        self._kick(q, opt, header=True, z0=z)

    def _header_mate(self, q, T):
        """B-54: a teammate 5-20 m away, not back toward his own goal, with no opponent within 3 m of him, to head the ball to (None if none)."""
        qax, _ = T.to_att(q.x, q.y)
        opps = self.other(T).active()
        best = None
        for m in T.active():
            if m is q or m.is_gk:
                continue
            d = dist(q.x, q.y, m.x, m.y)
            max_ax, _ = T.to_att(m.x, m.y)
            if not 5 < d < 20 or max_ax < qax - 4:
                continue
            if min((dist(o.x, o.y, m.x, m.y) for o in opps), default=99) < 3.0:
                continue
            score = max_ax - 0.4 * d
            if best is None or score > best[0]:
                best = (score, m)
        return best[1] if best else None

    def _save_attempt(self, gk, z, dh, speed):
        b = self.ball
        rng = self.rng
        reach = self._reach(gk, z, True)
        # Shots near the keeper's body are routine; the save gets harder with stretch and pace.
        stretch = min(dh / max(reach, 0.1), 1.2)
        logit = (TUNING['gk_save_base'] + 2.0 * (gk.a('reflexes') - 0.5) + 1.0 * (gk.a('diving') - 0.5)
                 - 0.07 * max(0.0, speed - 20) - 3.2 * stretch ** 1.5 - (0.9 if z > 1.8 else 0.0))   # a ball going high needs a jump as well as a dive
        if (b.flight or {}).get('sure') or rng.random() < sigmoid(logit):
            # S-40: a shot near his body is held; the further he has to stretch (and the harder it's hit), the likelier he can only parry it.
            p_catch = clamp(TUNING['gk_catch_base'] + 0.5 * (gk.a('handling') - 0.5) - 0.02 * max(0.0, speed - 16)
                            - TUNING['gk_catch_stretch'] * stretch, 0.1, 0.95)
            if z < 2.3 and rng.random() < p_catch:
                self._resolve_shot('saved')
                self.ev('save', gk, result='caught')
                self._gain(gk, 'catch', hands=True)
            else:
                self._resolve_shot('saved')
                self.ev('save', gk, result='parried')
                T = self.team_of(gk)
                away = 1 if T.direction == 1 else -1
                if rng.random() < TUNING['gk_parry_wide']:
                    # Pushed wide / around the post: usually ends up a corner. Aimed at a point on his goal line outside the near post,
                    # so a keeper parrying from the middle of his goal can't push it along the line and in (it was going in about
                    # one parry in 17 as a keeper's own goal: 0.19 a game).
                    side = 1 if b.y > PITCH_WIDTH / 2 else -1
                    line_x = 0.0 if T.direction == 1 else PITCH_LENGTH
                    ty = (GOAL_Y2 if side > 0 else GOAL_Y1) + side * rng.uniform(1.0, 4.0)
                    dx = line_x - b.x
                    if abs(dx) < 0.5:
                        dx = -away * 0.5
                    ux, uy, _ = unit(dx, ty - b.y)
                    sp = rng.uniform(7, 13)
                    b.vx, b.vy = ux * sp, uy * sp
                else:
                    # Parried back out: scattered sideways, rarely straight back to the shooter.
                    b.vx = abs(b.vx) * rng.uniform(0.1, 0.3) * away
                    b.vy = rng.choice((-1, 1)) * rng.uniform(5, 11)
                b.vz = rng.uniform(0.0, 3.5)
                b.last_touch = gk
                b.flight = {'kind': 'deflection', 'kicker': gk, 'receiver': None, 'event': None, 't': self.t}
                gk.touch_ready_at = self.t + 0.7
                self._set_possession(T)
        else:
            gk.touch_ready_at = self.t + 1.0
            if dh < reach * 0.8 and rng.random() < 0.4:
                # Fingertips: slows the ball a little without stopping it.
                b.vx *= 0.85
                b.vy *= 0.85

    # ---------- possession bookkeeping ----------

    def _set_possession(self, team):
        if team is not self.possession:
            self.possession = team
            self.poss_id += 1
            for p in self.players:
                p.react_at = self.t + 0.15 + self.rng.uniform(0, 0.5) * (1.2 - p.a('decisions'))
                p.run_until = 0

    def _gain(self, q, how, hands=False):
        b = self.ball
        self._resolve_pass('complete' if self.pending_pass and self.pending_pass['team'] == q.team else 'intercepted', q)
        if self.pending_shot and self.pending_shot.get('outcome') is None:
            self._resolve_shot('saved' if hands else 'blocked')
        self.pending_shot = None
        self.loose_shot = None
        b.holder = q
        b.in_hands = hands
        b.flight = None
        b.last_touch = q
        q.action = None
        pressure = decisions.pressure_on(*self.team_of(q).to_att(q.x, q.y),
                                         [(*self.team_of(q).to_att(o.x, o.y), 0, o) for o in self.other(self.team_of(q)).active()])
        q.decide_at = self.t + (0.2 + 0.45 * (1 - q.a('first_touch')) + 0.15 * min(pressure, 1.5)) * (1 + TUNING['tempo_time'] * (0.5 - self.team_of(q).tactic('tempo')))
        if hands and how == 'catch':
            q.decide_at = self.t + self.rng.uniform(2.0, 5.0)
        self.offside_flags = set()
        self._set_possession(self.team_of(q))
        self._attach_ball(q)
        self.ev('control', q, how=how)

    def _resolve_pass(self, outcome, q=None):
        e = self.pending_pass
        if e is None:
            return
        if outcome in ('complete', 'intercepted') and q is not None:
            outcome = 'complete' if e['team'] == q.team else 'intercepted'
        e['outcome'] = outcome
        if q is not None:
            e['receiver' if outcome == 'complete' else 'intercepted_by'] = q.id
            if outcome == 'complete':
                passer = next(p for p in self.players if p.id == e['player'])
                self.last_pass_to[q.id] = (passer, self.poss_id)
        self.pending_pass = None

    def _resolve_shot(self, outcome):
        e = self.pending_shot
        if e is not None and e.get('outcome') is None:
            e['outcome'] = outcome
            if outcome in ('blocked', 'saved') and e.get('on_target'):
                self.loose_shot = e   # B-55: if it still goes in off the blocker or the keeper, it is the shooter's goal
        if outcome != 'woodwork':
            self.pending_shot = None

    # ---------- duels ----------

    def _duel_update(self, p):
        rng = self.rng
        t = self.t
        T = self.team_of(p)
        in_windup = p.action is not None and p.action['kind'] in KICK_TYPES
        nearest = min(self.other(T).active(), key=lambda o: dist(p.x, p.y, o.x, o.y), default=None)
        for o in self.other(T).active():
            if t < o.stunned_until or t < o.tackle_ready_at or o.is_gk and not self.in_own_box(o):
                continue
            d = dist(p.x, p.y, o.x, o.y)
            if d > 1.4 and (d > TUNING['tackle_reach'] or o is not nearest):
                continue   # 0.5.5: the nearest man, jockeying a step off, can still commit to a tackle from tackle_reach
            if TUNING['tac_foul'] > 0 and d < 1.6 and not self.in_own_box(o):
                # 0.5.8 (B-56): the tactical foul. On a break (our defence caught out, Match._defence_unset) with the carrier still in
                # midfield, a defender in reach may pull him down rather than let the counter run: a free kick and often a booking,
                # which a man already on a yellow rarely risks.
                OT = self.team_of(o)
                hx, _ = OT.to_att(p.x, p.y)
                if TUNING['tac_foul_min_x'] < hx < TUNING['tac_foul_max_x'] and p.vx * OT.direction < -TUNING['tac_foul_speed'] \
                        and self._defence_unset(OT, hx) < TUNING['tac_foul_margin']:
                    rate = TUNING['tac_foul'] * (0.5 + o.a('aggression')) * (TUNING['tac_foul_booked'] if o.yellow else 1.0)
                    if rng.random() < rate * TICK:
                        card = 'yellow' if (not o.yellow and rng.random() < TUNING['tac_foul_yellow']) else None
                        self._foul(o, p, False, force_card=card, tactical=True)
                        return
            # Defenders mostly jockey; they commit to a tackle only now and then, more often
            # when aggressive, when the carrier is winding up a kick, or when right on top of him.
            rate = TUNING['tackle_rate'] * (0.6 + 0.8 * o.a('aggression')) * (1.5 if in_windup else 1.0) * (1.4 if d < 0.9 else 1.0)
            if self.in_own_box(o):
                rate *= 0.6
            rate *= TUNING['tackle_rate_def'] if o.line == 'DEF' else TUNING['tackle_rate_fwd'] if o.line in ('FWD', 'AM') else TUNING['tackle_rate_mid']
            ux, uy, _ = unit(o.x - p.x, o.y - p.y)
            if ux * p.fx + uy * p.fy < -0.5:
                rate *= 0.5   # sensible defenders rarely tackle from behind
            if rng.random() >= rate * TICK:
                continue
            self._tackle(o, p)
            return

    def _tackle(self, o, p):
        rng = self.rng
        t = self.t
        # Is the tackle coming from behind the carrier?
        ux, uy, _ = unit(o.x - p.x, o.y - p.y)
        behind = (ux * p.fx + uy * p.fy) < -0.5
        skill = o.a('tackling') - (0.6 * p.a('dribbling') + 0.2 * p.a('strength') + 0.2 * p.a('agility'))
        p_win = clamp(TUNING['tackle_base_success'] + TUNING['tackle_skill_weight'] * skill - (TUNING['tackle_behind_penalty'] if behind else 0.0), 0.08, 0.85)
        p_foul = clamp(TUNING['foul_base'] + 0.12 * o.a('aggression') + (0.1 if behind else 0.0) - 0.08 * o.a('tackling'), 0.02, 0.4)
        careful = TUNING['booked_foul_factor'] if o.yellow else 1.0   # a booked player goes in less hard
        p_foul *= careful
        if self.in_own_box(o):
            p_foul *= 0.5     # defenders are more careful in their own box
        o.tackle_ready_at = t + 1.0
        r = rng.random()
        if r < p_foul:
            self._foul(o, p, behind)
        elif r < p_foul + p_win * (1 - p_foul):
            if rng.random() < 0.5:
                self.ev('tackle', o, won=True, opponent=p.id)
                p.action = None
                p.stunned_until = t + 0.5
                self._gain(o, 'tackle')
            else:
                self.ev('tackle', o, won=True, opponent=p.id, loose=True)
                b = self.ball
                b.holder = None
                p.action = None
                ang = math.atan2(p.fy, p.fx) + rng.gauss(0, 1.2)
                sp = rng.uniform(3, 8)
                b.vx, b.vy, b.vz = math.cos(ang) * sp, math.sin(ang) * sp, 0.0
                b.last_touch = o
                b.flight = {'kind': 'loose', 'kicker': o, 'receiver': None, 'event': None, 't': t}
                o.touch_ready_at = t + 0.3
                p.touch_ready_at = t + 0.4
                self._set_possession(self.team_of(o))
        else:
            # Beaten. Sometimes the defender brings the attacker down rather than let him go.
            if rng.random() < (TUNING['beaten_foul_base'] + 0.15 * o.a('aggression')) * careful:
                self._foul(o, p, behind)
                return
            o.stunned_until = t + rng.uniform(0.7, 1.2)
            self.ev('tackle', o, won=False, opponent=p.id)
            if p.action and p.action['kind'] == 'dribble':
                self.ev('take_on', p, won=True, opponent=o.id)

    def _booking_chance(self, o, behind, dogso):
        """The chance a foul by o earns a yellow (a second one, if he is already booked)."""
        chance = TUNING['yellow_on_foul'] * (0.6 + 0.8 * o.a('aggression')) + (0.12 if behind else 0) + (0.2 if dogso else 0)
        return chance * TUNING['second_yellow_factor'] if o.yellow else chance

    def _foul(self, o, p, behind, force_card=None, tactical=False):
        rng = self.rng
        victim_team = self.team_of(p)
        e = self.ev('foul', o, on=p.id, x=p.x, y=p.y, **({'tactical': True} if tactical else {}))
        self.stoppages += 4
        vax, vay = victim_team.to_att(p.x, p.y)
        # Denying an obvious goal-scoring opportunity?
        covering = [d for d in self.team_of(o).active() if d is not o and not d.is_gk and victim_team.to_att(d.x, d.y)[0] > vax]
        dogso = vax > 80 and abs(vay - 34) < 16 and not covering
        card = None
        if tactical:
            pass   # 0.5.8: a tactical foul's card was decided by the caller (force_card)
        elif o.yellow == 0 and dogso and rng.random() < 0.45:
            card = 'red'
        elif rng.random() < 0.003:   # a straight red out of nowhere: about one game in 16 (0.006 gave one in 8; 1.34.4)
            card = 'red'
        elif rng.random() < self._booking_chance(o, behind, dogso):
            card = 'yellow' if o.yellow == 0 else 'second_yellow'
        if force_card:
            card = force_card
        if card:
            self.stoppages += 12
            if card == 'yellow':
                o.yellow = 1
            self.ev('card', o, card=card, x=o.x, y=o.y)
            if card in ('red', 'second_yellow'):
                o.sent_off = True
                o.chasing = False
                if o.is_gk:
                    self._keeper_off(self.team_of(o))
        p.action = None
        in_box = vax > PITCH_LENGTH - BOX_DEPTH and BOX_Y1 < vay < BOX_Y2
        if in_box:
            e['penalty'] = True   # the foul gave a penalty (the saved result counts penalties won and conceded from this)
            spot = victim_team.from_att(PITCH_LENGTH - PENALTY_SPOT, 34)
            self._start_restart('penalty', victim_team, spot, (30, 50))
        else:
            self._start_restart('free_kick', victim_team, (clamp(p.x, 0.5, PITCH_LENGTH - 0.5), clamp(p.y, 0.5, PITCH_WIDTH - 0.5)), (12, 26))

    def _keeper_off(self, team):
        """The keeper is sent off (25 Nov 2026). A keeper on the bench comes on for the lowest-rated outfield player, so the team still has a
        real keeper and plays on with ten. With no keeper on the bench, an outfield player goes in goal (_emergency_keeper)."""
        sub = max((p for p in team.bench if p.position == 'GK'), key=lambda p: (p.attrs['reflexes'] + p.attrs['handling'], p.id), default=None)
        out = min((p for p in team.active() if not p.is_gk), key=lambda p: (p.ability, sum(p.attrs.values()), p.id), default=None)
        if sub is None or out is None:
            self._emergency_keeper(team)
            return
        team.bench.remove(sub)
        out.sent_off = True
        out.chasing = False
        if self.ball.holder is out:
            self.ball.holder = None
        sub.slot, sub.line, sub.side = 'GK', 'GK', team.side
        sub.idx = len(self.players)   # output.build puts him back with his team
        sub.seat = (52.5 + (-4 if team.side == 0 else 4), -1.5)   # beside the halfway line; he walks on from there
        sub.x, sub.y = sub.seat
        sub.setup_physical()
        team.players.append(sub)
        self.players.append(sub)
        self.ev('substitution', sub, off=out.id, reason='keeper_sent_off')

    def _emergency_keeper(self, team):
        """No substitutes: when the keeper is sent off, a defender goes in goal."""
        cands = [p for p in team.active() if not p.is_gk]
        if not cands:
            return
        k = max(cands, key=lambda p: (p.line == 'DEF', p.attrs['strength'] + p.attrs['composure']))
        old_slot = k.slot
        k.slot, k.line = 'GK', 'GK'
        for a in ('reflexes', 'handling', 'gk_positioning', 'diving'):
            k.attrs[a] = max(k.attrs[a], 25.0)
        self.ev('position_change', k, new_slot='GK', old_slot=old_slot)

    # ---------- boundaries, goals, restarts ----------

    def _check_boundaries(self, prev):
        b = self.ball
        px, py, pz = prev
        if 0 <= b.x <= PITCH_LENGTH and 0 <= b.y <= PITCH_WIDTH:
            return
        rng = self.rng
        if b.x < 0 or b.x > PITCH_LENGTH:
            line_x = 0.0 if b.x < 0 else PITCH_LENGTH
            k = (line_x - px) / (b.x - px) if b.x != px else 1.0
            yc, zc = py + (b.y - py) * k, pz + (b.z - pz) * k
            if 0 <= yc <= PITCH_WIDTH:
                near_post = min(abs(yc - GOAL_Y1), abs(yc - GOAL_Y2)) < 0.17 and zc < GOAL_HEIGHT + 0.1
                bar = GOAL_Y1 < yc < GOAL_Y2 and abs(zc - GOAL_HEIGHT) < 0.15
                if near_post or bar:
                    b.x = line_x + (0.2 if line_x == 0 else -0.2)
                    b.y = yc
                    if near_post:
                        b.vx = -b.vx * 0.55
                        b.vy += rng.uniform(-3, 3)
                    else:
                        b.vz = -abs(b.vz) * 0.5
                        b.vx = -b.vx * 0.4
                    shot = self.pending_shot
                    shooter = next((q for q in self.players if shot and q.id == shot.get('player')), None) or b.last_touch
                    self._resolve_shot('woodwork')
                    self.ev('woodwork', shooter, x=b.x, y=b.y, part='post' if near_post else 'bar')
                    b.flight = {'kind': 'deflection', 'kicker': b.last_touch, 'receiver': None, 'event': None, 't': self.t}
                    return
                if GOAL_Y1 < yc < GOAL_Y2 and zc < GOAL_HEIGHT:
                    self._goal(line_x, yc)
                    return
            # Out over the goal line
            defending = self.home if (self.home.direction == 1) == (line_x == 0) else self.away
            self._resolve_pass('out')
            self._resolve_shot('off_target')
            self.ev('out', team=None, x=line_x, y=clamp(yc, 0, PITCH_WIDTH), last_touch=b.last_touch.id if b.last_touch else None)
            if b.last_touch is not None and b.last_touch.side == defending.side:
                attacking = self.other(defending)
                spot = (0.3 if line_x == 0 else PITCH_LENGTH - 0.3, 0.3 if yc < 34 else PITCH_WIDTH - 0.3)
                self._start_restart('corner', attacking, spot, (14, 24))
            else:
                spot = (SIX_DEPTH if line_x == 0 else PITCH_LENGTH - SIX_DEPTH, 34 + (-4 if yc < 34 else 4))
                self._start_restart('goal_kick', defending, spot, (8, 16))
            return
        # Touchline: throw-in to the other team.
        line_y = 0.0 if b.y < 0 else PITCH_WIDTH
        k = (line_y - py) / (b.y - py) if b.y != py else 1.0
        xc = clamp(px + (b.x - px) * k, 0.5, PITCH_LENGTH - 0.5)
        self._resolve_pass('out')
        self._resolve_shot('off_target')
        self.ev('out', team=None, x=xc, y=line_y, last_touch=b.last_touch.id if b.last_touch else None)
        taker_team = self.away if (b.last_touch is None or b.last_touch.side == 0) else self.home
        self._start_restart('throw_in', taker_team, (xc, line_y), (4, 9))

    def _shot_from_ball(self, scorer, team, line_x, yc):
        """B-48: the ball went in off the scorer's own kick, but it was played as a pass or a cross (an overhit cross that drops in, a
        pass that beats the keeper), so there is no shot. Football counts it as a shot on target and a goal (Opta does), so his shots, shots
        on target and xG count it, as his rating does. His pass in flight becomes that shot; without one (the ball went in off him), a
        shot is added where he is. Returns the shot event, set as pending_shot."""
        b = self.ball
        pp = self.pending_pass if self.pending_pass is not None and self.pending_pass.get('player') == scorer.id else None
        x0, y0 = (pp['x'], pp['y']) if pp else (scorer.x, scorer.y)
        ax, ay = team.to_att(x0, y0)
        header = bool(pp and pp.get('header'))
        xg = round(decisions.expected_goals(ax, ay, header=header, rate=True), 3)
        if pp:
            sub = pp.get('subtype')
            for k in ('outcome', 'receiver_intended', 'expected_success', 'height', 'end_x', 'end_y', 'header'):
                pp.pop(k, None)
            pp.update(type='shot', subtype='cross' if sub in ('cross', 'corner') else 'open', xg=xg, on_target=True,
                      body='head' if header else 'foot', outcome=None, from_pass=sub or 'pass',
                      end_y=round(yc, 2), end_z=round(min(b.z, GOAL_HEIGHT), 2))
            self.pending_pass = None
            self.pending_shot = pp
            return pp
        e = self.ev('shot', scorer, xg=xg, on_target=True, body='foot', subtype='open', outcome=None,
                    end_y=round(yc, 2), end_z=round(min(b.z, GOAL_HEIGHT), 2))
        self.pending_shot = e
        return e

    def _goal(self, line_x, yc):
        b = self.ball
        scoring = self.home if (self.home.direction == 1) == (line_x == PITCH_LENGTH) else self.away
        if self.only_script_goals and not self.scripted_goal:
            # An exact-score test: only the scripted penalties count. Anything else that would cross the line (a rebound, a deflection,
            # an own goal) is claimed by the keeper on the line.
            gk = next((q for q in self.other(scoring).active() if q.is_gk), None)
            if gk is not None:
                self._resolve_shot('saved')
                self.ev('save', gk, result='caught')
                b.x = line_x + (0.6 if line_x == 0 else -0.6)
                b.y = clamp(yc, GOAL_Y1 + 0.3, GOAL_Y2 - 0.3)
                b.z = 0.3
                gk.x, gk.y = b.x, b.y
                self._gain(gk, 'catch', hands=True)
                return
        self.scripted_goal = False
        scorer = b.last_touch
        own_goal = scorer is not None and scorer.side != scoring.side
        shot = self.pending_shot
        ls = self.loose_shot
        if own_goal and shot is None and ls is not None and ls.get('team') == scoring.code:
            # B-55 (as Opta and the leagues count it): a shot on target that goes in off a defender's block or the keeper's parry, with
            # nobody controlling the ball in between, is the shooter's goal, not an own goal. A shot going wide that a defender turns in
            # is still his own goal: only shots on target are kept in loose_shot.
            shooter = next((q for q in self.players if q.id == ls.get('player')), None)
            if shooter is not None:
                scorer, own_goal, shot = shooter, False, ls
        self.loose_shot = None
        if shot is None and scorer is not None and not own_goal:
            shot = self._shot_from_ball(scorer, scoring, line_x, yc)   # B-48: a cross or pass that went straight in is a shot and a goal
        self._resolve_shot('goal')
        if shot:
            shot['outcome'] = 'goal'     # also covers a shot that went in off the post
        assist = None
        if shot and not own_goal and shot.get('player') == (scorer.id if scorer else None):
            assist = shot.get('assist_candidate')
        self.score[scoring.side] += 1
        self.stoppages += 30
        # The ball finishes in the net and stays there during the celebration.
        b.x = line_x + (-1.2 if line_x == 0 else 1.2)
        b.y = clamp(yc, GOAL_Y1 + 0.3, GOAL_Y2 - 0.3)
        b.z = min(b.z, 1.5)
        self.ev('goal', team=scoring, x=line_x, y=yc, scorer=scorer.id if scorer else None, own_goal=own_goal,
                assist=assist, score=list(self.score), shot=shot['id'] if shot else None)
        conceding = self.other(scoring)
        self._start_restart('kickoff', conceding, (52.5, 34), (35, 55), taker=self._kickoff_taker(conceding))

    def _choose_taker(self, kind, team, spot):
        act = [p for p in team.active()]
        if kind == 'goal_kick':
            return next((p for p in act if p.is_gk), act[0])
        outfield = [p for p in act if not p.is_gk] or act
        near = sorted(outfield, key=lambda p: dist(p.x, p.y, *spot))
        # The manager's chosen taker, if on the pitch (free kicks only within shooting/crossing range).
        pick = next((p for p in outfield if str(p.id) == team.takers.get(kind)), None)
        if pick and (kind != 'free_kick' or team.to_att(*spot)[0] >= 40):
            return pick
        if kind == 'throw_in':
            return near[0]
        if kind == 'corner':
            return max(near[:6], key=lambda p: p.attrs['crossing'])
        if kind == 'penalty':
            return max(outfield, key=lambda p: p.attrs['finishing'] + p.attrs['composure'])
        if kind == 'free_kick':
            if team.to_att(*spot)[0] < 40:
                return near[0]
            return max(near[:4], key=lambda p: p.attrs['passing'] + p.attrs['long_shots'])
        return near[0]

    def _offside_spot(self, team, q):
        """Where `team`'s free kick for an offside by q is taken, and who takes it (None: the usual choice).

        It is taken where q became involved, except in `team`'s own penalty area, where Law 13 lets the defending team take it from
        anywhere in the area: the keeper takes it, from the six-yard line rather than off his goal line (B-43)."""
        ax, ay = team.to_att(q.x, q.y)
        if ax < BOX_DEPTH and BOX_Y1 < ay < BOX_Y2:
            gk = next((p for p in team.active() if p.is_gk), None)
            if gk is not None:
                if ax < SIX_DEPTH:
                    ax, ay = SIX_DEPTH, clamp(ay, SIX_Y1, SIX_Y2)
                return team.from_att(ax, ay), gk
        return (clamp(q.x, 1, PITCH_LENGTH - 1), clamp(q.y, 1, PITCH_WIDTH - 1)), None

    def _offside_ball(self):
        """The dead ball after an offside: it drops and rolls to a stop, and once the taker reaches it he takes it with him to the
        spot, so it is placed there rather than jumping to it when the kick is taken (B-43)."""
        b, r = self.ball, self.restart
        tk = r['taker']
        if not r.get('gathered') and b.z < 0.05 and not tk.sent_off and dist(tk.x, tk.y, b.x, b.y) < 1.0:
            r['gathered'] = True
        if r.get('gathered'):
            b.stop()
            b.x, b.y, b.z = tk.x + tk.fx * 0.45, tk.y + tk.fy * 0.45, 0.0
        elif b.z > 0 or b.vx or b.vy or b.vz:
            physics.step(b)
            b.x, b.y = clamp(b.x, -3.0, PITCH_LENGTH + 3.0), clamp(b.y, -3.0, PITCH_WIDTH + 3.0)

    def _start_restart(self, kind, team, spot, delay, taker=None, **extra):
        b = self.ball
        self._resolve_pass('out')
        if self.pending_shot and self.pending_shot.get('outcome') is None:
            self._resolve_shot('off_target')
        self.pending_shot = None
        self.loose_shot = None
        self.phase = 'dead'
        b.holder = None
        b.in_hands = False
        b.in_play = False
        b.flight = None
        b.stop()
        # The ball stays where play stopped (in the net, behind the goal line, by the foul)
        # and is only placed on the restart spot when the restart is taken.
        b.x = clamp(b.x, -3.0, PITCH_LENGTH + 3.0)
        b.y = clamp(b.y, -3.0, PITCH_WIDTH + 3.0)
        b.z = 0.0 if kind != 'kickoff' else b.z
        self.offside_flags = set()
        self.gk_dive = {}
        taker = taker or self._choose_taker(kind, team, spot)
        wait = 1.0
        if kind in ('throw_in', 'goal_kick', 'corner', 'free_kick'):   # S-54: each kind has its own wait
            key = 'wait_' + kind
            if kind == 'free_kick' and team.to_att(*spot)[0] > PITCH_LENGTH - 35:
                key = 'wait_free_kick_near'
            wait = TUNING['restart_wait'] * TUNING[key]
        ready = self.t + self.rng.uniform(delay[0], delay[1]) * wait
        self.restart = {'kind': kind, 'team': team, 'spot': spot, 'taker': taker,
                        'ready_at': ready, 'max_at': ready + 8, **extra}
        self.restart_targets = tactics.setpiece_targets(kind, team, self.other(team), spot, taker, self.offside_x(team), offside=bool(extra.get('offside')))
        for p in self.players:
            p.action = None
            p.chasing = False
            p.run_until = 0
            p.retarget_at = self.t
        self._set_possession(team)
        if kind != 'kickoff':
            self.stoppages += {'throw_in': 0.5, 'goal_kick': 2, 'corner': 4, 'free_kick': 3, 'penalty': 30}.get(kind, 0)

    def _dead_update(self):
        r = self.restart
        taker = r['taker']
        if taker.sent_off:
            r['taker'] = taker = self._choose_taker(r['kind'], r['team'], r['spot'])
        if self.t < r['ready_at'] or dist(taker.x, taker.y, *r['spot']) > 0.8:
            return
        if self.t < r['max_at']:
            for p, (x, y) in self.restart_targets.items():
                if not p.sent_off and dist(p.x, p.y, x, y) > 3.0:
                    return
        # Take the restart.
        self.phase = 'play'
        b = self.ball
        b.in_play = True
        b.x, b.y = r['spot']
        taker.x, taker.y = taker.x, taker.y
        self.restart_kind = r['kind']
        hands = r['kind'] == 'throw_in'
        b.holder = taker
        b.in_hands = hands
        b.last_touch = taker
        taker.action = None
        taker.decide_at = self.t + (0.4 if r['kind'] != 'penalty' else 1.0)
        self.ev(r['kind'], taker, x=r['spot'][0], y=r['spot'][1])
        self.ev('control', taker, how='restart')
        self._set_possession(r['team'])
        if r['kind'] == 'penalty':
            gk = next((q for q in self.other(r['team']).active() if q.is_gk), None)
            if gk:
                gk.stunned_until = 0
                gk.x, gk.y = self.restart_targets.get(gk, (gk.x, gk.y))   # he starts on the goal line, centred

    # ---------- off-ball movement ----------

    def _update_targets(self):
        t = self.t
        b = self.ball
        if self.phase == 'dead':
            for p in self.players:
                if p.sent_off:
                    continue
                if p is self.restart['taker']:
                    p.tx, p.ty = self.restart['spot']
                    p.tx -= 0.3 * (1 if self.team_of(p).direction == 1 else -1)
                    p.urgency = 2
                    if self.restart.get('offside') and not self.restart.get('gathered') and dist(b.x, b.y, *self.restart['spot']) > 1.5:
                        p.tx, p.ty = b.x, b.y   # fetch the ball first, then carry it to the spot (B-43)
                else:
                    p.tx, p.ty = self.restart_targets.get(p, (p.x, p.y))
                    p.urgency = 2 if dist(p.x, p.y, p.tx, p.ty) > 20 or (p.is_gk and self.restart['kind'] == 'penalty') else 1   # a keeper walks right onto his line for a penalty (B-34)
            return

        # A penalty is live as soon as the taker is on the spot, but everyone else stays on their marks outside the box until the
        # ball is actually kicked (restart_kind is cleared by the kick): no run-ins before the penalty is taken.
        if self.restart_kind == 'penalty' and b.holder is not None and self.restart:
            for p in self.players:
                if p.sent_off:
                    continue
                if p is b.holder:
                    p.tx, p.ty = self.restart['spot']
                    p.tx -= 0.3 * (1 if self.team_of(p).direction == 1 else -1)
                else:
                    p.tx, p.ty = self.restart_targets.get(p, (p.x, p.y))
                p.urgency = 1
            return

        holder = b.holder
        if holder is None and t >= self.next_chaser_update:
            self._update_chasers()
            self.next_chaser_update = t + 0.2

        poss = self.team_of(holder) if holder else self.possession
        for team in (self.home, self.away):
            in_poss = team is poss
            bx, by = team.to_att(b.x, b.y)
            off_line = self.offside_x(team)
            presser = second = None
            danger = False
            if holder is not None and not in_poss and not b.in_hands:
                ranked = sorted((p for p in team.active() if not p.is_gk),
                                key=lambda p: dist(p.x, p.y, holder.x, holder.y) / p.vmax())
                presser = ranked[0] if ranked else None
                hx, hy = team.to_att(holder.x, holder.y)
                pressing = team.tactic('pressing')
                # S-40: a low block lets the carrier come; a high press goes after him anywhere.
                if hx > TUNING['press_zone_lo'] + (TUNING['press_zone_hi'] - TUNING['press_zone_lo']) * pressing:
                    presser = None
                # B-45: a carrier within shooting range of our goal: the nearest man closes him down from the goal side and the next one
                # drops into the shooting lane, instead of both chasing the ball from behind or marking the pass.
                danger = math.hypot(hx, hy - 34) < TUNING['def_danger_range']
                if presser is not None and len(ranked) > 1 and (hx < 38 or pressing > TUNING['press_second']):
                    second = ranked[1]
            # S-40 (0.5.4): an "open ball": their carrier has nobody near him, so he can pick out a pass in behind; the back line drops off.
            self._open_ball[team.side] = (holder is not None and not in_poss and not b.in_hands and TUNING['open_ball_drop'] > 0
                                          and min((dist(p.x, p.y, holder.x, holder.y) for p in team.active() if not p.is_gk), default=99)
                                          > TUNING['open_ball_dist'])
            for p in team.active():
                if p is holder:
                    self._carrier_target(p)
                    continue
                if holder is None and p.chasing:
                    continue
                if t < p.retarget_at:
                    continue
                p.retarget_at = t + 0.3
                if t < p.react_at:
                    continue
                if p.is_gk and p.idx in self.gk_dive:
                    continue
                if p is presser:
                    lead = 0.25
                    p.tx, p.ty = holder.x + holder.vx * lead, holder.y + holder.vy * lead
                    if danger:
                        gx_, gy_ = team.from_att(0.0, 34.0)
                        ux, uy, _ = unit(gx_ - p.tx, gy_ - p.ty)
                        p.tx, p.ty = p.tx + ux * TUNING['def_close_goalside'], p.ty + uy * TUNING['def_close_goalside']
                    elif TUNING['jockey_dist'] > 0:
                        # 0.5.5: away from goal he closes the carrier down to a step off, goal-side, and jockeys there (tackling when he
                        # commits, _duel_update) rather than running onto him and standing toe to toe.
                        gx_, gy_ = team.from_att(0.0, 34.0)
                        ux, uy, _ = unit(gx_ - p.tx, gy_ - p.ty)
                        p.tx, p.ty = p.tx + ux * TUNING['jockey_dist'], p.ty + uy * TUNING['jockey_dist']
                    p.urgency = 3
                    continue
                if p is second and danger:
                    gx_, gy_ = team.from_att(0.0, 34.0)
                    ux, uy, _ = unit(gx_ - holder.x, gy_ - holder.y)
                    p.tx, p.ty = holder.x + ux * TUNING['def_lane_depth'], holder.y + uy * TUNING['def_lane_depth']
                    p.urgency = 3
                    continue
                if p is second:
                    mates = [m for m in self.other(team).active() if m is not holder]
                    if mates:
                        m = min(mates, key=lambda m: dist(m.x, m.y, holder.x, holder.y))
                        p.tx, p.ty = (holder.x + m.x) / 2, (holder.y + m.y) / 2
                        p.urgency = 2
                        continue
                self._shape_target(p, team, bx, by, in_poss, off_line, holder)

    def _carrier_target(self, p):
        act = p.action
        if self.ball.in_hands:
            p.tx, p.ty = p.x, p.y
            p.urgency = 0
        elif act and act['kind'] == 'dribble':
            p.tx, p.ty = act['target']
            p.urgency = 3
        elif act and act['kind'] == 'shield':
            p.tx, p.ty = act['target']
            p.urgency = 2
        else:
            p.tx, p.ty = p.x + p.vx * 0.3, p.y + p.vy * 0.3
            p.urgency = 1

    def box_zones(self, hay):
        """S-40: where a cross from this side is attacked (attacking coords): near post, far post, penalty spot."""
        near = 30.5 if hay < 34 else 37.5
        return [(98.5, near), (97.5, PITCH_WIDTH - near), (92.5, 34.0)]

    def _box_role(self, p, team, holder, hax, hay):
        """S-40: the zone this player attacks while a teammate has the ball wide in a crossing position, or None."""
        if not (hax > TUNING['box_run_from'] and (hay < 18 or hay > 50)) or p is holder:
            return None
        key = (team.side, holder.id, round(self.t, 1))
        roles = self._box_roles.get(team.side)
        if not roles or roles[0] != key:
            zones = self.box_zones(hay)
            fwd = [q for q in team.active() if q is not holder and not q.is_gk and q.line in ('FWD', 'AM')]
            mids = [q for q in team.active() if q is not holder and not q.is_gk and q.line == 'MID' and q.slot not in tactics.WIDE_SLOTS]
            take, left = {}, list(zones)
            for q in sorted(fwd, key=lambda q: min(dist(*team.to_att(q.x, q.y), zx, zy) for zx, zy in left))[:len(zones)]:
                z = min(left, key=lambda z: dist(*team.to_att(q.x, q.y), *z))
                take[q.id] = z; left.remove(z)
            if left and mids:   # the penalty spot (or whatever is left) to the nearest central midfielder, arriving from deep
                q = min(mids, key=lambda q: dist(*team.to_att(q.x, q.y), *left[-1]))
                take[q.id] = left[-1]
            roles = (key, take)
            self._box_roles[team.side] = roles
        return roles[1].get(p.id)

    def _shape_target(self, p, team, bx, by, in_poss, off_line, holder):
        t = self.t
        rng = self.rng
        # Offside awareness: most players hold the line; less aware ones drift offside sometimes.
        # The misjudgement persists for a few seconds, like a player who has lost track of the line.
        if t >= p.oe_until:
            p.oe = rng.gauss(TUNING['offside_hold'], 1.0 * (1.15 - p.a('positioning')))
            p.oe_until = t + rng.uniform(4, 8)
        line = off_line - p.oe
        ax, ay = tactics.shape_target(p, team, bx, by, in_poss, line)
        if not p.is_gk:
            ax, ay = self._shape_lag(p, team, ax, ay)
        urgency = 1
        pax, pay = team.to_att(p.x, p.y)

        if in_poss and holder is not None and not p.is_gk:
            hax, hay = team.to_att(holder.x, holder.y)
            # Attacking the final third: fill the box instead of leaving the striker alone.
            # Wide forwards cut inside into the channels; the far-side central midfielder arrives
            # late at the edge of the area.
            role = self._box_role(p, team, holder, hax, hay) if p.run_until <= t else None
            if role is not None:
                # S-40: a wide man in a crossing position: attack the near post, the far post and the penalty spot, held onside until
                # the ball is struck (then the cross's flight sends them on), instead of crossing to whoever happens to be near.
                zx, zy = role
                ax, ay = min(zx, line - 0.5), zy
                urgency = 3 if dist(pax, pay, ax, ay) > 3 else 2
            elif hax > 66 and p.run_until <= t:
                y_base = tactics.slot_spec(team, p.slot)[1]
                if p.line in ('FWD', 'AM') and p.slot not in ('ST', 'LST', 'RST', 'CAM'):
                    side = -1 if y_base < 34 else 1
                    ax = max(ax, min(line - 0.5, 97.0))
                    ay = ay + ((34 + side * 8) - ay) * 0.7
                elif p.slot in ('LCM', 'RCM', 'CAM', 'LM', 'RM', 'LDM', 'RDM'):
                    far_side = (y_base - 34) * (hay - 34) < 0
                    ax = max(ax, 85.0 if far_side else 79.0)
                    ay = ay + (34 - ay) * (0.55 if far_side else 0.3)
            # Forward runs in behind.
            if role is not None:
                pass
            elif p.run_until > t:
                ax, ay = p.tx_att_run
                urgency = 3
            elif (p.line in ('FWD', 'AM') or (p.slot in tactics.WIDE_SLOTS and hax > 55)) and hax > 28 \
                    and pax < off_line - TUNING['run_start_gap'] and abs(pax - off_line) < TUNING['run_window'] and t > p.run_until + 2.5 \
                    and rng.random() < 0.2 * TUNING['run_rate'] * (1.0 if self._open_ball[1 - team.side] else TUNING['run_closed']) \
                    * (0.5 + p.a('positioning')) * (0.6 + p.a('work_rate')):
                # 0.5.6 (B-58): runs are timed to the pass. With the forwards now up on the line, they set off far more often; a run
                # is mostly made when the man on the ball has time to play it (the other side's open-ball flag), not into a closed ball.
                # Run in behind. Timing is imperfect: some runs start slightly offside.
                p.run_until = t + rng.uniform(2.0, 3.2)
                p.tx_att_run = (clamp(off_line + 14, 0, PITCH_LENGTH - 4), clamp(pay + (34 - pay) * 0.35, 4, 64))
                ax, ay = p.tx_att_run
                urgency = 3
            elif dist(pax, pay, hax, hay) < 30 and t >= p.support_at:
                ax, ay = self._support_point(p, team, ax, ay, hax, hay)
                p.support_ax = (ax, ay)
                p.support_at = t + 0.6
                urgency = 2 if dist(pax, pay, ax, ay) > 8 else 1
            elif dist(pax, pay, hax, hay) < 30 and p.support_ax:
                ax, ay = p.support_ax
                urgency = 2 if dist(pax, pay, ax, ay) > 8 else 1
        elif not in_poss and not p.is_gk:
            # S-40 box defence: the other side has it wide in a crossing spot near our goal (or the cross is in the air). The back line drops
            # into the box and narrows to the posts, and the central midfielders come back to the edge of it, so a cross meets bodies.
            k = TUNING['box_drop']
            fl = self.ball.flight or {}
            if holder is None and fl.get('kind') == 'corner' and TUNING['corner_hold'] > 0:
                spot = self._corner_job(p, team)
                if spot is not None:
                    # S-40 (0.5.3): with a corner in the air a defender keeps the job he was given at the set piece, with his man goal-side
                    # or holding his zone. Before, the defenders went back toward their open-play shape as soon as it was struck and about
                    # a third of the attackers who met it had nobody within 3 m.
                    k = TUNING['corner_hold']
                    ax, ay = ax + (spot[0] - ax) * k, ay + (spot[1] - ay) * k
                    p.tx, p.ty = team.from_att(ax, ay)
                    p.urgency = 3
                    return
            crosser = holder if holder is not None else (fl.get('kicker') if fl.get('kind') == 'cross' else None)
            if k > 0 and crosser is not None and crosser.side != p.side:
                hx, hy = team.to_att(crosser.x, crosser.y)
                if hx < 32 and (hy < 20 or hy > 48):
                    if tactics.back_line(p, team):
                        ax += (min(ax, TUNING['box_drop_x']) - ax) * k
                        ay += (34 + (ay - 34) * 0.55 - ay) * k
                        urgency = 2
                    elif p.line == 'MID' and p.slot not in tactics.WIDE_SLOTS:
                        ax += (min(ax, TUNING['box_mid_x']) - ax) * k
                        ay += (34 + (ay - 34) * 0.5 - ay) * k
                        urgency = 2
            if holder is not None and self._open_ball[team.side] and tactics.back_line(p, team):
                hx, _ = team.to_att(holder.x, holder.y)
                if hx - ax < 40:
                    ax = max(ax - TUNING['open_ball_drop'], min(ax, 6.0))
            line_x = ax
            # Mark the nearest dangerous opponent near our zone, staying goal-side.
            opp = self.other(team)
            best = None
            tracking = False
            for o in opp.active():
                if o.is_gk:
                    continue
                oax, oay = team.to_att(o.x, o.y)
                d = dist(oax, oay, ax, ay)
                # B-45: a defender (or holding midfielder) picks up a runner in behind further from his own spot and goes with him, instead of
                # letting him go once he has run more than a few metres out of the zone; a better reader of the game picks the run up more often.
                run = o.run_until > t and (tactics.back_line(p, team) or p.slot in ('CDM', 'LDM', 'RDM')) and oax < pax + 6 and d < TUNING['track_run_range']
                key = d - (6.0 if run else 0.0)
                if (d < 11 or run) and (best is None or key < best[0]):
                    best = (key, oax, oay, run, o)
            if best:
                w = 0.65 * p.a('marking') + 0.2
                gx, gy, _ = unit(0 - best[1], 34 - best[2])
                mx, my = best[1] + gx * 1.6, best[2] + gy * 1.6
                if best[3]:
                    o = best[4]
                    ovx, ovy = (o.vx, o.vy) if team.direction == 1 else (-o.vx, -o.vy)
                    # Goal-side of where the runner is going, not where he is now.
                    mx, my = best[1] + ovx * 0.6 + gx * 1.2, best[2] + ovy * 0.6 + gy * 1.2
                    w = clamp(TUNING['track_run_weight'] * (0.5 + 0.5 * p.a('marking')) + 0.3 * p.a('positioning'), 0.0, 0.95)
                    tracking = True
                ax, ay = ax + (mx - ax) * w, ay + (my - ay) * w
            if not tracking and TUNING['line_hold_drop'] is not None and tactics.back_line(p, team):
                # S-40 (0.5.4): he marks across, but holds the line's depth (a step deeper or higher at most), so the back line stays a line.
                ax = clamp(ax, line_x - TUNING['line_hold_drop'], line_x + TUNING['line_hold_step'])
            if not tracking and p.line == 'DEF' and bx < TUNING['def_compact_range']:
                # B-45: with the ball near our box the back line narrows toward the posts and stays tight, so a pass or carry between
                # centre-back and full-back does not leave a man clean through.
                k = TUNING['def_compact'] * clamp((TUNING['def_compact_range'] - bx) / 15.0, 0.0, 1.0)
                ay += (34 + (by - 34) * 0.35 - ay) * k
                urgency = max(urgency, 2)
            if not tracking and TUNING['recover_on'] and holder is not None and holder.side != p.side:
                # 0.5.8 (B-56, B-57): recovery runs. On a break (their carrier within recover_range m of our goal and our defence caught
                # out, Match._defence_unset) a player caught upfield sprints back into the shooting lane between the ball and our goal,
                # rather than to his place in the shape; an outnumbered back line keeps recover_gap m goal-side of the carrier.
                hx, hy = team.to_att(holder.x, holder.y)
                if hx < TUNING['recover_range'] and self._defence_unset(team, hx) < TUNING['unset_margin']:
                    if pax > hx - 1.0 and p.line != 'FWD' and dist(pax, pay, hx, hy) < TUNING['recover_reach']:
                        gx, gy, gl = unit(0.0 - hx, 34.0 - hy)
                        depth = min(max(gl - 6.0, 2.0), TUNING['recover_depth'])
                        lat = clamp((tactics.slot_spec(team, p.slot)[1] - 34.0) * 0.15, -4.0, 4.0)
                        ax, ay = hx + gx * depth - gy * lat, hy + gy * depth + gx * lat
                        urgency = 3
                    elif tactics.back_line(p, team) and TUNING['recover_gap'] > 0:
                        ax = min(ax, max(hx - TUNING['recover_gap'], 4.0))
                        urgency = max(urgency, 3 if pax > hx - TUNING['recover_gap'] else 2)
            if tracking:
                urgency = 3
            elif pax > bx + 4 and p.line != 'FWD':
                urgency = 3          # caught upfield: recover goal-side at full speed
            elif dist(pax, pay, ax, ay) > 6:
                urgency = 2
        if in_poss and not p.is_gk and p.run_until <= t and TUNING['offside_recover']:
            # 0.5.5: his lag in the shape never carries him past the line he means to hold, and caught offside (the line stepped up)
            # he gets back at a run rather than strolling.
            ax = min(ax, max(line, off_line - 1.0))
            if pax > off_line - 0.5:
                urgency = 3
        if dist(pax, pay, ax, ay) > 12 and urgency < 2:
            urgency = 2
        p.tx, p.ty = team.from_att(ax, ay)
        p.urgency = urgency

    def _defence_unset(self, team, hx):
        """0.5.8 (B-56): how well is our defence set? Our outfield players goal-side of the ball (attacking coords, our goal at x = 0)
        less their outfield players level with it or ahead of it. Under unset_margin (recovery runs) or tac_foul_margin (tactical fouls)
        the defence is caught out. Worked out once per team per tick (both callers pass the carrier's x)."""
        key = (self.t, team.side)
        c = self._unset_cache
        if c[0] != key:
            ours = sum(1 for q in team.active() if not q.is_gk and team.to_att(q.x, q.y)[0] < hx - 1.0)
            theirs = sum(1 for q in self.other(team).active() if not q.is_gk and team.to_att(q.x, q.y)[0] < hx + 1.0)
            c[0], c[1] = key, ours - theirs
        return c[1]

    def _shape_lag(self, p, team, ax, ay):
        """S-40 (0.5.4): his place in the shape (attacking coords) follows where the shape says he should be with his own lag, so when the
        ball moves the team shifts over a second or three, each player on his own timing, rather than everyone at the same instant."""
        t = self.t
        if p.shape_lag is None:
            lo, hi = TUNING['shape_lag_def'] if tactics.back_line(p, team) else TUNING['shape_lag_other']
            p.shape_lag = max(0.0, self.rng.uniform(lo, hi) * (1.3 - 0.6 * p.a('positioning')))
        a = p.shape_anchor
        if p.shape_lag <= 0 or a is None or a[2] != team.direction or t - a[3] > 1.5:
            p.shape_anchor = (ax, ay, team.direction, t)
            return ax, ay
        k = 1.0 - math.exp(-(t - a[3]) / p.shape_lag)
        sx, sy = a[0] + (ax - a[0]) * k, a[1] + (ay - a[1]) * k
        p.shape_anchor = (sx, sy, team.direction, t)
        return sx, sy

    def _corner_job(self, p, team):
        """S-40 (0.5.3): where a defender's set-piece job puts him while a corner is in the air (his team's attacking coords): a metre goal-side
        of the attacker he was set to mark, or the zone he was given in his own box. None for anyone else (the man left upfield)."""
        tg = self.restart_targets
        if self._corner_jobs[0] is not tg:
            jobs = {}
            attackers = [q for q in tg if q.team != team.code and not q.is_gk]
            for d, (x, y) in tg.items():
                if d.team != team.code or d.is_gk:
                    continue
                a = min(attackers, key=lambda q: dist(x, y, *tg[q]), default=None)
                if a is not None and dist(x, y, *tg[a]) < 2.5:
                    jobs[d] = ('man', a)
                else:
                    zx, zy = team.to_att(x, y)
                    if zx < BOX_DEPTH and BOX_Y1 < zy < BOX_Y2:
                        jobs[d] = ('zone', (zx, zy))
            self._corner_jobs = (tg, jobs)
        job = self._corner_jobs[1].get(p)
        if job is None:
            return None
        if job[0] == 'zone':
            return job[1]
        a = job[1]
        if a.sent_off:
            return None
        oax, oay = team.to_att(a.x, a.y)
        gx, gy, _ = unit(0 - oax, 34 - oay)
        return oax + gx, oay + gy

    def _support_point(self, p, team, ax, ay, hax, hay):
        opps = [team.to_att(o.x, o.y) for o in self.other(team).active()]
        best, best_score = (ax, ay), -1e9
        for dx, dy in ((0, 0), (5, 0), (-5, 0), (0, 5), (0, -5), (4, 4), (4, -4), (-4, 4), (-4, -4)):
            cx, cy = clamp(ax + dx, 2, PITCH_LENGTH - 2), clamp(ay + dy, 2, PITCH_WIDTH - 2)
            open_d = min((dist(cx, cy, ox, oy) for ox, oy in opps), default=10)
            lane = min((seg_point_dist(hax, hay, cx, cy, ox, oy)[0] for ox, oy in opps), default=5)
            dh = dist(cx, cy, hax, hay)
            score = min(open_d, 8) + 1.2 * min(lane, 4) - 0.15 * math.hypot(dx, dy) - (4 if dh < 7 else 0) - (2 if dh > 32 else 0)
            if score > best_score:
                best, best_score = (cx, cy), score
        return best

    def _update_chasers(self):
        b = self.ball
        f = b.flight or {}
        pred = [(0.0, b.x, b.y, b.z, b.speed())] + physics.predict(b.x, b.y, b.z, b.vx, b.vy, b.vz, 4.0, every=0.2)
        for p in self.players:
            p.chasing = False
        if f.get('kind') == 'shot':
            return
        # Is the ball going out of play, and who would get the restart?
        exit_t = next((ts for ts, x, y, z, _ in pred if not (0 <= x <= PITCH_LENGTH and 0 <= y <= PITCH_WIDTH)), None)
        last = b.last_touch
        for team in (self.home, self.away):
            if exit_t is not None and last is not None and last.side != team.side:
                # The restart would be ours: let it run out unless it's close to our own goal line.
                ex = next((x for ts, x, y, z, _ in pred if ts >= exit_t), b.x)
                own_goal_x = 0 if team.direction == 1 else PITCH_LENGTH
                if abs(ex - own_goal_x) > 3:
                    continue
            options = []
            for p in team.active():
                if self.t < p.touch_ready_at - 0.3:
                    continue
                hands = p.is_gk and self.in_own_box(p)
                zmax = 2.5 if hands else 2.3
                if p.is_gk and not hands:
                    continue
                best = None
                for ts, x, y, z, _ in pred:
                    if not (0 <= x <= PITCH_LENGTH and 0 <= y <= PITCH_WIDTH):
                        break
                    if z > zmax:
                        continue
                    if p.is_gk and not self.in_own_box(p, x, y):
                        continue
                    need = decisions._reach_time(p.x, p.y, p.vmax(), x, y, react=0.1 if p.chasing else 0.2) - 0.8 / p.vmax()
                    if need <= ts:
                        best = (ts, x, y)
                        break
                if best is None:
                    ts, x, y, _, _ = pred[-1]
                    if not (0 <= x <= PITCH_LENGTH and 0 <= y <= PITCH_WIDTH):
                        continue
                    best = (decisions._reach_time(p.x, p.y, p.vmax(), x, y) + 1.0, x, y)
                options.append((best[0], p, best[1], best[2]))
            if not options:
                continue
            options.sort(key=lambda o: o[0])
            chosen = [options[0]]
            recv = f.get('receiver')
            for o in options[1:3]:
                if o[1] is recv and o[0] < options[0][0] + 1.2:
                    chosen.append(o)
            for ts, p, x, y in chosen:
                if self.t < p.react_at and p is not recv:
                    continue
                p.chasing = True
                p.tx, p.ty = x, y
                p.urgency = 3

    def _move_players(self):
        t = self.t
        b = self.ball
        for p in self.players:
            if p.sent_off:
                p.tx, p.ty = p.x, (-3.0 if p.y < 34 else PITCH_WIDTH + 3.0)
                p.urgency = 0

            dive = self.gk_dive.get(p.idx) if p.is_gk else None
            if dive and t >= dive['at'] and t <= dive['until']:
                # Keeper moves (dives) across the goal line toward where they read the shot.
                dx = (dive['x'] - p.x) if dive.get('x') is not None else 0.0
                dy = dive['y'] - p.y
                dd = math.hypot(dx, dy)
                k = min(1.0, TUNING['gk_dive_speed'] * TICK / dd) if dd > 1e-9 else 0.0
                p.vx, p.vy = dx * k / TICK, dy * k / TICK
                p.x += dx * k
                p.y += dy * k
                p.distance += dd * k
                continue
            if dive and t > dive['until']:
                del self.gk_dive[p.idx]

            dx, dy = p.tx - p.x, p.ty - p.y
            ux, uy, d = unit(dx, dy)
            # Close enough to a positional target: stroll or stand rather than constantly adjusting.
            if p.urgency <= 1 and d < 2.0 and b.holder is not p:
                d = 0.0 if d < 1.0 else d
                p.urgency = 0
            vmax = min(p.vmax(), MAX_PLAYER_SPEED)
            if b.holder is p:
                if p.action and p.action.get('clear'):
                    vmax *= TUNING['clear_run_speed'] + TUNING['clear_run_skill'] * p.a('dribbling')   # 0.5.6: clear of the last man, he knocks it on and runs
                else:
                    vmax *= 0.62 + 0.25 * p.a('dribbling')
            if t < p.stunned_until:
                vmax *= 0.45
            mode = vmax if p.urgency >= 3 else min(vmax, SPEEDS[p.urgency])
            want = min(mode, math.sqrt(2 * 4.0 * max(0.0, d - 0.25)))
            dvx, dvy = ux * want - p.vx, uy * want - p.vy
            cur = math.hypot(p.vx, p.vy)
            limit = (p.accel if want >= cur else p.accel * 1.8) * TICK
            dv = math.hypot(dvx, dvy)
            if dv > limit:
                dvx, dvy = dvx / dv * limit, dvy / dv * limit
            p.vx += dvx
            p.vy += dvy
            sp = math.hypot(p.vx, p.vy)
            if sp > vmax:
                p.vx, p.vy = p.vx / sp * vmax, p.vy / sp * vmax
                sp = vmax
            p.x = clamp(p.x + p.vx * TICK, -4.0, PITCH_LENGTH + 4.0)
            p.y = clamp(p.y + p.vy * TICK, -4.0, PITCH_WIDTH + 4.0)
            p.distance += sp * TICK
            if sp > 0.6:
                p.fx, p.fy = p.vx / sp, p.vy / sp
            else:
                fx, fy, fd = unit(b.x - p.x, b.y - p.y)
                if fd > 0.5:
                    p.fx, p.fy = fx, fy
            r = sp / max(p.vmax_base, 1)
            p.energy -= TICK * (0.00003 + 0.00026 * r * r * r) * (1.35 - p.a('stamina'))
            if r < 0.25:
                p.energy += TICK * 0.00004
            p.energy = clamp(p.energy, 0.0, 1.0)

        # Keep players from standing inside each other.
        act = [p for p in self.players if not p.sent_off]
        for i in range(len(act)):
            a = act[i]
            for j in range(i + 1, len(act)):
                c = act[j]
                dx, dy = c.x - a.x, c.y - a.y
                d2 = dx * dx + dy * dy
                if d2 < 0.64 and d2 > 1e-9:
                    d = math.sqrt(d2)
                    push = (0.8 - d) * 0.25
                    a.x -= dx / d * push
                    a.y -= dy / d * push
                    c.x += dx / d * push
                    c.y += dy / d * push

    # ---------- output ----------

    def _record_frame(self, force=False):
        if not force and self.t + 1e-9 < self.next_frame:
            return
        b = self.ball
        row = [int(round(self.t * 10)), int(round(b.x * 10)), int(round(b.y * 10)), int(round(b.z * 10)),
               b.holder.idx if b.holder is not None else -1, 1 if (self.phase == 'play') else 0]
        for p in self.players:
            row.append(int(round(p.x * 10)))
            row.append(int(round(p.y * 10)))
        if self.frames and self.frames[-1][0] == row[0]:
            self.frames[-1] = row
        else:
            self.frames.append(row)
        if not force:
            self.next_frame += 1.0 / self.fps
