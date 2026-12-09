"""On-ball decision making.

The player on the ball scores every option: a pass to each teammate (on the ground or in
the air), dribbling in several directions, shooting, crossing, clearing, or holding. Each
score is  P(success) x value(if it works)  -  P(failure) x danger(if it fails), where value
and danger come from a threat model of the pitch. Pass success accounts for whether any
defender can reach the ball's path before the ball does.

Options are then picked with a softmax: good decision-makers usually pick the best option,
poor ones (or anyone under heavy pressure with low composure) make more mistakes.
"""

import math

from . import physics
from .config import PITCH_LENGTH, PITCH_WIDTH, GOAL_Y1, GOAL_Y2, BOX_DEPTH, TUNING
from .geometry import clamp, dist, unit, sigmoid, rotate, seg_point_dist


# 0.5.7 (S-54): measured arrival rate of open-play passes by the read's rating (0.5.5, Round 6 sheets, 3 Dec 2026): (rating, arrived).
PASS_CAL = ((0.0, 0.58), (0.15, 0.65), (0.25, 0.67), (0.35, 0.78), (0.45, 0.89), (0.6, 0.95), (0.8, 0.99), (1.0, 1.0))


def _interp(table, x):
    for (x0, y0), (x1, y1) in zip(table, table[1:]):
        if x <= x1:
            return y0 + (y1 - y0) * (x - x0) / (x1 - x0)
    return table[-1][1]


# ---------- Pitch value models (attacking coordinates) ----------

def threat(ax, ay):
    """Rough chance that possession at this spot leads to a goal soon (0.01 .. ~0.3)."""
    d = math.hypot(PITCH_LENGTH - ax, ay - 34)
    progress = clamp(ax / PITCH_LENGTH, 0.0, 1.0)
    return 0.008 + 0.075 * progress ** 2.6 + TUNING['threat_close'] * math.exp(-d / 8.5) * _angle_factor(ax, ay)


def _angle_factor(ax, ay):
    return clamp(goal_angle(ax, ay) / 1.2, 0.15, 1.0)


def goal_angle(ax, ay):
    """Angle (radians) of the goal mouth as seen from (ax, ay)."""
    dx = PITCH_LENGTH - ax
    y1, y2 = GOAL_Y1 - ay, GOAL_Y2 - ay
    if dx <= 0.05:
        return math.pi if y1 < 0 < y2 else 0.0
    a = math.atan2(y2, dx) - math.atan2(y1, dx)
    return abs(a)


def expected_goals(ax, ay, header=False, pressure=0.0, blockers=0, penalty=False, rate=False):
    """Chance a shot from here scores. `rate`: the figure recorded on the shot (with the B-45 clean-chance term); decisions use the plain model."""
    if penalty:
        return 0.76
    d = math.hypot(PITCH_LENGTH - ax, ay - 34)
    logit = -0.35 - 0.11 * d + 1.4 * goal_angle(ax, ay) - 0.55 * pressure - 0.45 * blockers
    if rate and blockers == 0 and not header:
        # B-45: clean through on goal (nobody between him and the posts, close in and not crowded) is a big chance in any real model
        # (0.35-0.5 one on one from 8-14 m), well above a shot from the same spot through a crowd.
        logit += TUNING['xg_clear_bonus'] * clamp((20.0 - d) / 8.0, 0.0, 1.0) * (1.0 - clamp(pressure, 0.0, 1.0))
    if header:
        logit -= 0.9
    if rate:
        # S-40 (30 Nov 2026): the recorded figure is calibrated to how often the engine's shots actually score (fitted on 88 matches,
        # Plans/vLeague/tools/engine/xg_calib.py: 335 xG for 238 goals before). Decisions keep the plain model.
        logit = TUNING['xg_rate_a'] + TUNING['xg_rate_b'] * logit
    return sigmoid(logit)


# ---------- Helpers ----------

def _reach_time(ox, oy, vmax, px, py, react=0.3, vx=0.0, vy=0.0):
    """Seconds for a player to reach a point: reaction + acceleration + running time.
    A player already moving that way skips most of the reaction and acceleration."""
    d = math.hypot(px - ox, py - oy)
    if d < 1e-6:
        return 0.0
    v_toward = ((px - ox) * vx + (py - oy) * vy) / d
    momentum = clamp(v_toward / vmax, 0.0, 1.0)
    return (react + 0.25) * (1.0 - 0.8 * momentum) + d / vmax


def pressure_on(ax, ay, opps):
    return sum(max(0.0, 1.0 - math.hypot(ox - ax, oy - ay) / 4.5) for ox, oy, _, _ in opps)


def _nearest(ax, ay, opps):
    return min((math.hypot(ox - ax, oy - ay) for ox, oy, _, _ in opps), default=50.0)


def blockers_in_cone(ax, ay, opps):
    n = 0
    for ox, oy, _, p in opps:
        if p.is_gk or ox <= ax:
            continue
        # Inside the triangle ball -> posts?
        t = (ox - ax) / max(PITCH_LENGTH - ax, 0.1)
        if t > 1:
            continue
        lo = ay + (GOAL_Y1 - ay) * t - 0.4
        hi = ay + (GOAL_Y2 - ay) * t + 0.4
        if lo <= oy <= hi:
            n += 1
    return n


class Ctx:
    """Everything a decision needs, precomputed once in the carrier's attacking coords."""

    def __init__(self, m, p):
        self.m = m
        self.p = p
        self.team = m.team_of(p)
        self.opp_team = m.other(self.team)
        T = self.team
        self.ax, self.ay = T.to_att(p.x, p.y)
        self.opps = [(*T.to_att(o.x, o.y), o.vmax(), o) for o in self.opp_team.active()]
        self.mates = [q for q in T.active() if q is not p]
        self.pressure = pressure_on(self.ax, self.ay, self.opps)
        self.restart = m.restart_kind
        self.in_hands = m.ball.in_hands
        self.off_line = m.offside_x(T)
        # Engine 0.5.6 (B-58): how long this move has had the ball in the final third (Match._ft_poss / _ft_t0, kept here as decisions are made).
        self.ft_secs = 0.0
        if self.ax > TUNING['ft_x'] and not self.restart:
            if getattr(m, '_ft_poss', None) != m.poss_id:
                m._ft_poss, m._ft_t0 = m.poss_id, m.t
            self.ft_secs = m.t - m._ft_t0

    def to_pitch(self, ax, ay):
        return self.team.from_att(ax, ay)


# ---------- Option evaluation ----------

def _pass_option(c, r, loft_angle=0.0, subtype=None, z0=0.0, max_speed=None):
    p = c.p
    T = c.team
    rx, ry = T.to_att(r.x, r.y)
    rvx, rvy = (r.vx, r.vy) if T.direction == 1 else (-r.vx, -r.vy)

    d0 = math.hypot(rx - c.ax, ry - c.ay)
    if d0 < 3.0:
        return None
    est_t = 0.25 + d0 / (13.0 if not loft_angle else 16.0)
    lead = 0.75
    tx, ty = rx + rvx * est_t * lead, ry + rvy * est_t * lead
    subtype = subtype or ('long' if loft_angle else 'short')
    if r.run_until > c.m.t and subtype in ('short', 'long'):
        # Through ball: play it into the runner's path, along the ground or over the top.
        ux, uy, sp = unit(rvx, rvy)
        if sp > 3:
            tx, ty = rx + ux * sp * est_t * 1.0, ry + uy * sp * est_t * 1.0
            subtype = 'through'
    tx, ty = clamp(tx, 1.0, PITCH_LENGTH - 1.0), clamp(ty, 1.0, PITCH_WIDTH - 1.0)
    d = math.hypot(tx - c.ax, ty - c.ay)
    if d < 3.0:
        return None

    passing = p.a('passing') if not p.is_gk else max(p.a('kicking'), p.a('passing'))
    power = max_speed or (19.0 + 13.0 * passing)
    windup = 0.2 if d < 25 else 0.3

    sgn = 1 if T.direction == 1 else -1
    # 0.5.6 (B-58): a cut-back. From in or by the box, wide, a ball back across into the central shooting zone: defenders are facing
    # their own goal and the passer read it as far riskier than it is (cut out 80% of the time), so a winger by the byline kept the ball.
    cutback = (TUNING['cutback_read'] < 1.0 and c.ax > TUNING['cutback_from_x'] and abs(c.ay - 34) > 9.0 and tx > 83.0
               and abs(ty - 34) < 11.0 and tx <= c.ax + 2.0)
    if not loft_angle:
        arrival = clamp(4.0 + 0.12 * d, 4.5, 10.0) + (3.0 if subtype == 'through' else 0.0)
        v0 = physics.ground_speed_for(d, arrival, max_speed=power)
        if v0 is None:
            return None
        # When could each opponent get to points along the path, compared with the ball
        # and with the receiver? Only the stretch before the receiver can meet the ball counts.
        p_clear = 1.0
        worst = None
        samples = [s for s in _frange(2.0, d, 2.5)] + [d]
        times = [windup + physics.ground_time_to(v0, s) for s in samples]
        ux, uy, _ = unit(tx - c.ax, ty - c.ay)
        pts = [(c.ax + ux * s, c.ay + uy * s) for s in samples]
        t_recv = [_reach_time(rx, ry, r.vmax(), px, py, react=0.15, vx=rvx, vy=rvy) - 0.9 / r.vmax() for px, py in pts]
        meet = next((i for i, (tr, tb) in enumerate(zip(t_recv, times)) if tr <= tb + 0.1), len(samples) - 1)
        for ox, oy, ovmax, o in c.opps:
            # A defender right next to the passer, in the way of the pass, can block it.
            odx, ody, od = unit(ox - c.ax, oy - c.ay)
            if od < 1.8 and odx * ux + ody * uy > 0.85:
                p_clear *= 0.65
            # Skip opponents far from the lane.
            lane_d, _ = seg_point_dist(c.ax, c.ay, tx, ty, ox, oy)
            if lane_d > 14:
                continue
            ovx, ovy = o.vx * sgn, o.vy * sgn
            best_margin = 99.0
            for i in range(meet + 1):
                px, py = pts[i]
                reach = 0.9 if not o.is_gk else 1.4
                to = _reach_time(ox, oy, ovmax, px, py, vx=ovx, vy=ovy) - reach / ovmax
                # Along the way he has to be there before the ball: once it has rolled past a point, getting there later cuts
                # nothing out. Where the receiver meets it he has to beat the receiver as well (it was 0.4 s after the ball at
                # every point, which made most passes look hopeless to the passer, 0.4.0).
                best_margin = min(best_margin, to - (max(times[i], t_recv[i]) if i == meet else times[i]))
            pi = TUNING['pass_read_cap'] * sigmoid((-best_margin - TUNING['pass_read_bias']) / TUNING['pass_read_scale'])
            if cutback:
                pi *= TUNING['cutback_read']   # 0.5.6 (B-58): see `cutback` above
            if pi > 0.01:
                p_clear *= (1.0 - pi)
                if worst is None or pi > worst[0]:
                    worst = (pi, ox, oy)
        if TUNING['pass_clear_gamma'] != 1.0:
            # 0.5.7 (S-54): the opponents near the lane are not independent chances to cut the ball out (only one gets there, and all
            # react to the same ball), so the product of their chances made a pass into a crowd look hopeless: rated under 10%, 62% arrived.
            p_clear = p_clear ** TUNING['pass_clear_gamma']
        flight = times[-1]
        lat_err = d * math.radians(TUNING['pass_error_base'] + TUNING['pass_error_skill'] * (1 - passing)
                                   + TUNING['pass_error_pressure'] * min(c.pressure, 1.0))
    else:
        v0 = physics.loft_speed_for(d, loft_angle, z0=z0, max_speed=power)
        if v0 is None:
            return None
        path = physics.loft_path(v0, loft_angle, z0)
        flight = windup + path[-1][0]
        # Contest at the landing spot: can an opponent get there first (or as well)?
        t_r = _reach_time(rx, ry, r.vmax(), tx, ty, react=0.15, vx=rvx, vy=rvy)
        t_o = min((_reach_time(ox, oy, ov, tx, ty, vx=o.vx * sgn, vy=o.vy * sgn) for ox, oy, ov, o in c.opps), default=99)
        p_clear = sigmoid((min(t_o, flight + 0.6) - max(t_r, flight - 0.3) + TUNING['loft_read_bias']) / 0.35) * TUNING['loft_read_cap']
        if cutback:
            p_clear = 1.0 - (1.0 - p_clear) * TUNING['cutback_read']
        worst = (1 - p_clear, tx, ty)
        lat_err = d * (TUNING['loft_error'] * (1.4 - passing))

    # How far the receiver can adjust to a misplaced ball; a runner onto a ball in space adjusts more.
    reach = 1.1 + (0.7 if subtype == 'through' else 0.35) * min(flight, 3.0)
    p_exec = 1.0 - math.exp(-(reach * reach) / (2 * max(lat_err, 0.05) ** 2))
    press_target = pressure_on(tx, ty, c.opps)
    p_recv = clamp(0.985 - 0.22 * (1 - r.a('first_touch')) - 0.12 * min(press_target, 1.2) - (0.1 if loft_angle else 0.0), 0.3, 0.99)
    ps = p_exec * p_clear * p_recv
    if TUNING['pass_cal'] > 0:
        # 0.5.7 (S-54): the read above is too gloomy for most passes (rated under 10%, about 60% arrived; 40-50%, 90%), so a passer could
        # not tell a safe ball from a hopeless one. Blend toward the measured arrival rate for that rating (PASS_CAL, 3 Dec 2026, 0.5.5).
        ps += TUNING['pass_cal'] * (_interp(PASS_CAL, ps) - ps)

    # Will the receiver be offside when the ball is actually struck? Most passers see it and
    # hold the pass (or release it earlier); poor vision misses it.
    rx_kick = rx + max(rvx, 0.0) * (windup + 0.15)
    if subtype not in ('throw', 'goal_kick', 'corner') and rx_kick > c.off_line + 0.1 and rx_kick > c.ax and rx_kick > PITCH_LENGTH / 2:
        ps *= 0.03 + TUNING['offside_blind'] * (1 - p.a('vision'))

    # A tightly marked receiver (usually the striker between two centre-backs) is worth less
    # than the pitch position alone suggests: he'll have little time to do anything with it.
    value = threat(tx, ty) * (1.0 - 0.45 * min(press_target, 1.2)) + 0.012 * min(_nearest(tx, ty, c.opps), 8) / 8
    if tx > 80 and not loft_angle:
        # A pass into a shooting position (cut-back, lay-off, square ball) is worth the chance
        # the receiver scores with it, which spreads shots across the team.
        xg_there = expected_goals(tx, ty, pressure=min(press_target, 1.5), blockers=blockers_in_cone(tx, ty, c.opps))
        close = TUNING['shot_close_appetite'] if math.hypot(PITCH_LENGTH - tx, ty - 34) <= TUNING['shot_close_range'] else 1.0   # S-40
        value = max(value, 0.8 * xg_there * TUNING['shot_appetite'] * 1.15 * close)
    # S-40: direct sides value balls forward, short sides keep it and play square or back.
    fwd = clamp((tx - c.ax) / 30.0, -1.0, 1.0)
    lean = 2 * (c.team.tactic('directness') - 0.5) * fwd
    if lean < 0 and fwd > 0 and c.ax > TUNING['free_fwd_x']:
        # Engine 0.5.5 shots: a short side still looks forward in the final third when nobody is on the ball: with time on the ball a
        # forward pass into the box is not a risk to be weighed down (0.5.4 played it square and back until two patient sides had 3 shots).
        lean *= 1.0 - TUNING['free_fwd'] * (1.0 - clamp(c.pressure, 0.0, 1.0))
    value *= 1.0 + TUNING['direct_gain'] * lean
    loss_x, loss_y = (worst[1], worst[2]) if worst else (tx, ty)
    danger = threat(PITCH_LENGTH - loss_x, PITCH_WIDTH - loss_y)
    utility = ps * value - (1 - ps) * danger * TUNING['risk_aversion'] + TUNING['direct_util'] * lean
    if r.is_gk:
        utility -= 0.004

    return {
        'kind': 'pass', 'subtype': subtype, 'receiver': r, 'target': c.to_pitch(tx, ty),
        'speed': v0, 'loft': loft_angle, 'z0': z0, 'p': ps, 'utility': utility, 'windup': windup,
        'parts': (round(p_exec, 2), round(p_clear, 2), round(p_recv, 2)),
    }


def _frange(a, b, step):
    x = a
    while x < b:
        yield x
        x += step


def _shot_option(c, penalty=False, header=False, force=False, free_kick=False):
    ax, ay = c.ax, c.ay
    d = math.hypot(PITCH_LENGTH - ax, ay - 34)
    if d > (42 if force else 36) and not penalty:
        return None
    # B-21: at a free kick the wall is a physical block in the flight of the ball (it is blocked or saved often), not a reason to leave the shot out,
    # so the taker weighs it by distance and angle alone and the speculative-effort cut below does not apply.
    blockers = 0 if free_kick else blockers_in_cone(ax, ay, c.opps)
    xg = expected_goals(ax, ay, header=header, pressure=min(c.pressure, 1.5), blockers=blockers, penalty=penalty)
    long_shots = c.p.a('long_shots')
    if d > 20 and xg < TUNING['shot_min_xg_far'] and not penalty and not force and not free_kick:
        return None     # speculative efforts from distance are rare
    # S-40: no shots from out by the corner flag or along the byline: with almost no goal to aim at, a player crosses or cuts it back.
    if not penalty and not force and not header and d > TUNING['shot_tight_free'] and goal_angle(ax, ay) < TUNING['shot_min_angle']:
        return None
    # Players with a good long shot back themselves from distance when they have a sight of goal.
    appetite = TUNING['shot_appetite'] * (TUNING['long_shot_appetite'] + TUNING['long_shot_skill'] * long_shots if d > 18 else 1.0)
    # S-40: close in, a player has a go: within the box and with a fair angle the shot beats keeping the ball or another pass far more often.
    if d <= TUNING['shot_close_range'] and not penalty:
        appetite *= TUNING['shot_close_appetite']
    utility = xg * appetite * 1.15 - (1 - xg) * 0.004
    mood = getattr(c.team, 'mood', 0.0)
    if mood > 0:
        utility *= 1 + TUNING['chase_shot'] * mood   # chasing the game late on: have a go (0.4.0)
    elif mood < 0 and not penalty:
        utility *= max(0.0, 1 + TUNING['protect_shot'] * mood)   # S-40 (0.5.3): protecting a lead, only a good chance is worth giving the ball away
    if utility > 0 and not penalty and not free_kick and not force:
        utility *= _shot_selection(c, xg)
    if utility > 0 and not penalty and not free_kick and TUNING['ft_boost'] > 0:
        # Engine 0.5.6 (B-58): a move that has been in the final third a while is looking to finish: a patient side circulated the ball there
        # for about a minute and 11 passes a visit and shot from 1 in 7 (dead 0-0s between two cautious sides). Up to (1 + ft_boost) x.
        utility *= 1.0 + TUNING['ft_boost'] * clamp((getattr(c, 'ft_secs', 0.0) - TUNING['ft_from']) / TUNING['ft_span'], 0.0, 1.0)
    return {'kind': 'shoot', 'xg': xg, 'utility': utility, 'windup': 0.3 if not penalty else 1.0,
            'target': c.to_pitch(PITCH_LENGTH, 34), 'receiver': None, 'p': xg, 'subtype': 'penalty' if penalty else 'open'}


def _shot_selection(c, xg):
    """Engine 0.5.5 shots (realism): how a side's recent shooting shapes its shot selection. After a spell of efforts (more than sel_free
    in the last sel_window seconds) the players wait for a clearer opening rather than another snatched shot into a set defence: a shot's
    utility is divided by (1 + sel_damp x the excess), fully for a poor chance and not at all for one of sel_big xG or more. A side that has
    gone a long time without a shot (from dry_from seconds, fully dry_span later) and is not protecting a lead backs itself more: up to (1 + dry_boost) x."""
    ts = getattr(c.m, '_shot_t', {}).get(c.team.side, ())
    now = c.m.t
    f = 1.0
    if TUNING['sel_damp'] > 0:
        recent = 0
        for t in reversed(ts):
            if now - t > TUNING['sel_window']:
                break
            recent += 1
        excess = recent - TUNING['sel_free']
        if excess > 0:
            f /= (1.0 + TUNING['sel_damp'] * excess) ** (1.0 - clamp(xg / TUNING['sel_big'], 0.0, 1.0))
    if TUNING['dry_boost'] > 0 and getattr(c.team, 'mood', 0.0) >= 0:   # not a side sitting on a lead
        dry = now - (ts[-1] if ts else 0.0)
        f *= 1.0 + TUNING['dry_boost'] * clamp((dry - TUNING['dry_from']) / TUNING['dry_span'], 0.0, 1.0)
    return f


def _urgency(c):
    """The longer a player has had the ball, the less attractive it is to keep it (a carrier who has had it for 8 s is ready to give it up)."""
    return TUNING['carry_urgency'] * max(0.0, getattr(c.p, 'held_for', 0.0) - TUNING['carry_free_seconds'])


def _clear_run_value(c):
    """Engine 0.5.6 (survey): the last defender is beaten (no outfield opponent nearer their goal than the ball), so running at goal is worth
    the shot at the end of the run, times his chance of getting there before the quickest chaser. The pitch value alone rates a spot the same
    with ten men behind the ball as with none, so from beyond 22 m (where B-45 starts) he often turned and played it back. 0 = not on."""
    if TUNING['clear_run'] <= 0 or c.ax < TUNING['clear_run_x']:
        return 0.0
    if any(not o.is_gk and ox > c.ax - 0.5 for ox, _, _, o in c.opps):
        return 0.0
    c.clear_p = 0.0
    gx, gy = PITCH_LENGTH - 12.0, 34 + clamp((c.ay - 34) * 0.3, -8.0, 8.0)
    if c.ax >= gx:
        return 0.0
    mine = math.hypot(gx - c.ax, gy - c.ay) / (c.p.vmax() * 0.85)
    p_there = 1.0
    for ox, oy, ov, o in c.opps:
        if not o.is_gk:
            p_there = min(p_there, sigmoid((math.hypot(gx - ox, gy - oy) / ov - mine) / 0.5))
    xg = expected_goals(gx, gy)
    c.clear_p, c.clear_to = p_there, (gx, gy)
    return TUNING['clear_run'] * p_there * xg * TUNING['carry_in_value'] * TUNING['shot_appetite'] * 1.15


def _dribble_options(c):
    out = []
    gx, gy, _ = unit(PITCH_LENGTH - c.ax, 34 - c.ay)
    dribbling = c.p.a('dribbling')
    step = 5.0
    d_now = math.hypot(PITCH_LENGTH - c.ax, c.ay - 34)
    through = not c.restart and 10.0 < d_now < 22.0 and blockers_in_cone(c.ax, c.ay, c.opps) == 0
    run_value = _clear_run_value(c) if not c.restart else 0.0
    for ang in (0, 35, -35, 75, -75):
        ux, uy = rotate(gx, gy, math.radians(ang))
        ex, ey = c.ax + ux * step, c.ay + uy * step
        if not (1.5 < ex < PITCH_LENGTH - 1.5 and 1.5 < ey < PITCH_WIDTH - 1.5):
            continue
        t_drib = step / (c.p.vmax() * 0.75)
        space = min((math.hypot(ox - ex, oy - ey) - ov * t_drib * 0.7 for ox, oy, ov, _ in c.opps), default=20)
        p_keep = sigmoid((space + 1.2) / 1.1 + (dribbling - 0.5) * 2.2 - c.pressure * 0.7)
        value = threat(ex, ey)
        if through and ang in (0, 35, -35):
            # B-45: a player through on goal carries it on into a better shooting spot instead of snatching at it from the edge of the box:
            # the drive in is worth the shot he would have from there (until the keeper or a defender is on him).
            d_there = math.hypot(PITCH_LENGTH - ex, ey - 34)
            if 9.0 < d_there < 20.0:
                bl = blockers_in_cone(ex, ey, c.opps)
                if bl == 0:
                    press_there = pressure_on(ex, ey, c.opps)
                    xg_there = expected_goals(ex, ey, pressure=min(press_there, 1.5), blockers=0)
                    value = max(value, TUNING['carry_in_value'] * xg_there * TUNING['shot_appetite'] * 1.15)
        if ang in (0, 35, -35):
            value = max(value, run_value)
        danger = threat(PITCH_LENGTH - c.ax, PITCH_WIDTH - c.ay)
        utility = p_keep * value - (1 - p_keep) * danger * TUNING['risk_aversion']
        utility -= 0.0015 * c.team.tactic('tempo') + _urgency(c) + TUNING['carry_penalty']
        out.append({'kind': 'dribble', 'target': c.to_pitch(ex, ey), 'utility': utility, 'p': p_keep,
                    'receiver': None, 'windup': 0.0})
    if run_value > 0 and c.clear_p >= TUNING['clear_run_p']:
        # the long run takes the place of the short dribbles goalward (two ways of doing the same thing)
        out = [o for o in out if c.team.to_att(*o['target'])[0] <= c.ax + 2.5]
        # He goes for goal in one long run, not 5 m at a time (each short step made him brake for its end point), and the time he has held
        # the ball does not count against it. 'clear' lets him carry it faster (engine._move_players).
        ux, uy, d = unit(c.clear_to[0] - c.ax, c.clear_to[1] - c.ay)
        reach = min(max(d, 6.0), 14.0)
        danger = threat(PITCH_LENGTH - c.ax, PITCH_WIDTH - c.ay)
        out.append({'kind': 'dribble', 'clear': True, 'target': c.to_pitch(c.ax + ux * reach, c.ay + uy * reach),
                    'utility': run_value - (1 - c.clear_p) * danger * TUNING['risk_aversion'], 'p': c.clear_p, 'receiver': None, 'windup': 0.0})
    return out


def _cross_options(c):
    if c.ax < 66 or 18 < c.ay < 50:
        return []
    near = 30.5 if c.ay < 34 else 37.5
    far = PITCH_WIDTH - near
    out = []
    crossing = c.p.a('crossing')
    for zx, zy in c.m.box_zones(c.ay):
        d = math.hypot(zx - c.ax, zy - c.ay)
        flight = 0.3 + d / 17.0
        # S-40: only teammates actually in the zone or running to it count (box runs, Match._box_role).
        # S-40: a teammate already offside counts for only cross_offside_weight of a target (the crosser can see the line).
        att = sum((1.0 if c.team.to_att(q.x, q.y)[0] <= c.off_line + 0.1 else TUNING['cross_offside_weight'])
                  for q in c.mates if _reach_time(*c.team.to_att(q.x, q.y), q.vmax(), zx, zy, 0.2) < flight + 0.4
                  and min(dist(*c.team.to_att(q.x, q.y), zx, zy), dist(*c.team.to_att(q.tx, q.ty), zx, zy)) < TUNING['cross_zone_near'])
        dfn = sum(1 for ox, oy, ov, o in c.opps if _reach_time(ox, oy, ov, zx, zy, 0.2) < flight + 0.2)
        gk_claim = 1.2 if zx > 99 - 1 and abs(zy - 34) < 5 else 0.0
        if att == 0:
            continue
        p_win = att / (att + dfn * 0.9 + gk_claim + 0.3)
        p_exec = 0.45 + 0.45 * crossing
        xg_h = expected_goals(zx, zy, header=True)
        # A cross that isn't won still often leads to a second ball, a corner or a throw.
        value = p_exec * p_win * (xg_h * 1.3 + 0.03) + 0.012
        danger = threat(PITCH_LENGTH - zx, PITCH_WIDTH - zy)
        utility = value - (1 - p_exec * p_win) * danger * 0.35
        angle = 22 if d < 28 else 26
        # 0.4.0: struck to come down a few metres past the zone, so it reaches the runner there at head height (aimed at the spot itself,
        # it landed at his feet: headed shots were 2-4% of shots against a real 12-18%).
        speed = physics.loft_speed_for(d + TUNING['cross_overshoot'], angle)
        if speed is None:
            continue
        out.append({'kind': 'cross', 'subtype': 'cross', 'target': c.to_pitch(zx, zy), 'speed': speed, 'loft': angle,
                    'z0': 0.0, 'utility': utility, 'p': p_exec * p_win, 'receiver': None, 'windup': 0.3})
    return out


def _fk_delivery_options(c):
    """B-54 (0.5.4): a free kick in crossing range is whipped into the box towards the attackers (near post, far post, penalty spot),
    from anywhere across the pitch, not only from the wings like an open-play cross."""
    d_goal = math.hypot(PITCH_LENGTH - c.ax, c.ay - 34)
    if d_goal <= TUNING['free_kick_shoot_range'] or d_goal > 50:
        return []
    out = []
    crossing = max(c.p.a('crossing'), c.p.a('passing'))
    for zx, zy in c.m.box_zones(c.ay):
        d = math.hypot(zx - c.ax, zy - c.ay)
        if d < 12:
            continue
        flight = 0.3 + d / 17.0
        att = sum(1 for q in c.mates if not q.is_gk and c.team.to_att(q.x, q.y)[0] <= c.off_line + 0.1
                  and _reach_time(*c.team.to_att(q.x, q.y), q.vmax(), zx, zy, 0.2) < flight + 0.8)
        dfn = sum(1 for ox, oy, ov, o in c.opps if _reach_time(ox, oy, ov, zx, zy, 0.2) < flight + 0.2)
        if att == 0:
            continue
        gk_claim = 1.2 if abs(zy - 34) < 5 and zx > 98 else 0.4
        p_win = att / (att + dfn * 0.9 + gk_claim + 0.3)
        p_exec = 0.5 + 0.45 * crossing
        xg_h = expected_goals(zx, zy, header=True)
        value = p_exec * p_win * (xg_h * 1.3 + 0.03) + 0.015
        danger = threat(PITCH_LENGTH - zx, PITCH_WIDTH - zy)
        if p_exec * p_win < TUNING['fk_deliver_min_p']:
            continue
        utility = value - (1 - p_exec * p_win) * danger * 0.35 + TUNING['fk_deliver_bonus']
        angle = 20 if d < 28 else 24
        speed = physics.loft_speed_for(d + TUNING['cross_overshoot'], angle)
        if speed is None:
            continue
        out.append({'kind': 'cross', 'subtype': 'cross', 'target': c.to_pitch(zx, zy), 'speed': speed, 'loft': angle,
                    'z0': 0.0, 'utility': utility, 'p': p_exec * p_win, 'receiver': None, 'windup': 0.3})
    return out


def behind_target(ax, ay, margin):
    """B-61: where to aim a ball put behind for a corner, from (ax, ay) in attacking coords: past his own goal line, crossing it `margin` metres
    outside the near post. (Aiming a few metres to the side of where he stood sent it into his own net from in front of goal.)"""
    side = 1 if ay >= PITCH_WIDTH / 2 else -1
    cross = (GOAL_Y2 + margin) if side > 0 else (GOAL_Y1 - margin)
    if (ay - cross) * side > 0:
        cross = ay + side   # already wider than that: straight behind
    x = max(ax, 2.0)
    return -4.0, max(0.0, min(PITCH_WIDTH, ay + (cross - ay) * (x + 4.0) / x))


def _clear_option(c):
    if c.ax > TUNING['clear_max_x']:
        return None
    if c.pressure < TUNING['clear_min_pressure']:
        return None   # 0.4.0: a defender with time on the ball plays it out; clearing is for when he is pressed (clearances were about twice real)
    if c.ax > TUNING['clear_keep_x'] and c.pressure < TUNING['clear_out_pressure']:
        return None   # B-54 (0.5.4): outside his own box it takes real pressure before he just kicks it away
    tx = clamp(c.ax + 45, 40, 80)
    ty = 6.0 if c.ay < 34 else PITCH_WIDTH - 6.0
    r = c.m.rng.random()
    if c.pressure > 0.9 and r < 0.15:
        # Under real pressure: just put it out of play.
        tx = clamp(c.ax + 25, 20, 60)
        ty = -4.0 if c.ay < 34 else PITCH_WIDTH + 4.0
    elif c.pressure > 0.7 and c.ax < 18 and r < 0.75:
        # Pinned near his own goal line: shin it behind for a corner.
        tx, ty = behind_target(c.ax, c.ay, 6.0)
    d = math.hypot(tx - c.ax, ty - c.ay)
    speed = physics.loft_speed_for(d, 38)
    if speed is None:
        return None
    danger_here = threat(PITCH_LENGTH - c.ax, PITCH_WIDTH - c.ay)
    utility = 0.3 * threat(tx, ty) - 0.55 * threat(PITCH_LENGTH - tx, PITCH_WIDTH - ty) - 0.3 * danger_here * (1 - min(c.pressure, 1)) - 0.004
    return {'kind': 'clear', 'subtype': 'clearance', 'target': c.to_pitch(tx, ty), 'speed': speed, 'loft': 38, 'z0': 0.0,
            'utility': utility, 'p': 0.5, 'receiver': None, 'windup': 0.2}


def options_for(m, p):
    c = Ctx(m, p)
    opts = []
    kind = c.restart

    if kind == 'penalty':
        return c, [_shot_option(c, penalty=True)]

    if kind == 'throw_in':
        for r in c.mates:
            if not r.is_gk:
                o = _pass_option(c, r, loft_angle=18, subtype='throw', z0=2.0, max_speed=15.0)
                if o and dist(p.x, p.y, *o['target']) < 28:
                    o['windup'] = 0.6
                    opts.append(o)
        return c, opts

    if c.in_hands:
        for r in c.mates:
            o = _pass_option(c, r, loft_angle=14, subtype='gk_throw', z0=1.8, max_speed=20.0)
            if o:
                opts.append(o)
            o = _pass_option(c, r, loft_angle=34, subtype='gk_kick')
            if o and dist(p.x, p.y, *o['target']) > 30:
                opts.append(o)
        return c, opts

    for r in c.mates:
        o = _pass_option(c, r)
        if o:
            opts.append(o)
        d = dist(p.x, p.y, r.x, r.y)
        if r.run_until > m.t and d > 12:
            # Over the top for a runner.
            o3 = _pass_option(c, r, loft_angle=22)
            if o3:
                opts.append(o3)
        elif d > 22 or (o and o['p'] < 0.5):
            o2 = _pass_option(c, r, loft_angle=28 if d < 40 else 34)
            if o2:
                opts.append(o2)

    if kind == 'kickoff':
        return c, [o for o in opts if o['loft'] == 0 and dist(*c.team.to_att(*o['target']), 52.5, 34) < 25]

    if kind == 'free_kick' and TUNING['fk_min_pass_p'] > 0:
        # B-54 (0.5.4): from a dead ball the taker has time to pick a pass that arrives; a 1% ball lofted backwards is never the plan.
        safe = [o for o in opts if o['p'] >= TUNING['fk_min_pass_p']]
        if safe:
            opts = safe
    if kind is None and TUNING['open_min_pass_p'] > 0 and c.ax < TUNING['open_min_pass_x']             and any(o['p'] >= TUNING['open_min_pass_keep'] for o in opts):
        # Engine 0.5.6 (S-54): with a sensible ball on, a player doesn't try one he rates hopeless. 0.5.5 played 96 passes a match he rated
        # under 10% (a crowd of them, one or two per teammate, outweighed the few good ones in the pick), 37% of them cut out. Not in the
        # final third (open_min_pass_x), where a risky ball into a crowd is how a chance is made: there it took away the patient sides'
        # chances (dead games 10% -> 17% of matches).
        opts = [o for o in opts if o['p'] >= TUNING['open_min_pass_p']]
    if kind in (None, 'free_kick', 'corner'):
        opts += _cross_options(c)
    if kind == 'free_kick' and c.ax >= TUNING['fk_deliver_x']:
        opts += _fk_delivery_options(c)
    if kind in (None, 'free_kick'):
        s = _shot_option(c, free_kick=kind == 'free_kick')
        if s and (kind is None or s['xg'] > TUNING['free_kick_min_xg']):
            if kind == 'free_kick':
                s['subtype'] = 'free_kick'
                # B-21: a free kick within range is a shot more often than not (the taker backs himself, and a wall and a keeper make blocks and saves likely).
                if math.hypot(PITCH_LENGTH - c.ax, c.ay - 34) <= TUNING['free_kick_shoot_range']:
                    s['utility'] = s['utility'] * TUNING['free_kick_appetite'] + TUNING['free_kick_bonus']
            opts.append(s)
    if kind is None:
        opts += _dribble_options(c)
        cl = _clear_option(c)
        if cl and c.ax > TUNING['clear_keep_x'] and any(o['kind'] == 'pass' and not o['loft'] and o['p'] >= TUNING['clear_keep_pass_p'] for o in opts):
            cl = None   # B-54 (0.5.4): outside his box with a safe pass on, a defender keeps the ball
        if cl:
            opts.append(cl)
        opts.append({'kind': 'hold', 'utility': threat(c.ax, c.ay) * 0.96 - 0.006 * c.pressure - 0.002 * c.team.tactic('tempo') - TUNING['tempo_hold'] * (c.team.tactic('tempo') - 0.5) - _urgency(c) - TUNING['carry_penalty']
                     - (TUNING['duel_hold_penalty'] if _nearest(c.ax, c.ay, c.opps) < TUNING['duel_r'] else 0.0)
                     - TUNING['ft_hold'] * clamp((c.ft_secs - TUNING['ft_from']) / TUNING['ft_span'], 0.0, 1.0)   # 0.5.6 (B-58): stop waiting
                     - (TUNING['box_hold'] if c.ax > 88.5 and 13.8 < c.ay < 54.2 else 0.0),   # 0.5.6 (B-58): in the box, waiting isn't free
                     'receiver': None, 'target': (p.x, p.y), 'p': 1.0, 'windup': 0.0})
    return c, [o for o in opts if o]


def _fallback_pass(c):
    """Restarts and keeper distribution must release the ball: simple pass to the nearest teammate."""
    mates = [r for r in c.mates if not r.is_gk] or c.mates
    if not mates:
        return None
    r = min(mates, key=lambda r: dist(c.p.x, c.p.y, r.x, r.y))
    d = max(3.0, dist(c.p.x, c.p.y, r.x, r.y))
    thrown = c.restart == 'throw_in' or c.in_hands
    angle = 18 if thrown else 0
    z0 = 2.0 if thrown else 0.0
    speed = (physics.loft_speed_for(d, angle, z0=z0) if angle else physics.ground_speed_for(d, 6.0)) or 18.0
    return {'kind': 'pass', 'subtype': 'throw' if c.restart == 'throw_in' else 'short', 'receiver': r,
            'target': (r.x, r.y), 'speed': speed, 'loft': angle, 'z0': z0, 'p': 0.5, 'utility': 0.0, 'windup': 0.5}


def choose(m, p, rng):
    c, opts = options_for(m, p)
    if not opts and (c.restart or c.in_hands):
        fb = _fallback_pass(c)
        opts = [fb] if fb else []
    if not opts:
        return c, None
    dec = p.a('decisions')
    comp = p.a('composure')
    tau = TUNING['decision_temperature_poor'] + (TUNING['decision_temperature'] - TUNING['decision_temperature_poor']) * dec
    tau *= 1.0 + min(c.pressure, 1.5) * (1.0 - comp)
    if any(g['side'] == p.side for g in getattr(m, 'pending_goals', ())) and not c.restart:
        # A goal the office asked for: this team takes a shot as soon as one is on, from further out than usual.
        shot = next((o for o in opts if o['kind'] == 'shoot'), None) or _shot_option(c, force=True)
        if shot:
            return c, shot
    if not TUNING['choose_by_kind'] or c.ax < TUNING['choose_by_kind_from']:
        return c, _pick(opts, tau, rng)
    # B-45: first what to do (the best shot, pass, dribble, hold, cross or clearance compete), then which one of that kind.
    # One softmax over every option let the many pass options (one or two per teammate) outweigh a single better shot or carry
    # by sheer number: a striker 30 m out with a shot and a dribble rated well above any pass still played it back to his keeper.
    kinds = {}
    for o in opts:
        kinds.setdefault(o['kind'], []).append(o)
    groups = list(kinds.values())
    pick = _pick([max(g, key=lambda o: o['utility']) for g in groups], tau, rng)
    # Engine 0.5.6 (S-54): having chosen what to do, he is surer about which one: the second pick is sharper (within_kind_tau x tau), so a
    # safe ball to a free man beats a hopeless one into a crowd far more often (0.5.5: a pass under 10% to arrive was a near coin toss).
    return c, _pick(kinds[pick['kind']], tau * TUNING['within_kind_tau'], rng)


def _pick(opts, tau, rng):
    """A random option, more likely the better it scores (softmax at temperature tau)."""
    k = TUNING['pick_top_k']
    if k and len(opts) > k:
        # Engine 0.5.6 (S-54): a player weighs his few best options, not every one he has. One softmax over 10-20 passes let a crowd of
        # poor ones (one or two per teammate) outweigh the one or two good ones by sheer number: 96 passes a match he rated under 10%.
        opts = sorted(opts, key=lambda o: o['utility'], reverse=True)[:k]
    best = max(o['utility'] for o in opts)
    weights = [math.exp((o['utility'] - best) / tau) for o in opts]
    r = rng.random() * sum(weights)
    for o, w in zip(opts, weights):
        r -= w
        if r <= 0:
            return o
    return opts[-1]
