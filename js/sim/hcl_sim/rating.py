"""Match ratings (B-60, 28 Dec 2026; B-48 before it).

No provider publishes its formula, so this copies what they do say. Sofascore: everyone starts at 6.5, the scale is 3 to 10, and goals,
assists, big chances, penalties, last-ditch defending, cards and errors move it most. Flashscore: actions are measured by role and
against what players in that role usually do; finishing and shot stopping are judged on how good the shots were. Wyscout: the progressive
pass rule. The order of the weights also follows the Premier League's public Bonus Points table (goal over assist over everything else,
penalties less) and Ball, Huynh and Varley (2025), who found shots on target, key passes and take-ons
matter most in published ratings and defending less, but steadily. The numbers themselves are ours, set on 120 simulated matches,
and so is counting a goal from deeper for a little more (the Bonus Points table does the opposite).

    rating = shape(6.5 + goals, assists and every action x its weight - what a typical player in that role adds in the same minutes)

An ordinary game is 6.5-7.0, a good one 7.5-8, a goal and an assist or a brace about 8, a hat-trick about 9; 10 is a freak game. Poor
games run down through the 5s and only a disaster is under 4.5. Ratings run 3.0-10.0.

It works from the match file itself (players, teams, periods, events), so js/live-rating.js runs the same steps on the events up
to any moment of the match and gets the same numbers at full time. KEEP THE TWO IN STEP.
"""

import math

from .tactics import slot_want

BASE = 6.5
LOW, HIGH = 3.0, 10.0
# What a typical player in that role adds over a full match (120 real-squad matches, 28 Dec 2026), so the average lands at about 6.8
# whatever the role. Forwards measured 1.29; theirs is kept lower so a quiet game up front isn't punished for the goals others score.
NORM = {'GK': 0.27, 'DEF': 0.32, 'MID': 0.91, 'FWD': 1.20}
GOAL = {'GK': 1.3, 'DEF': 1.3, 'MID': 1.2, 'FWD': 1.1}   # a goal from deeper is rarer, so it counts a little more
PEN_GOAL = 0.7          # a penalty scored, whoever takes it
UP, DOWN = 6.0, 3.2     # how slowly the curve flattens above and below BASE (shape)
WEIGHTS = {
    'assists': 0.7, 'own': -0.9, 'yellow': -0.25, 'red': -1.3,
    'xg': 0.25, 'sot': 0.1, 'off_target': -0.04, 'big_missed': -0.25, 'pen_missed': -0.7, 'pen_won': 0.3,
    'xa': 0.4, 'key': 0.08, 'big_created': 0.15, 'done': 0.005, 'prog': 0.04, 'box': 0.06, 'dribbles': 0.1, 'fouled': 0.04,
    'tackles': 0.1, 'inter': 0.06, 'blocks': 0.08, 'clear': 0.03, 'aerials': 0.05, 'recov': 0.02,
    'beaten': -0.08, 'miscontrols': -0.05, 'fouls': -0.05, 'offsides': -0.04, 'pen_conceded': -0.5, 'err_shot': -0.25, 'err_goal': -0.6,
}
BAD_PASS = -0.018
# S-25: taken off for playing out of position (keep js/pitch.js positionPenalty in step).
OUT_OF_POSITION = {
    'GK': {'DEF': 4.0, 'MID': 4.0, 'FWD': 4.0},
    'DEF': {'GK': 3.5, 'MID': 0.5, 'FWD': 3.0},
    'MID': {'GK': 3.5, 'DEF': 0.5, 'FWD': 0.5},
    'FWD': {'GK': 4.0, 'DEF': 3.0, 'MID': 0.5},
}
ERROR_WINDOW = 10.0     # seconds: a loss in his own half that the other side turns into a shot within this time is an error
BIG_CHANCE = 0.3        # a chance of 30% or more, penalties aside
PEN_ON_TARGET = 0.83    # how often a penalty that is on target goes in


def shape(r):
    """One smooth curve through BASE: each extra good (or bad) thing moves the rating a little less than the one before. No steps or
    flat spots, so ratings don't bunch up at either end."""
    z = r - BASE
    return BASE + (UP * (1 - math.exp(-z / UP)) if z > 0 else -DOWN * (1 - math.exp(z / DOWN)))


def _blank():
    return {'goals': 0, 'own': 0, 'assists': 0, 'key': 0, 'xa': 0.0, 'xg': 0.0, 'sot': 0, 'passes': 0, 'done': 0, 'tackles': 0,
            'inter': 0, 'clear': 0, 'blocks': 0, 'dribbles': 0, 'beaten': 0, 'aerials': 0, 'miscontrols': 0, 'fouls': 0, 'offsides': 0,
            'yellow': 0, 'red': 0, 'saves': 0, 'conceded': 0, 'xgot_faced': 0.0, 'pen_missed': 0, 'pen_won': 0, 'pen_conceded': 0,
            'err_shot': 0, 'err_goal': 0, 'pen_goals': 0, 'off_target': 0, 'big_missed': 0, 'big_created': 0, 'prog': 0, 'box': 0,
            'recov': 0, 'fouled': 0, 'own_conceded': 0}


def on_target_goal(xg, pen=False):
    """The chance that a shot on target goes in, from its xG (xG is per shot, and most shots miss the target, so on its own it credits a
    keeper with far too little). A logistic fit to 1,600 shots on target from 120 matches."""
    return PEN_ON_TARGET if pen else 1 / (1 + math.exp(-(1.621 + 1.180 * math.log(max(xg or 0.0, 0.01)))))


def _pass_gain(e, right):
    """(progressive, into the box) for a completed pass. Progressive is Wyscout's rule: 30 m nearer goal inside your own half, 15 m
    across halfway, 10 m inside theirs."""
    if None in (e.get('x'), e.get('end_x'), e.get('end_y')) or e.get('restart') == 'goal_kick':
        return False, False
    a, b = (e['x'], e['end_x']) if right else (105 - e['x'], 105 - e['end_x'])
    need = 30 if b < 52.5 else 15 if a < 52.5 else 10
    return b - a >= need, a < 88.5 <= b and abs(e['end_y'] - 34) < 20.15


def _times(data):
    """({player: when he left}, {player: when he came on}) for sendings-off and substitutions."""
    left, came = {}, {}
    for e in data['events']:
        if e['type'] == 'card' and e.get('card') != 'yellow':
            left[e['player']] = e['t']
        if e['type'] == 'substitution':
            left[e['off']] = e['t']
            came[e['player']] = e['t']
    return left, came


def tallies(data, t=None):
    """Each player's counts from the events up to match second t (all of them if t is None)."""
    t = float('inf') if t is None else t
    home = data['teams']['home']['code']
    S = {p['id']: _blank() for p in data['players']}
    team = {p['id']: p['team'] for p in data['players']}
    gk = {p['id']: p['slot'] == 'GK' for p in data['players']}
    left, came = _times(data)

    def on_pitch(pid, at):
        return came.get(pid, 0.0) <= at <= left.get(pid, float('inf'))

    def attacks_right(code, at):   # which way `code` attacks at match second `at`
        per = [p for p in data['periods'] if p['start_t'] <= at + 1e-6] or data['periods'][:1]
        right = not per or per[-1]['home_attacks'] == 'right'
        return right if code == home else not right

    losses = []   # events where a ball was lost in the loser's own half: miscontrols and intercepted passes
    err_by_shot = {}   # shot id -> the player whose error gave it
    score = [0, 0]
    for e in data['events']:
        if e['t'] > t:
            break
        pid, typ = e.get('player'), e['type']
        s = S.get(pid)
        if typ == 'pass' and s:
            s['passes'] += 1
            if e.get('outcome') == 'complete':
                s['done'] += 1
                prog, box = _pass_gain(e, attacks_right(e.get('team'), e['t']))
                s['prog'] += prog
                s['box'] += box
            elif e.get('outcome') == 'intercepted':
                losses.append(e)
        elif typ == 'shot':
            pen = e.get('subtype') == 'penalty'
            big = not pen and (e.get('xg') or 0.0) >= BIG_CHANCE
            if s:
                if e.get('outcome') == 'off_target':
                    s['off_target'] += 1
                if big and e.get('outcome') not in ('goal', None):
                    s['big_missed'] += 1
                if pen and e.get('outcome') == 'goal':
                    s['pen_goals'] += 1
                if e.get('outcome') in ('goal', 'saved'):
                    s['sot'] += 1
                if not pen:
                    s['xg'] += e.get('xg') or 0.0
                if pen and e.get('outcome') not in ('goal', None):
                    s['pen_missed'] += 1
            a = S.get(e.get('assist_candidate'))
            if a:
                a['key'] += 1
                a['xa'] += e.get('xg') or 0.0
                a['big_created'] += big
            if e.get('outcome') in ('goal', 'saved'):
                for q in S:
                    if gk[q] and team[q] != e.get('team') and on_pitch(q, e['t']):
                        S[q]['xgot_faced'] += on_target_goal(e.get('xg'), pen)
            # An error: the shot came within ERROR_WINDOW s of a ball the other side lost in its own half, with the ball not lost again.
            for L in reversed(losses):
                if e['t'] - L['t'] > ERROR_WINDOW:
                    break
                if L.get('team') != e.get('team') and e.get('poss', 0) - L.get('poss', 0) <= 1 and S.get(L['player']) is not None:
                    S[L['player']]['err_shot'] += 1
                    err_by_shot[e['id']] = L['player']
                    losses.remove(L)
                    break
        elif typ == 'goal':
            if e.get('own_goal'):
                if S.get(e.get('scorer')):
                    S[e['scorer']]['own'] += 1
            elif S.get(e.get('scorer')):
                S[e['scorer']]['goals'] += 1
            if S.get(e.get('assist')):
                S[e['assist']]['assists'] += 1
            score[0 if e['team'] == home else 1] += 1
            for q in S:
                if team[q] != e['team'] and on_pitch(q, e['t']):
                    S[q]['conceded'] += 1
                    S[q]['own_conceded'] += bool(e.get('own_goal'))
            if e.get('shot') in err_by_shot:
                S[err_by_shot[e['shot']]]['err_goal'] += 1
        elif typ == 'control' and s and e.get('how') == 'interception':
            s['inter'] += 1
        elif typ == 'control' and s and e.get('how') == 'recovery':
            s['recov'] += 1
        elif typ == 'tackle' and s and e.get('won'):
            s['tackles'] += 1
        elif typ == 'take_on' and s:
            s['dribbles'] += 1
            if S.get(e.get('opponent')):
                S[e['opponent']]['beaten'] += 1
        elif typ == 'clearance' and s:
            s['clear'] += 1
        elif typ == 'block' and s:
            s['blocks'] += 1
        elif typ == 'aerial_duel' and s:
            s['aerials'] += 1
        elif typ == 'foul' and s:
            s['fouls'] += 1
            if S.get(e.get('on')):
                S[e['on']]['fouled'] += 1
            if e.get('penalty'):
                s['pen_conceded'] += 1
                if S.get(e.get('on')):
                    S[e['on']]['pen_won'] += 1
        elif typ == 'card' and s:
            s['yellow' if e.get('card') == 'yellow' else 'red'] += 1
        elif typ == 'offside' and s:
            s['offsides'] += 1
        elif typ == 'miscontrol' and s:
            s['miscontrols'] += 1
            losses.append(e)
        elif typ == 'save' and s:
            s['saves'] += 1
        # keep only losses in the loser's own half
        if losses and losses[-1] is e and e.get('x') is not None:
            right = attacks_right(e.get('team'), e['t'])
            if (e['x'] > 52.5) == right:
                losses.pop()
    return S, score


def raw(s, pos, is_gk, is_def, frac, mine, theirs, clean):
    """The rating before the curve. pos: the role he played; frac: how much of a full match he played; clean: the same if he has kept a
    clean sheet, else 0."""
    r = BASE + GOAL.get(pos, 1.1) * (s['goals'] - s['pen_goals']) + PEN_GOAL * s['pen_goals']
    r += sum(w * s[k] for k, w in WEIGHTS.items()) + BAD_PASS * (s['passes'] - s['done'])
    if is_gk:
        r += 0.12 * s['saves'] + 0.6 * (s['xgot_faced'] - (s['conceded'] - s['own_conceded'])) - 0.1 * s['conceded'] + 0.35 * clean
    elif is_def:
        r += -0.1 * s['conceded'] + 0.3 * clean
    r -= NORM.get(pos, NORM['MID']) * frac
    return r + (0.1 if mine > theirs else -0.1 if mine < theirs else 0.0)


def match_end(data):
    return max([p.get('end_t') or 0.0 for p in data['periods']] + [e['t'] for e in data['events'][-1:]])


def ratings(data, t=None, end=None, penalty=True):
    """{player id: rating} at match second t (full time if None). end: the match's length in seconds when it isn't over yet (the engine's
    Boosted Captain check); penalty=False leaves out the out-of-position penalty."""
    S, score = tallies(data, t)
    end = end or match_end(data)
    at = end if t is None else min(t, end)
    left, came = _times(data)
    full = 4 / 3 if len(data['periods']) > 2 else 1.0   # 120 minutes after extra time (S-52)
    home = data['teams']['home']
    out = {}
    for p in data['players']:
        side = 0 if p['team'] == home['code'] else 1
        formation = (home if side == 0 else data['teams']['away'])['formation']
        want = slot_want(formation, p['slot'])
        is_gk = p['slot'] == 'GK'
        is_def = want == 'DEF'
        s = S[p['id']]
        on = min(at, left.get(p['id'], math.inf)) - came.get(p['id'], 0.0)   # his own minutes: sent off or a substitute
        frac = min(1.0, max(0.0, on) / (end + 1e-9)) * full
        clean = frac if s['conceded'] == 0 and (is_gk or is_def) else 0.0
        r = raw(s, want or p['position'], is_gk, is_def, frac, score[side], score[1 - side], clean)
        pen = 0.0 if not penalty else OUT_OF_POSITION.get(want, {}).get(p['position'], 0.0) if want and want != p['position'] else 0.0
        out[p['id']] = round(min(HIGH, max(LOW, shape(r) - pen)), 1)
    return out
