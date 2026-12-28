// Live match ratings (FU-05): every player's rating as it stands at match second `t`, worked out from the match file's events.
// It is the engine's own rating formula (js/sim/hcl_sim/rating.py, B-60: its notes say where it comes from) run on the events up to `t`, so at full time it
// gives the same numbers as the file's `stats.players[id].rating`. KEEP THE TWO IN STEP.
//   ratingsAt(data, t) -> { [player id]: rating 3.0..10.0 }
// The match result in the formula (+0.1 for a win, -0.1 for a loss) and a clean sheet are as they stand at `t`.
import { FORMATIONS, positionPenalty } from './pitch.js';

// Calibration, as in rating.py (same names there).
const BASE = 6.5, LOW = 3.0, HIGH = 10.0, UP = 6.0, DOWN = 3.2, ERROR_WINDOW = 10.0, BIG_CHANCE = 0.3, PEN_ON_TARGET = 0.83;
const NORM = { GK: 0.27, DEF: 0.32, MID: 0.91, FWD: 1.20 };
const GOAL = { GK: 1.3, DEF: 1.3, MID: 1.2, FWD: 1.1 }, PEN_GOAL = 0.7, BAD_PASS = -0.018;
const WEIGHTS = {
  assists: 0.7, own: -0.9, yellow: -0.25, red: -1.3,
  xg: 0.25, sot: 0.1, off_target: -0.04, big_missed: -0.25, pen_missed: -0.7, pen_won: 0.3,
  xa: 0.4, key: 0.08, big_created: 0.15, done: 0.005, prog: 0.04, box: 0.06, dribbles: 0.1, fouled: 0.04,
  tackles: 0.1, inter: 0.06, blocks: 0.08, clear: 0.03, aerials: 0.05, recov: 0.02,
  beaten: -0.08, miscontrols: -0.05, fouls: -0.05, offsides: -0.04, pen_conceded: -0.5, err_shot: -0.25, err_goal: -0.6,
};
const shape = r => { const z = r - BASE; return BASE + (z > 0 ? UP * (1 - Math.exp(-z / UP)) : -DOWN * (1 - Math.exp(z / DOWN))); };
const blank = () => ({ goals: 0, own: 0, assists: 0, key: 0, xa: 0, xg: 0, sot: 0, passes: 0, done: 0, tackles: 0, inter: 0, clear: 0, blocks: 0,
  dribbles: 0, beaten: 0, aerials: 0, miscontrols: 0, fouls: 0, offsides: 0, yellow: 0, red: 0, saves: 0, conceded: 0, xgot_faced: 0,
  pen_missed: 0, pen_won: 0, pen_conceded: 0, err_shot: 0, err_goal: 0,
  pen_goals: 0, off_target: 0, big_missed: 0, big_created: 0, prog: 0, box: 0, recov: 0, fouled: 0, own_conceded: 0 });

// The chance that a shot on target goes in, from its xG.
const onTargetGoal = (xg, pen) => pen ? PEN_ON_TARGET : 1 / (1 + Math.exp(-(1.621 + 1.180 * Math.log(Math.max(xg || 0, 0.01)))));

// [progressive, into the box] for a completed pass (Wyscout's rule: 30 m nearer goal in your own half, 15 m across halfway, 10 m in theirs).
function passGain(e, right) {
  if (e.x == null || e.end_x == null || e.end_y == null || e.restart === 'goal_kick') return [false, false];
  const a = right ? e.x : 105 - e.x, b = right ? e.end_x : 105 - e.end_x;
  return [b - a >= (b < 52.5 ? 30 : a < 52.5 ? 15 : 10), a < 88.5 && b >= 88.5 && Math.abs(e.end_y - 34) < 20.15];
}

// When each player left (sent off or taken off) and came on.
function times(data) {
  const left = {}, came = {};
  for (const e of data.events) {
    if (e.type === 'card' && e.card !== 'yellow') left[e.player] = e.t;
    if (e.type === 'substitution') { left[e.off] = e.t; came[e.player] = e.t; }
  }
  return { left, came };
}

export function tallies(data, t = Infinity) {
  const home = data.teams.home.code, S = {}, team = {}, gk = {};
  for (const p of data.players) { S[p.id] = blank(); team[p.id] = p.team; gk[p.id] = p.slot === 'GK'; }
  const { left, came } = times(data);
  const onPitch = (id, at) => (came[id] ?? 0) <= at && at <= (left[id] ?? Infinity);
  const attacksRight = (code, at) => {
    const per = data.periods.filter(p => p.start_t <= at + 1e-6), p = per.length ? per[per.length - 1] : data.periods[0];
    const right = !p || p.home_attacks === 'right';
    return code === home ? right : !right;
  };
  const losses = [], errByShot = {}, score = [0, 0];
  for (const e of data.events) {
    if (e.t > t) break;
    const s = S[e.player];
    switch (e.type) {
      case 'pass':
        if (s) { s.passes++;
          if (e.outcome === 'complete') { const [prog, box] = passGain(e, attacksRight(e.team, e.t)); s.done++; s.prog += prog; s.box += box; }
          else if (e.outcome === 'intercepted') losses.push(e);
        }
        break;
      case 'shot': {
        const pen = e.subtype === 'penalty', big = !pen && (e.xg || 0) >= BIG_CHANCE, missed = e.outcome !== 'goal' && e.outcome != null;
        if (s) {
          if (e.outcome === 'goal' || e.outcome === 'saved') s.sot++;
          if (e.outcome === 'off_target') s.off_target++;
          if (big && missed) s.big_missed++;
          if (pen && e.outcome === 'goal') s.pen_goals++;
          if (!pen) s.xg += e.xg || 0;
          if (pen && missed) s.pen_missed++;
        }
        const a = S[e.assist_candidate];
        if (a) { a.key++; a.xa += e.xg || 0; a.big_created += big; }
        if (e.outcome === 'goal' || e.outcome === 'saved') for (const q in S) if (gk[q] && team[q] !== e.team && onPitch(q, e.t)) S[q].xgot_faced += onTargetGoal(e.xg, pen);
        for (let i = losses.length - 1; i >= 0; i--) {
          const L = losses[i];
          if (e.t - L.t > ERROR_WINDOW) break;
          if (L.team !== e.team && (e.poss || 0) - (L.poss || 0) <= 1 && S[L.player]) { S[L.player].err_shot++; errByShot[e.id] = L.player; losses.splice(i, 1); break; }
        }
        break;
      }
      case 'goal':
        if (e.own_goal) { if (S[e.scorer]) S[e.scorer].own++; } else if (S[e.scorer]) S[e.scorer].goals++;
        if (S[e.assist]) S[e.assist].assists++;
        score[e.team === home ? 0 : 1]++;
        for (const q in S) if (team[q] !== e.team && onPitch(q, e.t)) { S[q].conceded++; if (e.own_goal) S[q].own_conceded++; }
        if (e.shot in errByShot) S[errByShot[e.shot]].err_goal++;
        break;
      case 'control': if (s && e.how === 'interception') s.inter++; else if (s && e.how === 'recovery') s.recov++; break;
      case 'tackle': if (s && e.won) s.tackles++; break;
      case 'take_on': if (s) { s.dribbles++; if (S[e.opponent]) S[e.opponent].beaten++; } break;
      case 'clearance': if (s) s.clear++; break;
      case 'block': if (s) s.blocks++; break;
      case 'aerial_duel': if (s) s.aerials++; break;
      case 'foul': if (s) { s.fouls++; if (S[e.on]) S[e.on].fouled++; if (e.penalty) { s.pen_conceded++; if (S[e.on]) S[e.on].pen_won++; } } break;
      case 'card': if (s) { if (e.card === 'yellow') s.yellow++; else s.red++; } break;
      case 'offside': if (s) s.offsides++; break;
      case 'miscontrol': if (s) { s.miscontrols++; losses.push(e); } break;
      case 'save': if (s) s.saves++; break;
      default: break;
    }
    // keep only losses in the loser's own half
    if (losses.length && losses[losses.length - 1] === e && e.x != null && (e.x > 52.5) === attacksRight(e.team, e.t)) losses.pop();
  }
  return { S, score };
}

function raw(s, pos, isGk, isDef, frac, mine, theirs, clean) {
  let r = BASE + (GOAL[pos] ?? 1.1) * (s.goals - s.pen_goals) + PEN_GOAL * s.pen_goals + BAD_PASS * (s.passes - s.done);
  for (const k in WEIGHTS) r += WEIGHTS[k] * s[k];
  if (isGk) r += 0.12 * s.saves + 0.6 * (s.xgot_faced - (s.conceded - s.own_conceded)) - 0.1 * s.conceded + 0.35 * clean;
  else if (isDef) r += -0.1 * s.conceded + 0.3 * clean;
  r -= (NORM[pos] ?? NORM.MID) * frac;
  return r + (mine > theirs ? 0.1 : mine < theirs ? -0.1 : 0);
}

const matchEnd = data => Math.max(...data.periods.map(p => p.end_t || 0), data.events.length ? data.events[data.events.length - 1].t : 0);

export function ratingsAt(data, t = Infinity) {
  const { S, score } = tallies(data, t), end = matchEnd(data), at = Math.min(t, end);
  const { left, came } = times(data), full = data.periods.length > 2 ? 4 / 3 : 1;   // 120 minutes after extra time (S-52)
  const home = data.teams.home, out = {};
  for (const p of data.players) {
    const side = p.team === home.code ? 0 : 1, formation = (side === 0 ? home : data.teams.away).formation;
    const want = FORMATIONS[formation]?.[p.slot]?.want, isGk = p.slot === 'GK', isDef = want === 'DEF', s = S[p.id];
    const on = Math.min(at, left[p.id] ?? Infinity) - (came[p.id] ?? 0);   // his own minutes: sent off or a substitute
    const frac = Math.min(1, Math.max(0, on) / (end + 1e-9)) * full;
    const clean = s.conceded === 0 && (isGk || isDef) ? frac : 0;
    const r = raw(s, want ?? p.position, isGk, isDef, frac, score[side], score[1 - side], clean);
    out[p.id] = Math.round(Math.min(HIGH, Math.max(LOW, shape(r) - positionPenalty(want, p.position))) * 10) / 10;
  }
  return out;
}
