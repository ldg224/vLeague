// B-64, S-49: where the ball sits at a penalty, corner, free kick or kick-off, from the moment it is taken (t) until it is kicked (end). The match file
// has it at the taker's feet, up to half a metre off the spot. A corner is taken from the quarter circle: the point of the arc facing the pitch.
export const OFF_SPOT = 0.2;   // seconds the ball takes to join its path in the file once kicked
const PLACED = new Set(['penalty', 'corner', 'free_kick', 'kickoff']), KICKS = new Set(['pass', 'shot', 'clearance']), CORNER_ON_ARC = Math.SQRT1_2;
// Where the ball is placed for a restart taken at (x, y).
export const placedAt = e => (e.type === 'corner' ? { x: e.x < 52.5 ? CORNER_ON_ARC : 105 - CORNER_ON_ARC, y: e.y < 34 ? CORNER_ON_ARC : 68 - CORNER_ON_ARC } : { x: e.x, y: e.y });
export function restartSpots(d) {
  const out = [];
  const ev = d.events || [];
  ev.forEach((e, i) => {
    if (!PLACED.has(e.type) || e.x == null) return;
    let kick = null;
    for (let j = i + 1; j < ev.length && ev[j].t < e.t + 12; j++) {
      const n = ev[j];
      if (KICKS.has(n.type) && n.player === e.player) { kick = n; break; }
      if (n.type !== 'control' || n.player !== e.player) break;   // something else came first (he ran on with it): not held on the spot
    }
    if (!kick) return;
    out.push({ t: e.t, end: kick.t, ...placedAt(e) });
  });
  return out;
}
