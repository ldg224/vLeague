# Calibration

`python -m hcl_sim calibrate --matches 44` simulates a batch of matches between the league's
teams and compares the averages with typical top-flight 11-a-side figures. It is a
realism check, not a target every match must hit; individual matches vary a lot, like
real ones.

## Latest run (engine 0.1.0, 44 matches, all passed validation)

Per team per match unless noted.

| Statistic | Simulator | Real range | |
|---|---|---|---|
| Goals per match (both teams) | 3.16 | 2.2 - 3.3 | ok |
| Shots | 11.5 | 9 - 16 | ok |
| Shots on target | 5.5 | 3 - 6.5 | ok |
| Conversion % | 13.7 | 8 - 14 | ok |
| xG | 1.56 | 1.0 - 1.8 | ok |
| Passes | 398 | 300 - 600 | ok |
| Pass accuracy % | 72.6 | 72 - 88 | ok |
| Tackles | 24.0 | 12 - 24 | ok (upper edge) |
| Fouls | 9.9 | 8 - 14 | ok |
| Yellow cards | 2.1 | 1.0 - 2.5 | ok |
| Saves | 4.1 | 2 - 4.5 | ok |
| Ball in play (minutes per match) | 63.0 | 55 - 64 * | ok |
| Distance per outfield player (km) | 10.9 | 9 - 12 | ok |
| Offsides | 5.0 | 1 - 3 | high |
| Corners | 2.2 | 3.5 - 7 | low |
| Interceptions | 27 | 6 - 16 ** | high |

\* Real matches lose several minutes to substitutions and injuries; HCL has no
substitutes, so the target is a little higher than the real-world 52-62.

\** The simulator counts every time an opponent takes control of a moving pass. Data
providers count only clear "reads" of a pass, so this will always read higher.

Scorelines were varied and realistic (most common: 2-1, 0-1, 2-0, 1-1, 4-0, 0-0), and team
strength followed the player ratings (SKS and FC Turtle strongest; Lads United, who have
only 10 players on the roster, weakest).

## Engine 0.2.0: less waiting, no 20-second dribbles (vLeague 0.37)

Same four seeded matches (seeds 1 to 4, random 4 to 8 ratings), before and after. "Held" is one player's unbroken time on the ball.

| Measure (per match) | 0.1.0 | 0.2.0 |
|---|---|---|
| Ball in play | 61% | 74% |
| Average stoppage (ball dead) | 22 s | 12 s |
| Longest time one player kept the ball | 16 s | 9 s |
| Spells of more than 8 s on the ball | 27.5 | 2.5 |
| Offsides called | 9 | 5 |
| Passes | 677 | 960 |
| Shots | 23 | 27 |
| Tackles | 48 | 45 |

What changed:

* **Restarts are quicker.** Throw-ins 4 to 9 s (was 8 to 17), goal kicks 8 to 16 (14 to 28), corners 14 to 24 (24 to 40), free kicks 12 to 26 (18 to 40),
  offside free kicks 8 to 15 (12 to 24), penalties 30 to 50 (60 to 100), the kick-off after a goal 35 to 55 (50 to 80), and the wait for players to get into
  position is capped at 8 s (12). Real matches have the ball in play about 60 to 65% of the time; this is a little busier on purpose, so a watched or live
  match has fewer dull stretches.
* **Time on the ball counts.** After 2 s with the ball, holding it or dribbling loses a little utility every extra second (`carry_free_seconds`,
  `carry_urgency`), so a carrier looks for a pass or a shot instead of walking the ball around for 20 seconds.
* **Offsides.** A passer who sees his receiver is already offside as he is about to strike the ball holds it and looks again (vision decides how often he
  notices), and the players who misjudge the line do so less. Most offside calls were the intended receiver of a long or through ball.
* **Tackles** are attempted a little less often (0.09 to 0.075 a second in range) so the busier match doesn't pile up tackles.

All matches still pass the validator (no teleporting, speeds and ball speed within limits).

## Shot height and long shots (vLeague 1.16.2)

96 seeded matches on a synthetic league, footed shots that reach the goal line (the engine's predicted crossing, which includes balls over the bar; the replay frames lose those once the ball goes dead):

| Measure | Result | Real range |
|---|---|---|
| Goals per match (both teams) | 3.33 (se 0.18) | 2.2 - 3.3 (upper edge; xG is 3.16, as in the first calibration) |
| Shots per match | 26.7 | 18 - 32 |
| On target | 36% | 30 - 40% |
| Conversion | 10.8% | 8 - 14% |
| Woodwork per match | 0.68 | 0.5 - 0.7 |
| Over the bar / in frame / wide | 17% / 34% / 49% | |

What changed: shots are aimed low, at keeper height or at the top corner (better finishers go high more often, and miss more when they do), `shot_error_height` 0.7 to 0.3 with `shot_error_height_long` adding up to 0.5 for shots from 12 to 32 m (long shots balloon over the bar), `shot_error_base` 5.0 to 5.5. Before, goals were almost all low; now they land across the frame. All matches pass the validator and the engine tests.

## Engine 0.5.3: corners, game state and blocks (S-40, 1 Dec 2026)

Real league squads, 176 matches on each of two seed sets (59000 and 61000; `Plans/vLeague/tools/engine/run_batch.py`),
0.5.2 against 0.5.3 on the same seeds. Per team per match unless noted.

| Measure | 0.5.2 | 0.5.3 | Real |
|---|---|---|---|
| Corners that end in a goal (before the defence has it, 12 s) | 4.7% / 4.5% | 3.3% / 3.2% | about 3% |
| xG per corner | 0.050 / 0.047 | 0.033 / 0.033 | about 0.03 |
| Possession when trailing, from minute 75 | 50% / 48% | 59% / 60% | 55-65% |
| Shots blocked | 33% / 33% | 26% / 25% | 22-30% |
| Through-on-goal spells | 3.6 / 3.8 | 3.5 / 3.9 | 1-2.5 (estimate) |
| Goals per match (both teams) | 2.58 / 2.54 | 2.79 / 2.74 | 2.6-3.3 |
| xG | 1.44 / 1.47 | 1.36 / 1.35 | 1.3-1.65 |
| Goals / xG | 0.90 / 0.86 | 1.02 / 1.01 | 0.9-1.1 |
| Draws | 28% / 33% | 22% / 27% | 21-28% |
| Stronger XI (by 0.25) wins / loses | 47-26% / 53-16% | 60-18% / 52-23% | 50-65 / 15-27% |
| Trailing / leading shot rate from minute 75 | 1.54 / 1.44 | 1.44 / 1.44 | 1.4-2.5 |

What changed (all in `TUNING` or `models.MOOD_PROTECT`; setting each new knob to its "off" value gives 0.5.2 back):

* **Corners (`corner_hold`, `corner_def_bonus`).** While a corner was in the air the defenders went straight back toward their
  open-play shape, so about a third of the attackers who met it had nobody within 3 m, and headers straight from a corner scored
  42%. Now each defender keeps his set-piece job until someone touches the ball: a metre goal-side of the man he was marking, or in
  his zone (`Match._corner_job`). A set defence also wins a challenge a little more often than against an open-play cross.
* **Headers (`header_turn_err`).** A header is aimed by turning the ball coming in, like a volley (S-40, 30 Nov): turning a corner or
  a square cross toward goal adds error. Free headers scored about 1.3-1.4 times their xG; now about 0.8-1.0.
* **Game state (`MOOD_PROTECT`, `protect_shot`, `chase_shot`).** Protecting a lead used the chasing pushes mirrored, so a team ahead
  slowed down and kept the ball, and the side chasing the game had less of it. Now a team ahead late on drops off, stops pressing and
  gets the ball forward early, and takes only the better shots; the chasing side has a go a little more (`chase_shot` 1.0 to 1.3).
* **Blocks (`shot_block_base`, was a fixed 0.55, now 0.34).** A defender a shot reaches blocks it less often (plus 0.3 x marking).

Through-on-goal spells are unchanged: most come from through balls (about 40%) and loose balls (about 20%). Tracking runners harder
and narrowing the back line (`track_run_weight` 1.25, `def_compact` 0.6, `def_danger_range` 42) did not move it (3.5 a team).

## Engine 0.5.4 off-ball: shape and tactics (S-40, 1 Dec 2026)

Real league squads, two seed sets (1000 and 7000) of the same 176-match batch; 0.5.3 against 0.5.4 off-ball on the matches both runs
finished before the time limit (59 and 65 matches; the runs were cut short, so these are noisier than usual). Shape measures from the
frames (`offb/tools/shape.py` in the engine temp folder; 24 matches, seed 1000), out of possession, per team per match.

| Measure | 0.5.3 | 0.5.4 | Real |
|---|---|---|---|
| Back-line height (m from own goal), line height setting 0 / 0.5 / 1 | 39.8 / 40.3 / 42.4 | 33.9 / 39.8 / 45.3 | clearly apart (low block ~30-35, high line ~45) |
| Back line: depth spread front to back (m), share of time over 8 m | 5.3, 25% | 5.6-5.8, 26% | about 3-6 (estimate) |
| PPDA | 11.5 / 11.1 | 10.4 / 9.8 | 8-15 |
| Shots | 13.3 / 13.6 | 14.6 / 15.5 | 11.5-14 |
| xG | 1.32 / 1.30 | 1.34 / 1.41 | 1.3-1.65 |
| Goals per match | 2.64 / 2.95 | 2.42 / 2.91 | 2.6-3.3 |
| Offsides | 1.54 / 1.76 | 2.36 / 2.15 | 1.5-2.2 |
| Through-on-goal spells | 3.5 / 3.5 | 3.5 / 3.4 | 1-2.5 (estimate) |
| Draws | 31% / 35% | 27% / 38% | 21-28% |
| Possession when trailing (from 75') | 58% / 62% | 59% / 58% | 55-65% |

What changed (new `TUNING` block "Engine 0.5.4 off-ball (S-40)"; each knob's off value is in its comment):

* **Line height reaches the pitch (`lh_span_out`, `lh_span_in`, `lh_cap_span`).** The setting moved the block only 8 m (10 m in
  possession) from 0 to 1, and the line's highest point was the same for everyone, so on average a high line stood 2.6 m higher than a
  deep one. Now 18 m / 16 m with the cap moving too: about 11 m apart on average. A setting of 0.5 stands where it did.
* **The back line holds its depth (`line_hold_drop`, `line_hold_step`).** Marking a man near his zone moves a defender across freely
  but only 1.5 m deeper / 2.5 m higher than the line, unless he is tracking a runner in behind.
* **Each player shifts on his own timing (`shape_lag_def`, `shape_lag_other`).** His place in the shape follows the ball with his own
  lag (back line 0.25-0.7 s, others 0.4-1.6 s, shorter for better positioning), so the team shifts over a second or three.
* **Open ball, the line drops (`open_ball_dist`, `open_ball_drop`).** When their carrier has nobody within 5 m and is within 40 m of
  our line, the back line drops 4 m; when he is closed down it steps back up. On 24 matches this took back most of the extra xG and
  shots the wider line-height range gave (xG 1.51 -> 1.24, shots 15.7 -> 14.3).

Still open: shots are about 1.5 a team above the real range and offsides at the top of it (from the wider line-height range: deep lines
concede more shots, high lines more offsides); the back line's depth spread did not tighten measurably (the spread comes mostly from the
presser, the second man and runner tracking, not from marking), and through-on-goal spells are unchanged.

## Engine 0.5.5 duels: stand-offs, clearances, offsides (1 Dec 2026)

Real league squads, 220 matches (seeds 52000 and 53000, 110 each), 0.5.4 against 0.5.5. Stand-offs measured on 11 matches each
(carrier and nearest opponent within 1.6 m, both under 1.5 m/s for 0.6 s or more).

| Measure (per team per match) | 0.5.4 | 0.5.5 | Real |
|---|---|---|---|
| Standing stand-offs (both still 0.6 s+) | 53, median 2.6 s | 24, median 1.6 s | rare |
| Clearances: mean, matches with a team under 7 | 19.3, 15.5% | 22.0, 7.3% | 15-24, ~3% |
| Offsides: mean, matches with a team over 6 | 2.34, 10.0% | 2.20, 10.0% | 1.5-2.2 |
| Possessions / won in open play | 137 / 92 | 136 / 90 | 90-125 / 45-70 |
| Pass completion | 82.1% | 82.2% | 79-85% |
| Tackles / fouls | 20.6 / 10.1 | 16.6 / 8.5 | |
| Goals per match, draws | 2.90, 28.6% | 2.87, 22.3% | 2.6-3.3, 21-28% |
| Stronger side wins / loses | 43.1% / 27.9% | 45.6% / 31.9% | 50-65% / 15-27% |
| Matches flagged by realism.py | 55.5% | 51.4% | 5-8% |

What changed (new `TUNING` block "Engine 0.5.5 duels (realism)"; each knob's off value is in its comment):

* **Shield turn (`duel_r`, `shield_turn`, `shield_step`, `duel_rethink`, `duel_hold_penalty`).** A carrier with an opponent within
  1.6 m who keeps the ball turns away and carries it 3 m from his man instead of standing on it, looks again after 0.15-0.3 s, and
  keeping it is worth a little less, so he lays it off sooner.
* **Offside recovery (`offside_recover`).** An attacker's lag in the shape never carries him past the line he means to hold, and one
  caught on or past it runs back onside.
* **Contested headers are cleared (`header_pass_free_r`)** and `clear_out_pressure` 0.8 -> 0.7: the clearance low tail.
* Tried and left off: the presser jockeying 1.8 m goal-side and tackling from 2.2 m (`jockey_dist`, `tackle_reach`). It cut
  possessions to 124 but clearances fell to 14 a team (46% of matches had a team under 7) and passing went over 85%.

Still open: turnovers (possessions, ball won in open play, interceptions) are barely moved; matches with a team over 6 offsides are
unchanged at 10%; clearances-high rose from 7.7% to 10.9% of matches; the stronger side losing went 27.9% -> 31.9% (within noise).

## Known gaps / next tuning targets

* **Offsides a little high, corners a little low.** Both are tuned by players' timing and
  by how deflections and clearances behave near the goal line.
* **Star players dominate shooting.** The best forward can take a large share of a
  team's shots; real teams spread chances more.

## Knobs

All tuning values are in `hcl_sim/config.py` (`TUNING`) with comments. The main ones:

| Knob | Affects |
|---|---|
| `pass_error_*`, `loft_error` | pass accuracy |
| `shot_error_*`, `gk_save_base`, `gk_reaction` | shots on target, conversion, saves |
| `shot_appetite` | how often players shoot |
| `decision_temperature*` | how often players make the "wrong" choice |
| `tackle_rate`, `tackle_base_success`, `foul_base`, `yellow_on_foul` | duels, fouls, cards |
| `first_touch_base` | how often players control the ball cleanly |
