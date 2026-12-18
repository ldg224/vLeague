"""Players, teams and the ball: the physical state of a match."""

from dataclasses import dataclass, field

from .config import PITCH_LENGTH, PITCH_WIDTH, TUNING

# How far the match situation moves a team's settings at full mood (Team.mood +1 = chasing the game late on, -1 = protecting a lead):
# chasing, a team plays quicker and more direct, pushes up and presses; protecting a lead, it slows down and drops off (0.4.0).
MOOD_PUSH = {'tempo': 0.5, 'directness': 0.45, 'line_height': 0.4, 'pressing': 0.5, 'width': 0.2}
# Protecting a lead uses its own pushes (S-40, 0.5.3), applied at Team.mood (negative, at most TUNING['mood_protect']): a positive value moves
# that setting down. A team ahead late on drops off and stops pressing, and gets the ball forward early rather than keeping it, so the side
# chasing the game has more of the ball (real 55-65%; with the chasing pushes mirrored, as before 0.5.3, it had 48%).
MOOD_PROTECT = {'tempo': 0.0, 'directness': -0.5, 'line_height': 1.0, 'pressing': 2.0, 'width': 0.2}


@dataclass(eq=False)
class Player:
    id: str
    name: str
    team: str
    position: str            # GK / DEF / MID / FWD
    attrs: dict
    slot: str = ''           # formation slot, e.g. LB, CDM, ST
    line: str = ''           # GK / DEF / MID / AM / FWD
    idx: int = 0             # index in the output frame arrays
    side: int = 0            # 0 home, 1 away

    x: float = 0.0
    y: float = 0.0
    vx: float = 0.0
    vy: float = 0.0
    fx: float = 1.0          # facing direction (unit vector)
    fy: float = 0.0

    tx: float = 0.0          # movement target
    ty: float = 0.0
    urgency: int = 1         # 0 walk, 1 jog, 2 run, 3 sprint

    energy: float = 1.0      # 1 fresh -> 0 exhausted
    distance: float = 0.0

    # Timers (match seconds)
    stunned_until: float = 0.0      # beaten in a duel: slowed, can't tackle
    tackle_ready_at: float = 0.0
    touch_ready_at: float = 0.0     # can't touch the ball again until (e.g. just kicked it)
    retarget_at: float = 0.0
    react_at: float = 0.0           # reaction delay after possession changes
    run_until: float = 0.0          # making a forward run until
    support_at: float = 0.0
    decide_at: float = 0.0
    kick_at: float = 0.0
    action: object = None           # pending on-ball action

    ability: float = 0.0     # the player's two ratings added (offense + defense): who comes off for a keeper sub
    seat: tuple = None       # where a substitute sits (pitch coords) before he comes on

    yellow: int = 0
    sent_off: bool = False   # off the pitch for good: sent off, or taken off for the backup keeper
    chasing: bool = False

    oe: float = 0.7                 # current offside-line misjudgement (m)
    oe_until: float = 0.0
    tx_att_run: tuple = (0.0, 0.0)  # forward-run destination (attacking coords)
    support_ax: tuple = None        # current support position (attacking coords)
    shape_lag: float = None         # S-40 (0.5.4): seconds his place in the shape lags the ball (Match._shape_lag); drawn at first use
    shape_anchor: tuple = None      # (ax, ay, direction, t): where his lagged place in the shape was last set

    vmax_base: float = 8.0
    accel: float = 3.5

    def a(self, name):
        return self.attrs.get(name, 50.0) / 100.0

    @property
    def is_gk(self):
        return self.line == 'GK'

    def vmax(self):
        return self.vmax_base * (0.82 + 0.18 * self.energy)

    def setup_physical(self):
        self.vmax_base = 6.6 + 2.8 * self.a('pace')          # 6.6 .. 9.4 m/s
        self.accel = 2.6 + 2.4 * self.a('acceleration')      # 2.6 .. 5.0 m/s^2


@dataclass(eq=False)
class Team:
    code: str
    name: str
    colour: str
    players: list
    formation: str = '4-3-3'
    bench: list = field(default_factory=list)    # the rest of the squad; a keeper here comes on if the starting keeper is sent off
    tactics: dict = field(default_factory=dict)
    takers: dict = field(default_factory=dict)   # kind ('penalty', 'free_kick', 'corner') -> player id
    captain: str = ''
    boost: dict = None       # Boosted captain (S-33): {'captain', 'down', 'low_minutes'}, set by items.setup, updated by Match._mods_check; None when not used
    mods: object = None      # items.Mods: the rating changes of the boost and the Advent items (S-53); None when neither is used
    items: dict = field(default_factory=dict)   # the Advent items that play this match (items.setup): {item: player id or True}
    spots: dict = None      # S-49: the manager's own shape, {slot: (line, across, x_adjust, want)} (tactics.shape_slots); None = the formation's
    form: float = 0.0       # per-match skill modifier applied in teams.build_team (fraction, +/- 0.05)
    mood: float = 0.0       # -1 protecting a lead late on .. +1 chasing the game late on (0.4.0, set by Match._update_mood)
    on_top: float = 0.0     # 0 .. 1, how far a side is on top by its recent shots (Engine 0.5.5 shots, set by Match._update_mood)
    side: int = 0
    direction: int = 1       # +1 attacks toward x = 105, -1 toward x = 0

    def to_att(self, x, y):
        """Pitch coords -> this team's attacking coords (own goal at x=0, attacking toward x=105)."""
        if self.direction == 1:
            return x, y
        return PITCH_LENGTH - x, PITCH_WIDTH - y

    def from_att(self, ax, ay):
        return self.to_att(ax, ay)   # the mirror is its own inverse

    def active(self):
        return [p for p in self.players if not p.sent_off]

    def tactic(self, name, default=0.5):
        v = self.tactics.get(name)
        v = default if v is None else v
        span = TUNING['tactic_span_line'] if name == 'line_height' and TUNING.get('tactic_span_line') is not None else TUNING['tactic_span']
        v = 0.5 + (v - 0.5) * span   # B-56, B-58: how far a slider's ends reach from the middle (line height: its own span)
        push = MOOD_PUSH if self.mood > 0 else MOOD_PROTECT
        if self.mood and name in push:
            v += self.mood * push[name]   # the match situation leans on the manager's settings (0.4.0, Match._update_mood)
        if self.on_top and name in ('tempo', 'directness'):
            v -= self.on_top * TUNING['top_' + name]   # Engine 0.5.5 shots: well on top, a side stops rushing (Match._update_mood)
        return max(0.0, min(1.0, v))


@dataclass
class Ball:
    x: float = PITCH_LENGTH / 2
    y: float = PITCH_WIDTH / 2
    z: float = 0.0
    vx: float = 0.0
    vy: float = 0.0
    vz: float = 0.0
    holder: Player = None
    in_hands: bool = False
    in_play: bool = False
    last_touch: Player = None
    flight: dict = None       # what the current free ball is: pass / shot / cross / deflection ...

    def speed(self):
        return (self.vx * self.vx + self.vy * self.vy + self.vz * self.vz) ** 0.5

    def stop(self):
        self.vx = self.vy = self.vz = 0.0
