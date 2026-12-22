"""Formations, team shape and set-piece positioning.

All positions here are in a team's *attacking coordinates*: own goal at x=0, attacking
toward x=105, y=0 is the team's left touchline. The engine converts to pitch coordinates.
"""

import math
import re

from .config import PITCH_LENGTH, PITCH_WIDTH, BOX_DEPTH, CENTRE_CIRCLE, TUNING
from .geometry import clamp, dist, unit

# slot: (line, y_base, x_adjust, wanted player position)
FORMATIONS = {
    '4-3-3': {
        'GK': ('GK', 34, 0, 'GK'),
        'LB': ('DEF', 7, 0, 'DEF'), 'LCB': ('DEF', 25, -1, 'DEF'), 'RCB': ('DEF', 43, -1, 'DEF'), 'RB': ('DEF', 61, 0, 'DEF'),
        'LCM': ('MID', 21, 3, 'MID'), 'CDM': ('MID', 34, -5, 'MID'), 'RCM': ('MID', 47, 3, 'MID'),
        'LW': ('FWD', 8, -3, 'FWD'), 'ST': ('FWD', 34, 1, 'FWD'), 'RW': ('FWD', 60, -3, 'FWD'),
    },
    '4-4-2': {
        'GK': ('GK', 34, 0, 'GK'),
        'LB': ('DEF', 7, 0, 'DEF'), 'LCB': ('DEF', 25, -1, 'DEF'), 'RCB': ('DEF', 43, -1, 'DEF'), 'RB': ('DEF', 61, 0, 'DEF'),
        'LM': ('MID', 8, 1, 'MID'), 'LCM': ('MID', 26, -1, 'MID'), 'RCM': ('MID', 42, -1, 'MID'), 'RM': ('MID', 60, 1, 'MID'),
        'LST': ('FWD', 28, 0, 'FWD'), 'RST': ('FWD', 40, 0, 'FWD'),
    },
    '4-2-3-1': {
        'GK': ('GK', 34, 0, 'GK'),
        'LB': ('DEF', 7, 0, 'DEF'), 'LCB': ('DEF', 25, -1, 'DEF'), 'RCB': ('DEF', 43, -1, 'DEF'), 'RB': ('DEF', 61, 0, 'DEF'),
        'LDM': ('MID', 27, -3, 'MID'), 'RDM': ('MID', 41, -3, 'MID'),
        'LW': ('AM', 9, 0, 'FWD'), 'CAM': ('AM', 34, 0, 'MID'), 'RW': ('AM', 59, 0, 'FWD'),
        'ST': ('FWD', 34, 2, 'FWD'),
    },
    '3-5-2': {
        'GK': ('GK', 34, 0, 'GK'),
        'LCB': ('DEF', 20, 0, 'DEF'), 'CB': ('DEF', 34, -2, 'DEF'), 'RCB': ('DEF', 48, 0, 'DEF'),
        'LWB': ('MID', 6, -2, 'DEF'), 'LCM': ('MID', 24, 1, 'MID'), 'CDM': ('MID', 34, -4, 'MID'), 'RCM': ('MID', 44, 1, 'MID'), 'RWB': ('MID', 62, -2, 'DEF'),
        'LST': ('FWD', 28, 0, 'FWD'), 'RST': ('FWD', 40, 0, 'FWD'),
    },
}

# S-30: custom formations. Any "D-M-F" or "D-M-A-F" that adds up to 10 outfield players is a formation: defenders first, forwards last, one or two
# midfield rows between (the second is the attacking midfield). S-49 (25 Nov 2026): no limits on a line, any count from 0 to 10 (one keeper is
# the only rule); a D-M-A-F name needs at least one in the attacking midfield, else it is the D-M-F one. Slots are built row by row, with the names the presets use (LB, LCB, CDM, LM, CAM, LW, ST...)
# so the slot scores, wide-slot runs and the site's line-of-slot checks all work. Keep js/pitch.js (customFormation) in step: tests/formations.test.mjs
# and js/sim/tests/test_engine.py check both against the same list.
_ACROSS = {
    'DEF': {1: [34], 2: [25, 43], 3: [20, 34, 48], 4: [7, 25, 43, 61], 5: [7, 20, 34, 48, 61]},
    'MID': {1: [34], 2: [27, 41], 3: [21, 34, 47], 4: [8, 26, 42, 60], 5: [7, 20, 34, 48, 61]},
    'AM': {1: [34], 2: [24, 44], 3: [9, 34, 59], 4: [9, 26, 42, 59], 5: [9, 22, 34, 46, 59]},
    'FWD': {1: [34], 2: [28, 40], 3: [8, 34, 60]},
}
_NAMES = {
    'DEF': {1: ['CB'], 2: ['LCB', 'RCB'], 3: ['LCB', 'CB', 'RCB'], 4: ['LB', 'LCB', 'RCB', 'RB'], 5: ['LB', 'LCB', 'CB', 'RCB', 'RB']},
    'MID': {1: ['CDM'], 2: ['LCM', 'RCM'], 3: ['LCM', 'CM', 'RCM'], 4: ['LM', 'LCM', 'RCM', 'RM'], 5: ['LM', 'LCM', 'CM', 'RCM', 'RM']},
    'MID2': {1: ['CDM'], 2: ['LDM', 'RDM'], 3: ['LCM', 'CDM', 'RCM'], 4: ['LM', 'LCM', 'RCM', 'RM'], 5: ['LM', 'LCM', 'CM', 'RCM', 'RM']},
    'AM': {1: ['CAM'], 2: ['LAM', 'RAM'], 3: ['LAM', 'CAM', 'RAM'], 4: ['LM', 'LAM', 'RAM', 'RM'], 5: ['LM', 'LAM', 'CAM', 'RAM', 'RM']},
    'AMW': {3: ['LW', 'CAM', 'RW']},
    'FWD': {1: ['ST'], 2: ['LST', 'RST'], 3: ['LW', 'ST', 'RW']},
}
_CUSTOM = re.compile(r'^\d{1,2}(-\d{1,2}){2,3}$')
# A line the tables above don't cover (6 or more, 4 or more forwards, or names an earlier line took): spread evenly across, named from the
# outside in with a side, so mirroring still pairs them (LCB2 LCB1 CB RCB1 RCB2).
_BASE = {'DEF': ('CB', 'CB'), 'MID': ('CM', 'CM'), 'MID2': ('CM', 'CM'), 'AM': ('AM', 'CAM'), 'AMW': ('AM', 'CAM'), 'FWD': ('ST', 'ST')}


def _spread(n):
    return [34] if n == 1 else [int(7 + 54 * i / (n - 1) + 0.5) for i in range(n)]


def _side_names(names, n):
    base, mid = _BASE[names]
    half = n // 2
    return [f'L{base}{half - i}' for i in range(half)] + ([mid] if n % 2 else []) + [f'R{base}{i + 1}' for i in range(half)]


def base_slot(slot):
    """A slot's name without the number a big line adds (LCB2 -> LCB), for the checks that go by name."""
    return slot.rstrip('0123456789')


def custom_formation(name):
    """The slots of a custom formation like '4-1-4-1' ({slot: (line, across, forward nudge, wanted position)}), or None when it isn't a valid one."""
    if not isinstance(name, str) or not _CUSTOM.match(name):
        return None
    rows = [int(x) for x in name.split('-')]
    if sum(rows) != 10 or (len(rows) == 4 and rows[2] == 0):
        return None
    mids = rows[1:-1]
    slots = {'GK': ('GK', 34, 0, 'GK')}
    plan = [('DEF', 'DEF', 'DEF', 'DEF')]
    if len(mids) == 1:
        plan.append(('MID', 'MID', 'MID', 'MID'))
    else:
        plan.append(('MID', 'MID2', 'MID', 'MID'))
        # With three forwards the wingers' names are taken, so the attacking midfield row keeps to the middle names.
        plan.append(('AM', 'AMW' if rows[-1] != 3 and mids[1] == 3 else 'AM', 'AM', 'MID'))
    plan.append(('FWD', 'FWD', 'FWD', 'FWD'))
    for (line, names, across, want), n in zip(plan, rows):
        got = _NAMES[names].get(n)
        if not got or any(g in slots for g in got):
            got = _side_names(names, n)
        for slot, y in zip(got, _ACROSS[across].get(n) or _spread(n)):
            slots[slot] = (line, y, 0, 'FWD' if slot in ('LW', 'RW') and line == 'AM' else want)
    return slots if len(slots) == 11 else None


class _Formations(dict):
    """The preset formations, plus any valid custom one (looked up by its name, e.g. '4-1-4-1')."""

    def __missing__(self, key):
        slots = custom_formation(key)
        if slots is None:
            raise KeyError(key)
        return slots

    def get(self, key, default=None):
        try:
            return self[key]
        except KeyError:
            return default

    def __contains__(self, key):
        return dict.__contains__(self, key) or custom_formation(key) is not None


FORMATIONS = _Formations(FORMATIONS)

WIDE_SLOTS = {'LB', 'RB', 'LWB', 'RWB'}


# S-49: a manager's own shape. The site stores where each outfield slot stands ({slot: [x, y]}: % across from the left touchline and % up from the
# own goal line, as js/pitch.js draws the formations). On the site's pitch a slot of line L stands at ROW[L] + 1.4 * x_adjust (%) and
# across / 68 * 100 (%), so a spot turns back into (line, across, x_adjust) the same way. The line stays the formation's own (the site keeps a shape
# only while its depths still make that formation). A shape that doesn't cover every outfield slot is ignored.
_ROW = {'DEF': 26.0, 'MID': 48.0, 'AM': 65.0, 'FWD': 80.0}


def shape_slots(formation, shape):
    """{slot: (line, across, x_adjust, want)} for the formation with the manager's spots, or None to use the formation's own."""
    slots = FORMATIONS.get(formation)
    if not slots or not isinstance(shape, dict):
        return None
    out = dict(slots)
    for slot, (line, _, _, want) in slots.items():
        if line == 'GK':
            continue
        at = shape.get(slot)
        try:
            x, y = float(at[0]), float(at[1])
        except (TypeError, ValueError, IndexError, KeyError):
            return None
        if not (math.isfinite(x) and math.isfinite(y)):
            return None
        x, y = clamp(x, 5.0, 95.0), clamp(y, 16.0, 90.0)
        out[slot] = (line, round(x * 0.68, 2), round((y - _ROW[line]) / 1.4, 2), want)
    return out


def slot_spec(team, slot):
    """(line, across, x_adjust, want) for a player's slot: the team's own shape if it has one, else its formation's."""
    own = getattr(team, 'spots', None)
    if own and slot in own:
        return own[slot]
    return FORMATIONS.get(team.formation, FORMATIONS['4-3-3'])[slot]


def slot_want(formation, slot):
    """The position a formation slot wants ('GK', 'DEF', 'MID' or 'FWD'), or None for an unknown slot."""
    s = FORMATIONS.get(formation, {}).get(slot)
    return s[3] if s else None


def _slot_score(p, slot):
    a = p.attrs
    slot = base_slot(slot)
    if slot == 'GK':
        return a['reflexes'] + a['handling']
    if slot in WIDE_SLOTS:
        return a['pace'] + a['crossing'] * 0.5 + a['tackling']
    if slot.endswith('CB') or slot == 'CB':
        return a['heading'] + a['strength'] + a['marking'] + a['tackling']
    if slot in ('CDM', 'LDM', 'RDM'):
        return a['tackling'] + a['marking'] + a['passing']
    if slot in ('ST', 'LST', 'RST'):
        return a['finishing'] * 1.5 + a['heading'] * 0.5 + a['strength'] * 0.3
    if slot in ('LW', 'RW', 'LM', 'RM'):
        return a['pace'] + a['dribbling'] + a['crossing']
    return a['passing'] + a['vision'] + a['stamina'] * 0.5


def assign_lineup(players, formation, chosen=None):
    """Assign each player a formation slot. Returns list of (player, slot).

    `chosen` ({slot: player id}, optional) is the manager's pick: those players go in those
    slots, and any slot left empty (unknown slot, missing or repeated player) is filled
    automatically from the rest of the squad."""
    slots = FORMATIONS.get(formation) or FORMATIONS['4-3-3']
    remaining = list(players)
    assigned = []
    by_id = {str(p.id): p for p in players}
    for slot, pid in (chosen or {}).items():
        p = by_id.get(str(pid))
        if slot in slots and p in remaining and all(s != slot for _, s in assigned):
            remaining.remove(p)
            assigned.append((p, slot))
    slots = {s: v for s, v in slots.items() if all(s != a for _, a in assigned)}
    # Fill slots in order of specificity: GK, then centre-backs, full-backs, CDM, strikers, rest.
    first = ('GK', 'CB', 'LCB', 'RCB', 'CDM', 'LDM', 'RDM', 'ST', 'LST', 'RST')
    order = sorted(slots, key=lambda s: first.index(base_slot(s)) if base_slot(s) in first else 20)
    for slot in order:
        want = slots[slot][3]
        pool = [p for p in remaining if p.position == want] or [p for p in remaining if p.position != 'GK'] or remaining
        if not pool:
            break
        best = max(pool, key=lambda p: (_slot_score(p, slot), p.id))
        remaining.remove(best)
        assigned.append((best, slot))
    return assigned


def offside_line(team, opponents):
    """x (in team's attacking coords) of the second-last opponent, or halfway if deeper."""
    xs = sorted((team.to_att(o.x, o.y)[0] for o in opponents if not o.sent_off), reverse=True)
    second_last = xs[1] if len(xs) > 1 else PITCH_LENGTH
    return max(second_last, PITCH_LENGTH / 2)


def wing_backs(team):
    """S-40 (30 Nov 2026): with three or fewer at the back, the widest midfielder (or attacking midfielder) on each side, who drops into the back
    line out of possession so the team defends with a back five, as every real back-three side does. Without it a 3-3-3-1 defended the whole width
    with three men 18 m apart and conceded crosses from wide all match (VVS 0-8 LAU in testing, VVS 2-8 DTP live). A set of slot names."""
    key = (team.formation, id(team.spots))
    cached = getattr(team, '_wb_cache', None)
    if cached is not None and cached[0] == key:
        return cached[1]
    slots = team.spots or FORMATIONS.get(team.formation) or FORMATIONS['4-3-3']
    out = set()
    if sum(1 for v in slots.values() if v[0] == 'DEF') <= 3:
        wide = [(v[1], s) for s, v in slots.items() if v[0] in ('MID', 'AM')]
        left = [w for w in wide if w[0] <= 16]
        right = [w for w in wide if w[0] >= 52]
        if left:
            out.add(min(left)[1])
        if right:
            out.add(max(right)[1])
    team._wb_cache = (key, out)
    return out


def shape_target(p, team, bx, by, in_possession, off_line):
    """Where this player wants to be in open play, given the ball at (bx, by) in attacking coords."""
    line, y_base, x_adj, _ = slot_spec(team, p.slot)
    lh = team.tactic('line_height')
    width = team.tactic('width')

    if line == 'GK':
        return gk_target(bx, by, in_possession)

    # S-40 (0.5.4): the line height setting moves the whole block by lh_span_in / lh_span_out metres from 0 to 1 (0.5.3: 10 and 8, so a high
    # line and a deep one were barely 2-3 m apart on average), and moves the highest point the back line goes to (lh_cap_span) with it.
    lhc = lh - 0.5
    if in_possession:
        d = clamp(bx - 26 + TUNING['lh_span_in'] * lhc, 12, 58 + TUNING['lh_cap_span'] * lhc)
        lines = {'DEF': d, 'MID': d + 17, 'AM': d + 26, 'FWD': d + 33}
        wf, shift = TUNING['width_in_lo'] + TUNING['width_in_span'] * width, 0.22
    else:
        # Defensive line: ~13 m from goal with the ball 25 m out, ~40 m with it at halfway.
        d = clamp(bx - 12 + TUNING['lh_span_out'] * lhc, 9, 48 + TUNING['lh_cap_span'] * lhc)
        d = min(d, max(bx - 5, 6))
        lines = {'DEF': d, 'MID': d + 11, 'AM': d + 18, 'FWD': d + 24}
        if TUNING['mid_goalside'] is not None:
            # 0.5.8 (B-56): the lines are fixed gaps above the back line, and a high line is held 5 m goal-side of the ball, so with the
            # ball in our half the midfield stood about 6 m on the wrong side of it (an all-out side had 7-8 of 10 outfield men level with
            # or past the ball when it lost it). The midfield now gets goal-side of the ball (mid_goalside m behind it, AM am_goalside),
            # but never closer than 4 m to its own back line. Pressing high, with the ball far upfield, nothing changes.
            lines['MID'] = min(lines['MID'], max(bx - TUNING['mid_goalside'], d + 4))
            lines['AM'] = min(lines['AM'], max(bx - TUNING['am_goalside'], lines['MID'] + 4))
        wf, shift = TUNING['width_out_lo'] + TUNING['width_out_span'] * width, 0.42

    x = lines[line] + x_adj
    y = 34 + (y_base - 34) * wf + (by - 34) * shift

    if in_possession:
        if p.slot in WIDE_SLOTS and bx > 40:
            x += 6 + 8 * width
        if line in ('FWD', 'AM') and TUNING['fwd_line_gap'] > 0:
            # Engine 0.5.6 (B-58): the front men play off their back line, not off the ball. With the ball on halfway a deep side's striker
            # stood about 2 m ahead of it, so the man on the ball was the furthest forward of his team, had nobody to find and played it back
            # (CFC v LFC: 1,280 passes at 95% and 6 shots a side). They go fwd_line_k of the way toward fwd_line_gap metres short of the
            # line (AM am_line_gap), never more than fwd_line_max_ahead metres ahead of the ball.
            gap = TUNING['fwd_line_gap'] if line == 'FWD' else TUNING['am_line_gap']
            x = max(x, x + (min(off_line - gap, bx + TUNING['fwd_line_max_ahead']) - x) * TUNING['fwd_line_k'])
        if line in ('FWD', 'AM'):
            x = min(x, off_line)
    elif p.slot in wing_backs(team):
        # S-40: a back three's wide man drops into a back five: fully with the ball in our 50 m, not at all from 75 m out (he presses there).
        k = TUNING['wb_drop'] * clamp((75.0 - bx) / 25.0, 0.0, 1.0)
        wx = lines['DEF'] + 1.0
        wy = 34 + (TUNING['wb_y'] if y_base > 34 else -TUNING['wb_y']) * wf + (by - 34) * shift
        x, y = x + (wx - x) * k, y + (wy - y) * k
    return clamp(x, 2.0, PITCH_LENGTH - 2.0), clamp(y, 1.5, PITCH_WIDTH - 1.5)


def back_line(p, team):
    """S-40: defends as part of the back line: a defender, or a back three's wing-back (wing_backs)."""
    return p.line == 'DEF' or p.slot in wing_backs(team)


def gk_target(bx, by, in_possession):
    if in_possession:
        return clamp(4 + bx * 0.12, 4, 16), 34 + (by - 34) * 0.12
    # On the line from the ball to the middle of the goal, at a depth that depends on how far the ball is: close to the line against shots from
    # range (a keeper 5 m out is chipped and has no room to dive, so real keepers sit about 1.5 to 3 m off it), stepping out to close the angle as
    # the ball comes into the box, and sweeping further out only when the ball is far away (the back line is high then).
    ux, uy, d = unit(bx, by - 34)
    if d < 7:
        off = clamp(0.30 * d, 0.8, 2.6)
    elif d < 25:
        off = 2.6 - (d - 7) * 0.025       # about 2.6 m at the edge of the six-yard box, 2.1 m from 25 m
    else:
        off = clamp(2.1 + (d - 25) * 0.09, 2.1, 6.0)
    return clamp(ux * off, 0.5, BOX_DEPTH - 1), clamp(34 + uy * off, 29, 39)


# ---------- Set pieces ----------

def _keep_distance(x, y, sx, sy, d=CENTRE_CIRCLE + 0.5):
    ux, uy, cur = unit(x - sx, y - sy)
    if cur >= d:
        return x, y
    if cur < 1e-6:
        ux, uy = -1.0, 0.0
    return sx + ux * d, sy + uy * d


def setpiece_targets(kind, attacking, defending, spot, taker, off_line_att, offside=False):
    """Targets {player: (x, y)} in pitch coords for every player, for a restart of `kind`
    taken by `attacking` at pitch spot (x, y)."""
    targets = {}
    sx_a, sy_a = attacking.to_att(*spot)

    def put(team, p, ax, ay):
        targets[p] = team.from_att(clamp(ax, 0.5, PITCH_LENGTH - 0.5), clamp(ay, 0.5, PITCH_WIDTH - 0.5))

    if kind == 'kickoff':
        # B-62: both sides line up in their formation, spread over their own half. (The open-play shape with the ball on the centre spot sits
        # at 40 to 64 m, so everyone was cut back to the halfway line and stood there in a wall, the striker in among his centre-backs.)
        for team, poss in ((attacking, True), (defending, False)):
            pts = {p: (gk_target(52.5, 34, False) if p.is_gk else shape_target(p, team, 52.5, 34, False, 52.5)) for p in team.active()}
            depths = [x for p, (x, _) in pts.items() if not p.is_gk] or [0.0]
            lo, span = min(depths), max(max(depths) - min(depths), 1.0)
            back = 28.0 + 8.0 * (team.tactic('line_height') - 0.5)
            for p, (ax, ay) in pts.items():
                if not p.is_gk:
                    front, dy = 50.5, abs(ay - 34)
                    if not poss and dy < CENTRE_CIRCLE + 0.5:
                        front = min(front, 52.5 - math.sqrt((CENTRE_CIRCLE + 0.5) ** 2 - dy * dy))   # outside the centre circle until it's taken
                    ax = back + (ax - lo) / span * (front - back)
                put(team, p, ax, ay)
        support = min((p for p in attacking.active() if p is not taker and p.line in ('FWD', 'AM', 'MID')),
                      key=lambda p: dist(*attacking.to_att(p.x, p.y), 50, 34), default=None)
        if support:
            put(attacking, support, 50.5, 38)
        put(attacking, taker, 52.5, 34)
        return targets

    if kind == 'penalty':
        # Outside the box (it starts at x = 88.5) and outside the arc, 9.15 m round the spot (x = 94), so at least 10.5 m from it.
        spots = [(83.5, 22 + i * 3.2) for i in range(9)]
        i = 0
        for team in (attacking, defending):
            for p in team.active():
                if p is taker:
                    put(team, p, sx_a - 1.5, sy_a)
                elif team is defending and p.is_gk:
                    targets[p] = attacking.from_att(PITCH_LENGTH, 34)   # on his line (B-34)
                elif p.is_gk:
                    put(attacking, p, 14, 34)   # the taker's own keeper stays back by his goal, not in the line outside the box
                else:
                    ax, ay = spots[i % len(spots)]
                    i += 1
                    put(attacking, p, ax - (i // len(spots)) * 3, ay)
        return targets

    if kind == 'corner':
        att_players = sorted((p for p in attacking.active() if p is not taker and not p.is_gk),
                             key=lambda p: -(p.attrs['heading'] + p.attrs['strength'] * 0.5))
        near = 30.0 if sy_a < 34 else 38.0
        far = 68 - near
        zones = [(99.5, near), (99.0, far), (94.5, 34), (100.5, 34.5), (88, 28), (88, 40), (92, near - 3)]
        for p, (zx, zy) in zip(att_players, zones):
            put(attacking, p, zx, zy)
        for p in att_players[len(zones):]:
            put(attacking, p, 60, 20 if p.y < 34 else 48)
        for p in attacking.active():
            if p.is_gk:
                put(attacking, p, 14, 34)
        put(attacking, taker, sx_a, sy_a)

        defs = sorted((p for p in defending.active() if not p.is_gk), key=lambda p: -(p.attrs['heading'] + p.attrs['marking']))
        zonal = [(100.5, 31), (100.5, 34), (100.5, 37)]
        markers = [p for p in att_players[:6]]
        for i, p in enumerate(defs):
            if i < 3:
                put(attacking, p, *zonal[i])
            elif i - 3 < len(markers):
                m = markers[i - 3]
                mx, my = targets[m]
                ax, ay = attacking.to_att(mx, my)
                put(attacking, p, ax + 1.2, ay + (0.6 if ay < 34 else -0.6))
            elif i == len(defs) - 1:
                put(attacking, p, 72, 34)
            else:
                put(attacking, p, 103.5, near + (-1.5 if near < 34 else 1.5))
        for p in defending.active():
            if p.is_gk:
                put(attacking, p, 104.3, 34 + (1.0 if near > 34 else -1.0))
        for p, (x, y) in list(targets.items()):
            if p.team == defending.code:
                ax, ay = attacking.to_att(x, y)
                ax, ay = _keep_distance(ax, ay, sx_a, sy_a)
                put(attacking, p, ax, ay)
        return targets

    if kind == 'goal_kick':
        for p in attacking.active():
            ax, ay = shape_target(p, attacking, 20, 34, True, off_line_att)
            if p.slot in ('LCB', 'CB'):
                ax, ay = 14, 18
            elif p.slot == 'RCB':
                ax, ay = 14, 50
            put(attacking, p, ax, ay)
        put(attacking, taker, sx_a, sy_a)
        for p in defending.active():
            bx_d, by_d = defending.to_att(*spot)
            ax, ay = shape_target(p, defending, bx_d, by_d, False, 52.5)
            # Opponents must stay outside the penalty area until the kick is taken.
            att_x, att_y = attacking.to_att(*defending.from_att(ax, ay))
            if att_x < BOX_DEPTH + 1.0 and 12 < att_y < 56:
                att_x = BOX_DEPTH + 1.5
            put(attacking, p, att_x, att_y)
        return targets

    # Free kicks and throw-ins: normal shape around the ball, opponents at 9.15 m for free kicks.
    direct = kind == 'free_kick' and dist(sx_a, sy_a, 105, 34) < 32
    shaped = {}
    for p in attacking.active():
        ax, ay = shape_target(p, attacking, sx_a, sy_a, True, off_line_att)
        if direct and p.line in ('DEF', 'MID', 'FWD', 'AM') and p.slot not in WIDE_SLOTS and not p.is_gk:
            ax = max(ax, min(off_line_att - 1, 92))
        shaped[p] = (ax, ay)
    if offside and kind == 'free_kick' and not direct:
        # An offside free kick (B-43, Sreehari 25 Nov 2026): only the taker, the keeper and the two most central defenders stay behind the
        # ball; everyone else moves up together (keeping their shape) into the attacking half, ready for the ball forward, and stays onside.
        outfield = [p for p in shaped if p is not taker and not p.is_gk]
        defs = sorted((p for p in outfield if p.line == 'DEF'), key=lambda p: abs(shaped[p][1] - 34))
        stay = set(defs[:2]) if len(defs) >= 2 else set(sorted(outfield, key=lambda p: shaped[p][0])[:2])
        up = [p for p in outfield if p not in stay]
        if up:
            want = max(sx_a + 8.0, 56.0)
            shift = max(0.0, want - min(shaped[p][0] for p in up))
            for p in up:
                ax, ay = shaped[p]
                shaped[p] = (min(ax + shift, max(off_line_att - 1.0, ax)), ay)
        for p in stay:
            ax, ay = shaped[p]
            shaped[p] = (min(ax, max(sx_a - 4.0, 8.0)), ay)
    for p, (ax, ay) in shaped.items():
        put(attacking, p, ax, ay)
    for p in defending.active():
        bx_d, by_d = defending.to_att(*spot)
        ax, ay = shape_target(p, defending, bx_d, by_d, False, 52.5)
        att_x, att_y = attacking.to_att(*defending.from_att(ax, ay))
        if kind == 'free_kick':
            att_x, att_y = _keep_distance(att_x, att_y, sx_a, sy_a)
        put(attacking, p, att_x, att_y)
    if direct:
        # Build a wall on the line between ball and goal centre, 9.15 m from the ball.
        ux, uy, _ = unit(105 - sx_a, 34 - sy_a)
        n_wall = 4 if dist(sx_a, sy_a, 105, 34) < 24 else 3 if dist(sx_a, sy_a, 105, 34) < 28 else 2
        wall = sorted((p for p in defending.active() if not p.is_gk),
                      key=lambda p: dist(*attacking.to_att(p.x, p.y), sx_a, sy_a))[:n_wall]
        for i, p in enumerate(wall):
            off = (i - (n_wall - 1) / 2) * 0.7
            put(attacking, p, sx_a + ux * 9.4 - uy * off, sy_a + uy * 9.4 + ux * off)
    put(attacking, taker, sx_a, sy_a)
    return targets
