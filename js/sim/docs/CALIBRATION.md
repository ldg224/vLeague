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
