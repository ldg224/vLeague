"""Pitch geometry, engine constants and tuning knobs.

Coordinates are metres. Origin is the top-left corner of the pitch as drawn on a screen:
x runs 0 -> 105 left to right, y runs 0 -> 68 top to bottom, z is height above the grass.
"""

PITCH_LENGTH = 105.0
PITCH_WIDTH = 68.0
CENTRE = (PITCH_LENGTH / 2, PITCH_WIDTH / 2)

GOAL_WIDTH = 7.32
GOAL_HEIGHT = 2.44
GOAL_Y1 = (PITCH_WIDTH - GOAL_WIDTH) / 2
GOAL_Y2 = (PITCH_WIDTH + GOAL_WIDTH) / 2
POST_RADIUS = 0.06

BOX_DEPTH = 16.5
BOX_Y1 = (PITCH_WIDTH - 40.32) / 2
BOX_Y2 = (PITCH_WIDTH + 40.32) / 2
SIX_DEPTH = 5.5
SIX_Y1 = (PITCH_WIDTH - 18.32) / 2
SIX_Y2 = (PITCH_WIDTH + 18.32) / 2
PENALTY_SPOT = 11.0
CENTRE_CIRCLE = 9.15

TICK = 0.1                 # simulation step, seconds
HALF_SECONDS = 45 * 60
ET_HALF_SECONDS = 15 * 60           # S-52: each half of extra time in a knockout match level after 90 minutes
# S-52: period -> (match minute it starts at, its length in seconds, (least, most) added minutes)
PERIODS = {1: (0, HALF_SECONDS, (1, 5)), 2: (45, HALF_SECONDS, (2, 8)),
           3: (90, ET_HALF_SECONDS, (0, 2)), 4: (105, ET_HALF_SECONDS, (1, 3))}
DEFAULT_FPS = 5            # frames written to the output file per second

# Physical limits, used by the engine and checked by the validator.
MAX_PLAYER_SPEED = 10.5    # m/s, a little above the fastest real sprints
MAX_BALL_SPEED = 42.0      # m/s, hardest real shots are ~35
CONTROL_DISTANCE = 1.5     # a held ball is never further than this from its holder


# Tuning knobs. Each is a real-world quantity or a weight; `calibrate` reports how the
# resulting match statistics compare with real football so these can be adjusted.
TUNING = {
    # S-40 tuning search (30 Nov 2026, Plans/vLeague/tools/engine/tune_search.py): 22 settings below were set together by an automatic
    # search against real-football targets (goals 4.11 -> 3.15 a match on 176 matches, same seeds; team 6+ 3.1% -> 1.7%).
    # S-40 round 2: tactics that reach the pitch (25 Nov 2026). Pressing sets how far up the pitch the nearest man closes the carrier down
    # (carrier's x in our attacking coords below press_zone_lo + (hi - lo) * pressing; beyond it he holds his place in the shape), and when a
    # second man joins in. Tempo scales how long a player takes on the ball; directness weights forward passes up and square/back ones down;
    # width spreads the shape. A setting of 0.5 plays as before for tempo and width.
    'volley_error_extra': 5.0,    # degrees added to a first-time volley's direction error
    'header_turn_err': 5.0,       # S-40 (0.5.3): the same for a header (x (1.3 - heading)); 0 = off. Free headers scored 1.4x their xG
    'ft_turn_err': 8.0,          # S-40: degrees added to a volley per 90 degrees he turns the ball toward goal (x (1.3 - finishing))
    'ft_pace_err': 4.0,           # and per 10 m/s of the ball's pace above 8 m/s
    'volley_xg_mult': 1.5, 'volley_max': 0.5,   # a low cross reaching a teammate in the box: first-time finish chance = xg x mult, 0.15..max
    'box_run_from': 68.0,         # S-40: a teammate wide (y < 18 or > 50) this far up: forwards attack the near post, far post and spot
    'cross_zone_near': 5.0,       # a cross counts a teammate as attacking a zone only within this many metres of it, or running to it
    'press_zone_lo': 60.0,
    'press_zone_hi': 112.0,
    'press_second': 0.6,
    'tempo_time': 0.5,            # time on the ball x (1 + tempo_time * (0.5 - tempo))
    'tempo_hold': 0.012,          # holding the ball, utility per step of tempo above 0.5
    'direct_util': 0.002,         # 0.6.0 (B-56): 0.006 made going fully direct worth 6.5 more shots a match at almost no cost.  plus this much utility (about one softmax temperature) for a 30 m forward pass at directness 1, minus at 0
    'direct_gain': 0.2,          # 0.6.0 (B-56): was 0.35.  forward pass value x (1 +- direct_gain) for a 30 m forward / backward pass at directness 1 (and the reverse at 0)
    'width_in_lo': 0.875, 'width_in_span': 0.3,   # in possession: lateral spread 0.875 (narrow) to 1.175 (wide), 1.025 at 0.5 as before
    'width_out_lo': 0.55, 'width_out_span': 0.14, # out of possession: 0.55 to 0.69, 0.62 at 0.5 as before
    # Passing execution error (degrees of direction error, 1 standard deviation)
    'pass_error_base': 1.34,
    'pass_error_skill': 4.0,      # added for a 0-rated passer, scaled down by skill
    'pass_error_pressure': 2.5,   # added at full pressure
    'pass_power_error': 0.07,     # fraction of intended speed, 1 sd, for a 50-rated passer
    'loft_error': 0.09,           # landing error as a fraction of distance, 1 sd

    # Shooting execution error (degrees, 1 sd)
    'shot_error_base': 6.06,    # S-40 step 2c: was 5.5
    'shot_error_skill': 12.6,
    'shot_error_pressure': 7.0,
    'header_error_extra': 4.0,
    'shot_error_height': 0.3,     # vertical error of a shot, as a fraction of its sideways error (it was 0.7, which kept most shots on the ground or over the bar)
    'shot_error_height_long': 0.5, # added to that fraction for a long shot (ramps in from 12 m to full at 32 m): long shots balloon over the bar far more often than close ones
    'shot_high_base': 0.10,       # chance a footed shot is aimed high (top corner), for a 0-rated shooter
    'shot_high_skill': 0.30,      # added for a 100-rated finisher / long-shot taker
    'shot_high_error': 1.1,       # multiplier on the sideways (and vertical) error of a shot aimed at the top corner
    'shot_mid_share': 0.45,       # of the rest, the share driven at keeper height rather than along the ground

    # Time on the ball: after this many seconds a carrier starts to feel the need to release it, and holding or dribbling
    # scores lower by this much per extra second (threat values run 0.01 to 0.3).
    'carry_free_seconds': 2.0,
    'carry_urgency': 0.006,

    # Decisions
    'decision_temperature': 0.006,   # softmax temperature for a 100-rated decision maker
    'decision_temperature_poor': 0.020,
    'risk_aversion': 1.5,
    'choose_by_kind': True,          # B-45: pick what to do (best of each kind), then which; False = one softmax over every option (engine 0.3.2)
    'choose_by_kind_from': 60.0,     # only with the ball this far up (metres from his own goal line): the attacking half, where the back passes were
    'carry_penalty': 0.0,            # taken off holding and dribbling (tried in tuning B-45; 0 keeps them as in 0.3.2)
    'shot_appetite': 0.68,
    # S-40: more shots, from closer. Shots within shot_close_range metres get shot_close_appetite times the appetite; beyond
    # shot_tight_free metres no shot is taken when the goal mouth looks narrower than shot_min_angle radians (by the corner flag,
    # along the byline); and from beyond 20 m a shot needs at least shot_min_xg_far.
    'shot_close_range': 18.0,
    'shot_close_appetite': 2.1,
    'shot_tight_free': 6.0,
    'shot_min_angle': 0.25,
    'shot_min_xg_far': 0.03,
    'threat_close': 0.28,         # S-40: how much the spots near goal are worth in the pitch value model (higher: teams work the ball into the box more)
    'long_shot_appetite': 0.68,   # appetite multiplier beyond 18 m is this + long_shot_skill x long shots (step 2 had 0.62 + 0.6 x; original 0.7 + 0.7 x)
    'long_shot_skill': 0.7,       # S-40: and this x long shots on top
    'carry_in_value': 0.6,        # B-45: a drive toward goal with nobody in the way is worth this share of the shot from the end of it
    'xg_rate_a': -0.556,          # S-40: recorded xG = sigmoid(a + b x logit(model xG)), calibrated to the engine's goals (xg_calib.py)
    'xg_rate_b': 0.924,
    'xg_clear_bonus': 0.86,       # B-45: xG logit added for a clean sight of goal (no blockers, no pressure), full at 12 m, none from 20 m
    'shot_calm_range': 18.0,      # B-45: metres from goal within which an unpressured shot counts as calm (step 2: 16)
    'shot_calm_inset': 0.45,      # B-45: metres further inside the post a calm finisher aims (safer placement)
    'shot_clear_calm': 0.45,      # B-45: shot error cut for an unhurried shot close in (no pressure, under 16 m)
    # B-21: free kicks. Within the range the taker's shot utility is multiplied and given a bonus, so a free kick in range is usually a shot; below the xG floor it is not offered.
    'free_kick_shoot_range': 30.0,
    'free_kick_appetite': 3.0,
    'free_kick_bonus': 0.02,
    'free_kick_min_xg': 0.02,

    # Defending runs in behind (B-45)
    'track_run_range': 33.2,      # metres from his own spot within which a defender picks up a runner
    'track_run_weight': 1.02,      # how fully he goes with the runner (scaled by marking, plus positioning)
    'def_danger_range': 37.3,     # B-45: a carrier this close to our goal is closed down from the goal side, and a second man drops into the shooting lane
    'def_close_goalside': 1.52,    # metres goal-side of the carrier the presser aims for
    'def_lane_depth': 3.61,        # metres goal-side of the carrier the second man takes up, in the lane to goal
    'def_compact_range': 37.7,    # B-45: ball this close to our goal (metres along the pitch): the back line narrows
    'def_compact': 0.42,           # B-45: share of the way each defender moves toward a narrow line (full at 15 m nearer than the range)
    'shot_block_turn': 25.0,      # degrees a blocked shot is at least turned off its line
    'shot_block_base': 0.34,      # S-40 (0.5.3; was a fixed 0.55): chance an outfield player the shot reaches blocks it (plus 0.3 x marking).
                                  # 0.55 blocked 33% of shots (real 22-30%); 0.34 about 25%
    'shot_block_reach': 0.25,      # metres added to an outfield player's reach for a shot (a block is a lunge, not a controlled touch)

    # Duels
    'tackle_rate': 0.075,          # tackle attempts per second when in range
    # S-40 tackles/blocks (25 Nov 2026; was success 0.42, foul 0.10, behind 0.18, beaten foul 0.10, all lines 1.0, pass block 0.08):
    # about 65% of clean challenges now win the ball (real ~60-65%, was ~32%), defenders win the most tackles, fouls ~10 a team.
    'tackle_base_success': 0.69,
    'foul_base': 0.22,
    'tackle_skill_weight': 0.9,    # how much tackling v dribbling moves the win chance
    'tackle_behind_penalty': 0.12, # win chance lost tackling from behind
    'beaten_foul_base': 0.08,      # beaten: chance he brings the carrier down instead (plus 0.15 x aggression)
    'tackle_rate_def': 1.45,       # tackle attempt rate by line (defenders do most of the tackling in real games)
    'tackle_rate_mid': 0.75,
    'tackle_rate_fwd': 0.4,
    'pass_block_base': 0.05,       # a pass struck past a man next to the kicker: chance he blocks it (plus 0.15 x marking)
    'pass_block_fwd': 0.35,        # that chance for forwards and attacking mids (pressers rarely get a body in the way)
    'pass_block_mid': 0.5,         # and for midfielders
    'yellow_on_foul': 0.16,
    'second_yellow_factor': 0.35,  # a booked player: a referee thinks twice before a second yellow (B-31)
    'booked_foul_factor': 0.6,     # and he goes in less hard, so he fouls less

    # Goalkeeping
    # Penalties: 440 kicks with the real squads scored 36% (real about 76%): the keeper left as the ball was struck and reached every ball on
    # the side he guessed, and a quarter of kicks missed. Now 73% over 1,320 kicks. Tune with Plans/vLeague/tools/engine/penalties.py.
    'pen_error': 0.30,            # a penalty's aiming error, as a share of an open-play shot's
    'pen_inset': 0.4,             # metres further inside the post than an open-play shot is aimed
    'pen_read': 0.08,             # chance he reads the kick instead of guessing a side (or staying)
    'pen_gk_delay': 0.25,         # seconds after the kick before he moves
    'gk_reaction': 0.31,          # seconds for a 100-rated keeper; up to +0.15 for poor ones
    # S-40 (25 Nov 2026; was save 3.7, dive 4.8, read 0.30): real clubs scored ~4.4 a match, keepers conceded 46% of shots on target.
    'gk_save_base': 6.0,
    'gk_catch_base': 0.95,        # S-40: chance to hold a save at his body (handling 0.5, up to 16 m/s); keepers fumbled about half their saves
    'gk_catch_stretch': 0.6,      # taken off at full stretch
    'gk_parry_wide': 0.75,        # a parry pushed wide or over (usually a corner) rather than back into play (was 0.62)
    'gk_dive_speed': 5.25,        # m/s along the line once he has left his feet
    'gk_high_delay': 0.12,        # extra seconds before he moves for a ball going into the top corner (it takes a keeper about a second to get there)
    'gk_read_error': 0.22,        # metres, 1 sd, in where he reads a shot will cross the line (more for a poorer positioner and a harder-hit shot)
    'gk_reach_stand': 1.0,        # metres from his body he can get a hand to without moving: about half an arm span
    'gk_reach_high': 3.0,         # S-40: highest ball (metres) a keeper can get his hands to, jumping (was a fixed 2.65: lobbed crosses dropped in over him)
    'gk_reach_dive': 1.83,         # and at full stretch

    # Ratings (ratings._scale): sheet rating -> attribute baseline
    'rating_slope': 6.5,          # attribute points per rating point (0.3.x: 5; S-40 30 Nov 2026: 6.5, the stronger XI won 41% and drew 36%)
    'rating_centre': 7.0,         # the league's average rating; a player here gets rating_centre_value whatever the slope
    'rating_centre_value': 75.0,  # = 40 + 5 x 7, as before

    # Control
    'first_touch_base': 3.8,
    'mood_from_min': 50,         # 0.4.0: from this minute the score starts to lean on a team's settings (Match._update_mood), fully by 90
    'mood_protect': 0.3,         # a team ahead leans this much (as a fraction of a full -1) toward protecting the lead (S-40, 30 Nov 2026: was 0.6;
                                 # 1-0 up they sat so deep that 2-0 came half as often as it should, and draws were 34%)
    'chase_shot': 1.3,           # chasing the game, a shot is weighted up by this x its mood (S-40 0.5.3: was 1.0)
    'protect_shot': 1.0,         # S-40 (0.5.3): a team protecting a lead weighs a shot down by this x its mood (0 = off)
    'cross_overshoot': 4.5,      # 0.4.0: metres past the target zone a cross comes down, so it is at head height there
    'clear_max_x': 26.0,         # S-40: metres from his own goal line beyond which a defender never chooses to clear
    'offside_hold': 2.38,         # S-40: metres an attacker means to stay onside of the line (each misjudges it by up to about a metre, less with positioning)
    'run_start_gap': 2.69,        # S-40: a run in behind starts only from at least this far onside
    'et_subs': 2,                # S-52: fresh players each team brings on before extra time (like for like, from the bench)
    'et_sub_energy': 0.97,       # only for an outfield player more tired than this (players are at about 0.88-0.98 after 90 minutes)
    'et_break_recovery': 0.1,    # share of lost energy back in the short break before extra time (half-time gives 0.3)
    'shootout_base': 0.76,       # chance an average taker scores against an average keeper in a shootout (real: about 75%)
    'offside_obvious': 0.04,     # S-40: per metre offside, extra chance the passer notices his receiver is offside and holds the pass
    'cross_offside_weight': 0.3, # S-40: how much a teammate already offside counts as a target when choosing where to cross
    'offside_blind': 0.3,        # S-40: a pass to a receiver already offside keeps 0.03 + this x (1 - vision) of its chance (the passer missed it)
    'clear_min_pressure': 0.6,   # S-40 (was 0.35): below this pressure a defender does not choose to clear
    'behind_block': 0.7,        # 0.4.0: chance a blocked cross or shot near the defender's own goal goes behind (Match._maybe_behind)
    'behind_miscue': 0.55,       # and a defender's mis-hit of a cross, corner or shot there
    # S-40 box defence (30 Nov 2026, after VVS 2-8 DTP: 5 of the 8 were crosses trapped in a box with 1-3 defenders in it). Live 0.4.1 scored
    # with 6.5% of open-play crosses (real about 1-1.5%), because a defender only got to a cross that passed within half a metre of him.
    'cross_contest_r': 3.15,      # metres: a defender this close to the attacker meeting a cross or corner in the box challenges for it (0 = off; 2.6 since 30 Nov 2026)
    'cross_def_base': 0.76,       # chance an even defender wins that challenge (each one near enough gets his own go)
    'cross_def_skill': 0.6,      # plus this x (defender's heading/marking/strength - the attacker's)
    'corner_hold': 1.0,          # S-40 (0.5.3): 0..1, how fully a defender keeps his set-piece job (his man, his zone) while a corner is in the air
                                 # (0 = he heads back toward his open-play shape as soon as it is struck: 4.7% of corners were goals, real ~3%)
    'corner_def_bonus': 0.25,    # S-40 (0.5.3): added to cross_def_base for a corner (the defence is set and marking from a dead ball)
    'box_drop': 0.8,             # 0..1: with the ball wide in a crossing spot near our goal, how far the back line drops into the box (0 = off; 0.8 since 30 Nov 2026)
    'wb_drop': 0.9,              # S-40: with three or fewer at the back, how far the widest midfielder each side drops into a back five (tactics.wing_backs)
    'wb_y': 27.0,                # where he stands across: metres from the middle before the width factor (a full-back's spot)
    'box_drop_x': 7.0,          # the line it drops to: metres from our goal line
    'box_mid_x': 15.0,           # and the far-side central midfielders come back to the edge of the box (same share)
    # Engine 0.5.4 off-ball (S-40)
    # The manager's line height shows on the pitch: metres the block moves from a setting of 0 to 1 (0.5 plays as before).
    'lh_span_out': 18.0,         # out of possession (0.5.3: 8.0)
    'lh_span_in': 16.0,          # (8 tried 22 Dec 2026 for B-56: not clearly better in 60 matches, so the user's full range stays) in possession (0.5.3: 10.0)
    'lh_cap_span': 10.0,         # and the highest the line goes (0.5.3: 0.0, a cap of 48 m out of possession and 58 m in it for every setting)
    # A back line holds its line: marking a man near his zone moves a defender across freely but only this far off the line's depth
    # (unless he is tracking a runner in behind). 0.5.3 let him follow his man up to ~7 m deeper or higher, so the line went ragged
    # and played attackers onside. None = off.
    'line_hold_drop': 1.5,       # metres deeper than the line he may drop to stay goal-side of his man
    'line_hold_step': 2.5,       # metres higher than the line he may step to press his man
    # Each player reacts to the ball moving on his own timing rather than all at once: his place in the shape follows the ball with a
    # lag (seconds, time constant) drawn for him at kick-off, shorter for better positioning. (0, 0) = off (0.5.3: everyone at once).
    'shape_lag_def': (0.25, 0.7),    # back line: quick and close together, so the line moves as one
    'shape_lag_other': (0.4, 1.6),   # midfield and attack
    # Open ball, closed ball: when their carrier has nobody of ours within open_ball_dist metres (time to look up and play it in behind)
    # and is within 40 m of our line, the back line drops off this many metres; once he is closed down it steps back up. 0 = off.
    'open_ball_dist': 5.0,
    'open_ball_drop': 4.0,
    # Engine 0.5.4 on-ball (B-54): fewer needless clearances, free kicks delivered into the box, fewer hopeless passes.
    'clear_keep_x': 16.5,        # beyond this many metres from his own goal line a defender with a safe ground pass on keeps the ball (999 = off)
    'clear_keep_pass_p': 0.7,    # ...a ground pass this likely to arrive counts as safe
    'clear_out_pressure': 0.7,   # (0.5.5: was 0.8, the clearance low tail) beyond clear_keep_x a defender chooses to clear only under at least this pressure (0.6 = clear_min_pressure = off)
    'header_pass_x': 16.5,       # a header in his own half beyond this (metres from own goal line) goes to a teammate when one is free (999 = off)
    'fk_min_pass_p': 0.3,        # a free kick is never a pass less likely than this to arrive (deliveries into the box excepted; 0 = off)
    'fk_deliver_x': 60.0,        # free kicks from beyond this (metres from own goal line) can be delivered into the box (999 = off)
    'fk_deliver_min_p': 0.3,     # ...only to a spot a teammate is this likely to win (chance it is struck there x chance he wins it)
    'fk_deliver_bonus': 0.02,    # utility added to a free-kick delivery into the box (0 = off)
    'fk_block_mult': 0.55,       # x the block chance of a direct free kick reaching a wall player (1 = off)
    # Engine 0.5.5 duels (realism). A carrier with an opponent right on him and a defender closing him down stood toe to toe for
    # seconds (about 50 such stand-offs per team per match, median 2.6 s) until a rushed pass was cut out; offsides and the clearance
    # low tail are tidied up here too.
    'duel_r': 1.6,               # metres: an opponent this close has the carrier in a duel
    'shield_turn': True,         # in a duel, a carrier who keeps the ball turns away from his man and shields it on the move (False = off: he stands)
    'shield_step': 3.0,          # ...metres he carries it away from the pressure
    'duel_rethink': (0.15, 0.3), # seconds before a carrier in a duel looks again (None = off: the usual 0.3-0.6 s)
    'duel_hold_penalty': 0.004,  # utility taken off keeping the ball in a duel, so he lays it off or goes past sooner (0 = off)
    'jockey_dist': 0.0,          # (tried 1.8: fewer turnovers but clearances fell to 14 a team and passing went over 85%) outside the danger zone the presser holds this far goal-side of the carrier instead of running onto him (0 = off)
    'tackle_reach': 1.4,         # metres: a jockeying defender can commit to a tackle from this far (1.4 = off)
    'offside_recover': True,     # an attacker on or past the line gets back onside at a run, and his lag in the shape never carries him past it (False = off)
    'header_pass_free_r': 3.0,   # a header outside the box goes to a teammate only with no opponent within this many metres of the header (0 = off)
    # Engine 0.5.5 shots (realism). sel_damp 1.0 and dry_boost 1.5 are ON (1 Dec 2026, with the duels block: 220 matches, flagged 55% -> 48%,
    # team shots over 26 22% -> 14%, runaways 16% -> 7%, stronger XI 56% wins / 19% losses); top_* and free_fwd stay off.
    # The tested values (in each comment) cut the shot spread (team shots sd 8.2 -> 6.6, shots over 26 in a team-match 22% -> 9%, shot
    # runaways 15% -> 6%) but on the same 165 matches the stronger XI won 39% instead of 51% and dead games rose 3.0% -> 6.7%, so they are
    # not switched on (docs/CALIBRATION.md, "Engine 0.5.5 shots").
    # Shot selection follows the run of play (decisions._shot_selection).
    'sel_window': 600.0,         # seconds: a side's shots in this window count toward its recent shooting
    'sel_free': 1,               # shots in the window that change nothing
    'sel_damp': 2.0,             # each one more divides a poor chance's shot appetite by (1 + this) (0 = off; tested 1.0)
    'sel_big': 0.35,             # a chance this good (decision xG) is taken whatever the recent shooting
    'dry_from': 600.0,           # seconds without a shot after which a side starts to back itself more
    'dry_span': 900.0,           # ...fully this many seconds later
    'dry_boost': 1.5,            # at most (1 + this) x the shot appetite, not while protecting a lead (0 = off; tested 1.5)
    # A short (low directness) side with time on the ball in the final third still plays forward: the directness weight against a forward
    # pass is cut by this share x (1 - pressure on the passer) beyond free_fwd_x metres from his own goal line (0 = off; tested 0.5).
    'free_fwd': 0.0,
    'free_fwd_x': 70.0,
    # A side well on top (more than top_from shots in the last sel_window seconds, fully top_span more) stops rushing: its tempo and
    # directness settings drop by up to these amounts while it lasts (Match._update_mood, Team.tactic). top_from 99 = off (tested 3).
    # This is the part that cost the stronger side its wins.
    'top_from': 99,
    'top_span': 3,
    'top_tempo': 0.4,
    'top_directness': 0.3,
    # Engine 0.5.6 passing (S-54, B-56): how a passer reads his own pass. A defender who can reach a point on a ground pass's path
    # pass_read_bias seconds before the ball cuts it out with chance pass_read_cap x sigmoid(-margin / pass_read_scale) (0.5.5: 1.0, 0.05, 0.15,
    # which put most passes in a crowd under 10% when 62% of them arrived, so a passer could not tell a safe ball from a hopeless one).
    # A lofted ball: the landing contest is read loft_read_bias seconds kinder, capped at loft_read_cap (0.5.5: 0, 0.75).
    # Tried for 0.5.6 and left at the 0.5.5 values (2 Dec 2026): kinder reads made risky passes look better, and turnovers went up.
    'pass_read_cap': 1.0,
    'pass_read_bias': 0.05,
    'pass_read_scale': 0.15,
    'loft_read_bias': 0.0,
    'loft_read_cap': 0.75,
    'within_kind_tau': 1.0,       # the second pick (which pass, which dribble) at this share of the softmax temperature (decisions.choose; 0.5/0.3 tried, no gain)
    'pick_top_k': 0,              # each softmax pick only among this many best options (0 = all; 3 tried for 0.5.6: short passing all but vanished)
    'open_min_pass_p': 0.0,       # open play: passes rated under this are left out when one rated open_min_pass_keep or better is on (0 = off)
    'open_min_pass_keep': 0.25,
    'open_min_pass_x': 70.0,      # ...only with the ball less than this far from his own goal line (the final third is left as it was)
    # Engine 0.5.6 (B-58): final-third urgency. Once a move has had the ball beyond ft_x metres for ft_from seconds, a shot's appetite rises,
    # fully (1 + ft_boost) x ft_span seconds later (decisions._shot_option; 0 = off).
    'ft_x': 70.0,
    'ft_from': 10.0,
    'ft_span': 20.0,
    'ft_boost': 0.0,             # (1.5 and 3.0 tried: no change; the shot was rarely on)
    'ft_hold': 0.0,              # ...and keeping the ball there loses up to this much utility, so he goes at them or moves it on (0 = off)
    # 0.5.6 (B-58): in the box. Holding the ball there costs box_hold utility, and a cut-back (from beyond cutback_from_x, wide, back into
    # the central shooting zone) has its interception read scaled by cutback_read (1 = off).
    'box_hold': 0.0,
    'cutback_read': 1.0,
    'cutback_from_x': 85.0,
    # 0.5.6 (B-58): in possession, forwards hold fwd_line_gap m short of the opponents' offside line (attacking mids am_line_gap), at most
    # fwd_line_max_ahead m ahead of the ball, rather than a fixed distance from the ball (0 = off).
    'fwd_line_gap': 5.0,
    'am_line_gap': 8.0,
    'fwd_line_max_ahead': 35.0,
    'fwd_line_k': 0.5,           # how far of the way from his usual place to that spot he goes (1 = all of it)
    # 0.5.6 (B-58): runs in behind. A forward within run_window m of the line starts one at run_rate x the 0.5.5 rate, times run_closed
    # when the man on the ball is closed down (an opponent within open_ball_dist), so runs are timed to a pass that can be played.
    'run_window': 10.0,
    'run_rate': 0.5,             # (330 matches, 3 Dec: 0.5 v 1.0 flagged 54.5% v 57.3%, stronger side wins 55% v 48%)
    'run_closed': 1.0,
    # 0.5.8 (B-56): the defence caught out (Match._defence_unset): fewer than unset_margin more of us goal-side of the ball than they
    # have outfield players level with it or ahead. Used by recovery runs and tactical fouls.
    'unset_margin': 2.0,
    # 0.5.8 (B-56, B-57): recovery runs (Match._update_targets). On a break the players caught upfield sprint back into the shooting lane.
    'recover_on': 0.0,           # 1 = on
    'recover_range': 60.0,       # ...with their carrier within this many metres of our goal line
    'recover_reach': 35.0,       # a player this far from the carrier or nearer makes the run
    'recover_depth': 9.0,        # metres goal-side of the carrier, in the lane to the goal centre, he runs to (less near the goal)
    'recover_gap': 0.0,          # an outnumbered back line keeps at least this many metres goal-side of the carrier (0 = holds its line)
    # 0.5.8 (B-56): tactical fouls (Match._duel_update). On a break, a defender within 1.6 m of the carrier pulls him down at tac_foul
    # per second x (0.5 + aggression), with the carrier between tac_foul_min_x and tac_foul_max_x metres from the defender's goal line.
    # Booked tac_foul_yellow of the time; a man already booked does it tac_foul_booked as often. 0 = off.
    'tac_foul': 0.0,
    'tac_foul_speed': 4.0,       # ...only with the carrier running at our goal faster than this (m/s): a break, not a build-up
    'tac_foul_margin': 1.0,      # ...and our defence level or outnumbered (Match._defence_unset under this)
    'tac_foul_min_x': 30.0,
    'tac_foul_max_x': 80.0,
    'tac_foul_yellow': 0.45,
    'tac_foul_booked': 0.15,
    # 0.5.8 (B-56): out of possession the midfield line stays mid_goalside m goal-side of the ball (attacking mids am_goalside), but at
    # least 4 m above the line behind it (tactics.shape_target). None = off (the 0.5.5 shape).
    'mid_goalside': None,
    'am_goalside': -4.0,         # negative: attacking mids may stay up to 4 m past the ball, to press it
    # 0.5.7 (S-54): a ground pass's chance of getting through the opponents near the lane is their combined chance raised to this power
    # (decisions; 1 = the 0.5.5 product, which treated each opponent as an independent chance and rated passes into a crowd far too low).
    'pass_clear_gamma': 1.0,
    'pass_cal': 0.0,             # 0.5.7 (S-54): blend a pass's read toward its measured arrival rate (decisions.PASS_CAL); 0 = off, 1 = all
    # Joint tune (B-56, B-58, S-54). tactic_span: a slider at 0 or 1 acts as 0.5 -/+ 0.5 x this, for all five sliders (1 = the full range).
    # All-out against passive settings decided shots far more than the players did (TUR 28 shots a match, CFC 6 to 9).
    'tactic_span': 0.75,   # 0.6.0: was 0.65, before the sliders themselves were evened out
    'tactic_span_line': 1.0,     # line height keeps its full range (the user, 18 Dec 2026); None = same as tactic_span
    # restart_wait: x the wait before throw-ins, goal kicks, corners and free kicks (1 = 0.2.0's quick restarts). The ball was in play about
    # 80 of 97 minutes (real about 57), so every count per match (possessions, ball wins, passes cut out, shots) came out high.
    'restart_wait': 1.0,
    # ...and each kind's own multiplier on top (1 = off). Opta averages, Premier League 2025-26 to 2026-27: throw-in 15 to 18 s, goal kick 28 to
    # 30, corner 34 to 36, free kick about 33; the engine's are 9, 12, 19 and 18 (22 Dec 2026). These match them; on, and shown in full (the user, 22 Dec 2026).
    'wait_throw_in': 2.1,
    'wait_goal_kick': 2.3,
    'wait_corner': 1.8,
    'wait_free_kick': 1.5,
    'wait_free_kick_near': 2.2,   # within 35 m of the goal attacked
    # 0.5.6 (manager survey, 10 Dec 2026): past the last defender a player runs at goal rather than playing it back (decisions._clear_run_value).
    'clear_run': 0.0,            # x the worth of the shot at the end of the run (0 = off)
    'clear_run_p': 0.15,         # ...only if he has at least this chance of getting there before the quickest chaser
    'clear_run_speed': 0.81,     # ...and he runs with the ball at this share of his top speed (pros lose 13-19% over the first 5 m with the ball)
    'clear_run_skill': 0.08,     # ...plus this x his dribbling
    'clear_run_x': 55.0,         # only with the ball beyond this many metres from his own goal line
}
