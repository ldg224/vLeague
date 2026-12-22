"""Live matches (trial, 21 Dec 2026): the same engine, played a moment at a time while the two managers change things.

A LiveMatch is a Match that can be stopped after any tick. Nothing in engine.py changes for it, so league simulations play exactly as before.
js/live-worker.js drives it: `advance(t)` plays up to match time t, `command(...)` is what a manager asked for, `state()` is what the page shows.

    home / away side = 0 / 1
    status: 'lobby' -> 'play' -> 'half_time' -> 'play' -> 'full_time'
"""

from . import output, tactics
from .config import TICK
from .engine import BOOST_MATCH_SECONDS, Match
from . import rating as match_rating
from .geometry import clamp

MAX_SUBS = 5
SETTINGS = ('tempo', 'pressing', 'width', 'line_height', 'directness')
# What a player can be told. forward / back move where he stands with his team on the ball; careful makes him go in softer (fewer fouls and cards,
# and fewer tackles).
INSTRUCTIONS = ('forward', 'back', 'careful')
PUSH = 9.0            # metres further up (forward) or back (back) in possession
CAREFUL = 0.25        # his aggression is multiplied by this
AI_SUB_MINUTES = (60, 70, 80)
# Players tire this many times faster than in a simulated match, where nobody can be taken off and they end at about 0.88 to 0.98. Only in a live
# match, so that fresh legs are worth something.
FATIGUE = 4.0
# A substitution as it is seen, in match seconds: the fourth official's board goes up, the player jogs to the halfway line, his replacement waits there until
# he is off, and play waits for both. In a fast match everything but the running is stretched (LiveMatch.stretch), so there is still time to see it.
CHANGE = 28.0         # from the board going up to the earliest restart
NEXT_CHANGE = 12.0    # and to the next board, when several change at once
HALF_TIME_CHANGE = 12.0   # one made at half-time: only the player coming on, before the second half kicks off
HALF_TIME_NEXT = 8.0      # and each one after it
SEES_BOARD = 3.5      # before the player going off sets off
OFF_WITHIN = 10.0     # how long he takes to get there, if he can (never faster than OFF_SPEED)
OFF_SPEED = 5.5
WAIT_X, WAIT_Y = 56.6, -1.4   # where the substitute waits: the far touchline, beside the fourth official (FOURTH in js/viewer/live-broadcast.js)


class LiveMatch(Match):
    def __init__(self, home, away, fatigue=FATIGUE, **kw):
        super().__init__(home, away, **kw)
        self.fatigue = fatigue
        self.status = 'lobby'
        self.auto = [True, True]            # a side with no manager watching is run by the computer
        self.instr = {}                     # player id -> one of INSTRUCTIONS
        self.pending = [[], []]             # substitutions waiting for the ball to go dead: [(off id, on id)]
        self.subs_used = [0, 0]
        self._ai_subs = [list(AI_SUB_MINUTES), list(AI_SUB_MINUTES)]
        self._aggression = {}
        self._script = None
        self._sent_frames = 0
        self._sent_events = 0
        self._open_shots = []
        self._stops = []
        self.speed = 2.0                    # match seconds a real second
        self._changes = []                  # substitutions being walked: { out, sub, t, gate, pace, through }
        self._change_n = 0
        self._next_change = 0.0
        self._hold = 0.0                    # play can't restart before this

    # ---------- the clock ----------

    def _play(self):
        """Match.run() with a stop after every tick and a wait at half-time. No extra time."""
        first_dir = self.rng.choice((1, -1))
        first_kick = self.rng.choice((self.home, self.away))
        for period in (1, 2):
            self.home.direction = first_dir if period == 1 else -first_dir
            self.away.direction = -self.home.direction
            self._start_period(period, first_kick if period == 1 else self.other(first_kick))
            while not self._period_over():
                self._tick()
                yield
            self._resolve_pass('end_of_period')
            self._record_frame(force=True)
            self.ev('period_end', team=None, x=self.ball.x, y=self.ball.y)
            self.periods[-1]['end_t'] = round(self.t, 2)
            self.periods[-1]['added_minutes'] = self.added
            self.status = 'half_time' if period == 1 else 'full_time'
            yield

    def kick_off(self):
        """Starts the match, or the second half."""
        if self.status == 'lobby':
            self._script = self._play()
            self.status = 'play'
        elif self.status == 'half_time':
            self.status = 'play'
            self._sent_frames = max(0, len(self.frames) - 1)   # the kick-off frame takes the place of the half's last one: tell it again

    def advance(self, until):
        while self.status == 'play' and self.t < until:
            next(self._script, None)
        return self.t

    def _tick(self):
        super()._tick()
        if self.tick % 50 == 0:
            self._auto_subs()
        if self.phase == 'dead' and (self.pending[0] or self.pending[1]) and self.restart and self.restart['kind'] != 'penalty':
            # Once the stoppage has run its course (a goal celebrated, a replay shown), one after another
            if self.t >= self._next_change and (self.restart.get('changing') or self.t >= self.restart['ready_at'] - 1):
                self._next_sub()

    def _start_period(self, period, kicker):
        self._changes = []
        made = self._half_time_subs() if period == 2 else []
        super()._start_period(period, kicker)
        for i, (out, sub) in enumerate(made):
            until = self._change(None, sub, HALF_TIME_CHANGE + HALF_TIME_NEXT * i, i, HALF_TIME_NEXT * i)
            self.ev('substitution', sub, off=out.id, reason='half_time', until=round(until, 2))
        if made:
            self._wait_for_changes()
            self._record_frame(force=True)   # the ones coming on start from the touchline, not from their places

    def _start_restart(self, kind, team, spot, delay, taker=None, **extra):
        super()._start_restart(kind, team, spot, delay, taker=taker, **extra)
        self._wait_for_changes()
        self._stops.append({'t': round(self.t, 2), 'at': round(self.restart['ready_at'], 2), 'kind': kind, 'team': team.code,
                            'x': round(spot[0], 1), 'y': round(spot[1], 1)})

    def _update_mood(self):
        super()._update_mood()
        for team in (self.home, self.away):
            if not self.auto[team.side]:
                team.mood = team.on_top = 0.0    # the manager is here: his settings are played as they are, not leaned on by the score and the clock

    def _move_players(self):
        before = [p.energy for p in self.players]
        spots = [(c['out'].x, c['out'].y) for c in self._changes]
        super()._move_players()
        self._walk_changes(spots)
        if self.fatigue != 1:
            for p, was in zip(self.players, before):
                if p.energy < was:
                    p.energy = max(0.0, was - (was - p.energy) * self.fatigue)

    def _shape_target(self, p, team, bx, by, in_poss, off_line, holder):
        told = self.instr.get(p.id)
        if told == 'back':
            p.run_until = 0
        super()._shape_target(p, team, bx, by, in_poss, off_line, holder)
        if told not in ('forward', 'back') or not in_poss or p.is_gk:
            return
        ax, ay = team.to_att(p.tx, p.ty)
        if told == 'forward' and p.run_until <= self.t:
            ax = max(ax, min(ax + PUSH, off_line - 1.0, 100.0))
        elif told == 'back':
            p.run_until = 0
            ax = min(ax, max(ax - PUSH, 12.0))
        p.tx, p.ty = team.from_att(ax, ay)

    # ---------- substitutions ----------

    def _team(self, side):
        return self.home if side == 0 else self.away

    def _find(self, team, pid, bench=False):
        return next((p for p in (team.bench if bench else team.active()) if str(p.id) == str(pid)), None)

    @property
    def stretch(self):
        return clamp(self.speed / 4.5, 1.0, 1.5)

    def _take_pending(self):
        """The next substitution that can still be made: (team, off, on), or None."""
        for side in (0, 1):
            team = self._team(side)
            while self.pending[side]:
                off, on = self.pending[side].pop(0)
                out, sub = self._find(team, off), self._find(team, on, bench=True)
                if out and sub and self.subs_used[side] < MAX_SUBS:   # he may have been sent off while the sub waited
                    return team, out, sub
        return None

    def _next_sub(self):
        found = self._take_pending()
        if found:
            self._sub(*found)
            until = self._change(*found[1:], CHANGE, self._change_n % 2)      # two at once stand side by side
            self._change_n += 1
            self.stoppages += 30
            self.ev('substitution', found[2], off=found[1].id, reason='manager', until=round(until, 2))
            self.restart['changing'] = True
            self._wait_for_changes()

    def _half_time_subs(self):
        made = []
        while found := self._take_pending():
            self._sub(*found)
            made.append(found[1:])
        return made

    def _keeper_off(self, team):
        super()._keeper_off(team)
        e = self.events[-1]
        if e['type'] == 'substitution' and e.get('reason') == 'keeper_sent_off':
            by_id = {p.id: p for p in team.players}
            e['until'] = round(self._change(by_id[e['off']], by_id[e['player']], CHANGE, 0), 2)

    def _change(self, out, sub, seconds, place, wait=0.0):
        """Puts the substitute on the touchline and starts the walk. Returns the earliest moment play can restart."""
        x, at = WAIT_X + (3.2 if out else 1.4) * place, self.t + wait * self.stretch
        sub.seat = (x, WAIT_Y)
        sub.x, sub.y = sub.seat
        sub.vx = sub.vy = 0.0
        if out:
            gate = (x + 1.6, -0.9)
            far = ((out.x - gate[0]) ** 2 + (out.y - gate[1]) ** 2) ** 0.5
            self._changes.append({'out': out, 'sub': sub, 't': at, 'gate': gate, 'through': False,
                                  'pace': clamp(far / (OFF_WITHIN * self.stretch), 1.6, OFF_SPEED)})
        else:
            self._changes.append({'out': sub, 'sub': sub, 't': at, 'gate': None, 'through': False, 'pace': 0})
        self._next_change = self.t + NEXT_CHANGE * self.stretch
        until = self.t + seconds * self.stretch
        self._hold = max(self._hold, until)
        return until

    def _wait_for_changes(self):
        r = self.restart
        if r and r['ready_at'] < self._hold:
            r['ready_at'], r['max_at'] = self._hold, self._hold + 8

    def _walk_changes(self, spots):
        """The player going off jogs to the halfway line and away behind it; the one coming on stays put until he is there."""
        for c, (x, y) in zip(list(self._changes), spots):
            out, sub, since = c['out'], c['sub'], self.t - c['t'] - SEES_BOARD * self.stretch
            if out is sub:      # made at half-time
                c['through'] = since >= 0
                if c['through']:
                    self._changes.remove(c)
            else:
                to = (c['gate'][0] + 8.0, -4.0) if c['through'] else c['gate']
                far = ((to[0] - x) ** 2 + (to[1] - y) ** 2) ** 0.5
                step = min(far, (2.5 if c['through'] else min(c['pace'], 1 + 3 * since)) * TICK) if since > 0 else 0.0
                out.vx = out.vy = 0.0
                if far > 1e-6:
                    out.vx, out.vy = (to[0] - x) / far * step / TICK, (to[1] - y) / far * step / TICK
                out.x, out.y = x + out.vx * TICK, y + out.vy * TICK
                if far - step < 0.05:
                    if c['through']:
                        self._changes.remove(c)
                    c['through'] = True
            if not c['through']:
                sub.x, sub.y = sub.seat
                sub.vx = sub.vy = 0.0

    def _sub(self, team, out, sub):
        team.bench.remove(sub)
        out.sent_off = True          # off the pitch for good, as the engine's own substitutions
        out.chasing = False
        out.action = None
        if self.ball.holder is out:
            self.ball.holder = None
        sub.slot, sub.line, sub.side = out.slot, out.line, team.side
        sub.idx = len(self.players)
        sub.setup_physical()
        team.players.append(sub)
        self.players.append(sub)
        if out in self.restart_targets:
            self.restart_targets[sub] = self.restart_targets.pop(out)
        self.instr.pop(out.id, None)
        self.subs_used[team.side] += 1

    def _auto_subs(self):
        minute = self._game_minute()
        for side in (0, 1):
            due = self._ai_subs[side]
            if not due or minute < due[0]:
                continue
            due.pop(0)
            if not self.auto[side]:
                continue
            team = self._team(side)
            for out in sorted((p for p in team.active() if not p.is_gk), key=lambda p: (p.energy, p.id)):
                like = [p for p in team.bench if p.position == out.position]
                if like and self.subs_used[side] < MAX_SUBS:
                    self.pending[side].append((out.id, max(like, key=lambda p: (p.ability, p.id)).id))
                    break

    # ---------- what a manager can ask for ----------

    def command(self, side, cmd):
        """Does one thing for a side. Returns '' when done, else why it can't be."""
        team, kind = self._team(side), cmd.get('kind')
        if self.status == 'full_time':
            return 'The match is over.'
        if kind == 'tactics':
            for k in SETTINGS:
                v = (cmd.get('values') or {}).get(k)
                if isinstance(v, (int, float)) and not isinstance(v, bool) and v == v:
                    team.tactics[k] = clamp(float(v), 0.0, 1.0)
            return ''
        if kind == 'formation':
            return self._formation(team, cmd.get('value'))
        if kind == 'instruction':
            p = self._find(team, cmd.get('player'))
            if not p or p.is_gk:
                return 'That player isn’t on the pitch.'
            return self._instruct(p, cmd.get('value'))
        if kind == 'switch':
            a, b = self._find(team, cmd.get('player')), self._find(team, cmd.get('with'))
            if not a or not b or a is b:
                return 'Both players need to be on the pitch.'
            if a.is_gk or b.is_gk:
                return 'The goalkeeper can’t switch position.'
            a.slot, a.line, b.slot, b.line = b.slot, b.line, a.slot, a.line
            for p in (a, b):
                p.shape_anchor = p.shape_lag = None
            return ''
        if kind == 'sub':
            return self._ask_sub(team, cmd.get('off'), cmd.get('on'))
        if kind == 'cancel_sub':
            self.pending[side] = [x for x in self.pending[side] if str(x[0]) != str(cmd.get('off'))]
            return ''
        return 'Unknown instruction.'

    def _instruct(self, p, value):
        if p.id in self._aggression:
            p.attrs['aggression'] = self._aggression.pop(p.id)
        self.instr.pop(p.id, None)
        if value in INSTRUCTIONS:
            self.instr[p.id] = value
            if value == 'careful':
                self._aggression[p.id] = p.attrs['aggression']
                p.attrs['aggression'] = p.attrs['aggression'] * CAREFUL
        return ''

    def _formation(self, team, name):
        if not isinstance(name, str) or name not in tactics.FORMATIONS:
            return 'That formation can’t be played.'
        lobby = self.status == 'lobby'
        pool = team.players + team.bench if lobby else team.active()
        gk = next((p for p in pool if p.is_gk), None)
        picks = tactics.assign_lineup(pool, name, {'GK': gk.id} if gk else None)
        team.formation, team.spots = name, None
        for p, slot in picks:
            p.slot, p.line = slot, tactics.FORMATIONS[name][slot][0]
            p.shape_anchor = p.shape_lag = None
        if lobby:
            team.players = [p for p, _ in picks]
            team.bench = [p for p in pool if p not in team.players]
            self._seat_everyone()
        return ''

    def _seat_everyone(self):
        """Before kick-off the line-ups can still change: number the 22 again."""
        self.players = self.home.players + self.away.players
        for i, p in enumerate(self.players):
            p.idx, p.side = i, 0 if p in self.home.players else 1
            p.setup_physical()
        for team in (self.home, self.away):
            for p in team.bench:
                p.slot = p.line = ''
                self._instruct(p, None)

    def _ask_sub(self, team, off, on):
        side = team.side
        out, sub = self._find(team, off), self._find(team, on, bench=True)
        if not out:
            return 'That player isn’t on the pitch.'
        if not sub:
            return 'That player isn’t on the bench.'
        if out.is_gk != (sub.position == 'GK'):
            return 'Swap a goalkeeper for a goalkeeper.'
        if self.status == 'lobby':
            sub.slot, sub.line = out.slot, out.line
            team.players[team.players.index(out)] = sub
            team.bench[team.bench.index(sub)] = out
            self._seat_everyone()
            return ''
        waiting = [x for x in self.pending[side] if str(x[0]) != str(off) and str(x[1]) != str(on)]
        if self.subs_used[side] + len(waiting) >= MAX_SUBS:
            return f'All {MAX_SUBS} substitutions are used.'
        self.pending[side] = waiting + [(out.id, sub.id)]
        return ''

    # ---------- what the page is told ----------

    def _ratings(self):
        if not self.periods:
            return {}
        view = {'players': [{'id': p.id, 'team': p.team, 'slot': p.slot, 'position': p.position} for p in self.players],
                'teams': {k: {'code': t.code, 'formation': t.formation} for k, t in (('home', self.home), ('away', self.away))},
                'periods': self.periods, 'events': self.events}
        return match_rating.ratings(view, t=self.t, end=BOOST_MATCH_SECONDS, penalty=False)

    def state(self):
        rated = self._ratings()
        sides = []
        for side, team in ((0, self.home), (1, self.away)):
            sides.append({
                'code': team.code, 'formation': team.formation, 'auto': self.auto[side],
                'tactics': {k: team.tactics.get(k, 0.5) for k in SETTINGS},
                'subs': self.subs_used[side], 'pending': [[str(a), str(b)] for a, b in self.pending[side]],
                'players': [{'i': p.idx, 'id': str(p.id), 'slot': p.slot, 'gk': p.is_gk, 'on': not p.sent_off, 'e': round(p.energy, 2),
                             'y': p.yellow, 'told': self.instr.get(p.id), 'r': rated.get(p.id)} for p in team.players],
                'bench': [str(p.id) for p in team.bench],
            })
        out = {'status': self.status, 't': round(self.t, 1), 'period': self.period, 'score': list(self.score), 'periods': self.periods, 'sides': sides}
        if self.periods:
            stats = output._team_stats(self, output._player_stats(self))
            out['stats'] = [stats[k] for k in ('home', 'away')]
        return out

    SHOWN = ('goal', 'card', 'substitution', 'period_start', 'period_end', 'corner', 'offside', 'penalty', 'added_time', 'woodwork')

    PLAY = ('id', 't', 'period', 'minute', 'type', 'team', 'player', 'x', 'y', 'on', 'off', 'penalty', 'card', 'subtype', 'on_target', 'xg', 'outcome',
            'scorer', 'assist', 'own_goal', 'minutes', 'poss', 'reason', 'until',
            # for live 3D, sent only when known. body: a shot's head or foot; header: a headed pass; height: a pass high or ground; result: a save caught or parried.
            # end_x, end_y: where a pass was meant to go. A shot has end_y, end_z: where it would cross the goal line (absent if it never would).
            'body', 'header', 'height', 'end_x', 'end_y', 'end_z', 'result',
            # for the commentary's goal calls. A goal: the id of its shot, and the score after it. A shot: its speed. won: take-ons, tackles, aerial duels.
            'shot', 'score', 'speed', 'won')

    def news(self):
        """What happened since the last call. frames: the positions. events: what the page tells in words; a shot is told once it is known how it ended.
        For the broadcast view (js/viewer/live-broadcast.js) - play: everything on the pitch as it happens; stops: each time the ball went dead, where play
        restarts and the earliest it can (at), so a replay fits the stoppage; periods."""
        rows = self.frames[self._sent_frames:]
        self._sent_frames = len(self.frames)
        new = self.events[self._sent_events:]
        self._sent_events = len(self.events)
        tell = [e for e in new if e['type'] in self.SHOWN]
        self._open_shots += [e for e in new if e['type'] == 'shot']
        done = [e for e in self._open_shots if e.get('outcome')]
        self._open_shots = [e for e in self._open_shots if not e.get('outcome')]
        tell += [e for e in done if e['outcome'] != 'goal']
        keep = ('id', 't', 'period', 'minute', 'type', 'team', 'player', 'scorer', 'assist', 'own_goal', 'card', 'off', 'outcome', 'minutes',
                'score', 'shot', 'part', 'x', 'y', 'xg', 'on_target', 'end_y', 'end_z', 'subtype', 'body', 'poss')   # as the match page's Facts and Stats read them
        stops, self._stops = self._stops, []
        slim = lambda e, keys: {k: e[k] for k in keys if e.get(k) is not None}
        return {'frames': rows, 'events': [slim(e, keep) for e in tell], 'play': [slim(e, self.PLAY) for e in new], 'stops': stops, 'periods': self.periods}


def build_live(league, home_code, away_code, seed, fps=4, fatigue=FATIGUE):
    from . import teams
    return LiveMatch(teams.build_team(league, home_code), teams.build_team(league, away_code), seed=seed, fps=fps, fatigue=fatigue,
                     info={'home': home_code, 'away': away_code, 'live': True})
