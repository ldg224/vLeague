// Full-match "broadcast" view: the whole match drawn like the highlights (3D camera, stands,
// referee, score bug and clock, goal banners, card graphics, half-time and full-time scorelines,
// goal and chance replays, REF CAM), for watching live or after full time.
//
//   const r = new BroadcastRenderer(data, { season, fixture, assets, scale });
//   r.frame(tSim)  -> canvas (W*scale × H*scale), for any sim time in [r.t0, r.t1]
//
// frame(tSim) is a pure function of tSim: the camera path and the "director" (which shot is on
// air when) are worked out once for the whole match, so seeking, live jumps and fast exports all
// show exactly the same picture. The director only ever cuts away after something has happened
// (celebrations, REF CAM, replays in the next stoppage), so live viewers never get a spoiler.
// `markers` lists goals, cards, half-time and full-time for a seek bar.

import { HighlightsRenderer, RED_AT, SECOND_EXTRA, W, H, makeCam, makeCamAt, RIG, lerpCam, clamp, lerp, easeOut, easeInOut, seg01, lastName, LIME, DARK } from './highlights.js';
import { drawShow } from './matchday-show.js';
import { drawVar } from './var-show.js';
import { ratingsAt } from '../live-rating.js';   // S-45

const REF_DT = 0.2;        // referee path sample step (sim seconds)
const CAM_DT = 0.1;        // camera path sample step
const BANNER_HOLD = 5.4;   // goal banner stays up this long (then slides away over 0.5s)
const CARD_SHOW = 3.4;     // card caption length
const VAR_DECISION = 4;    // the VAR decision stays up this long
const WIPE = 0.3;          // half-length of the replay wipe
const REPLAY_RATE = 1;     // replays run at real time (no slow motion)

// Keep the ball inside this box around the camera target (metres at the widest zoom): the
// broadcast view never loses the ball, however fast play (or the playback) moves.
const KEEP_PX = 70, KEEP_WIDEST = 70, BUG_RIGHT = 680, BUG_BOTTOM = 240;   // B-40: the score box with the added-time board and possession panel under it (top left, x 60-620, down to about y 210): the ball keeps clear of it   // B-40: the closest the live ball comes to the picture's sides and bottom, and to its top (under the score box), in px at 1920 x 1080

export class BroadcastRenderer extends HighlightsRenderer {
  constructor(data, opts = {}) {
    super(data, opts);
    const P = data.periods, frames = data.frames.data;
    this.t0 = P[0].start_t;
    this.t1 = Math.min(P[P.length - 1].end_t ?? Infinity, frames[frames.length - 1][0] / 10);
    this.duration = this.t1 - this.t0;
    this.half2 = P[1]?.start_t ?? Infinity;
    this.fouls = data.events.filter(e => e.type === 'foul');
    this.buildReferee();
    this.buildCamera();
    this.buildDirector();
    this.buildPossession();
    this.markers = [
      ...this.goals.map(g => ({ t: g.t, type: 'goal', team: g.team, label: `${g.minute}' ${this.names[g.scorer] || ''}${g.own_goal ? ' (OG)' : ''}` })),
      // a second yellow is one mark, not the first yellow as well
      ...this.cards.filter(k => !(k.colour === 'yellow' && !k.second && this.cards.some(o => o.second && o.e.player === k.e.player))).map(k => ({ t: k.e.t, type: 'card', team: k.e.team, card: k.second ? 'second_yellow' : k.colour, label: `${k.e.minute}' ${k.second ? 'Second yellow, red' : k.colour === 'yellow' ? 'Yellow' : 'Red'} card: ${this.names[k.e.player] || ''}` })),
      ...(P.length > 1 ? [{ t: P[0].end_t, type: 'ht', label: 'Half-time' }] : []),
      { t: this.t1, type: 'ft', label: data.result.pens ? `Full-time: ${data.result.pens.home}-${data.result.pens.away} on penalties` : data.result.extra_time ? 'Full-time, after extra time' : 'Full-time' },
    ].sort((a, b) => a.t - b.t);
  }

  // ------------------------------------------------ referee
  // The referee isn't in the match data: simulate him once for the whole match. He shadows play
  // 10-15 m away, sprints to fouls, and shows cards once he reaches the players (as in the highlights).
  buildReferee() {
    const n = Math.ceil((this.t1 - this.t0) / REF_DT) + 1, xs = new Float32Array(n), ys = new Float32Array(n);
    const ideal = b => [b[0] + (b[0] > 52.5 ? -11 : 11), b[1] + (b[1] < 34 ? 10 : -10)];
    // At a penalty he stands wide of the box, off the line of players at its edge, and watches from there (B-27).
    const pens = this.d.events.filter(e => e.type === 'shot' && e.subtype === 'penalty').map(e => {
      const foul = [...this.fouls].reverse().find(f => f.penalty && f.t <= e.t), goalX = (e.x ?? this.fr.ball(e.t)[0]) > 52.5 ? 105 : 0;
      return { from: (foul ? foul.t : e.t - 30) + 6, to: e.t + 4, tx: goalX + (goalX ? -13 : 13), kick: e };
    });
    const cardFouls = new Set(this.d.events.filter(e => e.type === 'card').flatMap(e => this.fouls.filter(f => f.player === e.player && e.t >= f.t && e.t - f.t < 3)));
    const carded = f => cardFouls.has(f);
    let [rx, ry] = ideal(this.fr.ball(this.t0)), vx = 0, vy = 0, fi = 0;
    const SUB = 2, dt = REF_DT / SUB;
    for (let i = 0; i < n; i++) {
      for (let s = 0; s < SUB; s++) {
        const t = this.t0 + (i - 1) * REF_DT + (s + 1) * dt;
        while (fi < this.fouls.length && this.fouls[fi].t + (carded(this.fouls[fi]) ? 12 : 6) <= t) fi++;
        const f = fi < this.fouls.length && this.fouls[fi].t <= t ? this.fouls[fi] : null;
        let [tx, ty] = ideal(this.fr.ball(t)), vmax = 5.5;
        if (f) {
          // B-29: for a card he goes to the player who earned it (who may have walked away), not to where the foul was.
          const who = carded(f) ? this.playerAt(f.player, t) : null, [fx, fy] = who || [f.x, f.y];
          tx = fx + 1.6; ty = fy + (fy < 34 ? 1.4 : -1.4); vmax = 7.6;
        }
        else { const pn = pens.find(q => t >= q.from && t <= q.to); if (pn) { tx = pn.tx; ty = ry < 34 ? 7 : 61; } }
        const dx = tx - rx, dy = ty - ry, d = Math.hypot(dx, dy);
        const want = Math.min(vmax, Math.sqrt(2 * 4 * Math.max(0, d - 0.4)));
        let dvx = (d > 1e-6 ? dx / d * want : 0) - vx, dvy = (d > 1e-6 ? dy / d * want : 0) - vy;
        const dv = Math.hypot(dvx, dvy), lim = 5 * dt;
        if (dv > lim) { dvx *= lim / dv; dvy *= lim / dv; }
        vx += dvx; vy += dvy; rx = clamp(rx + vx * dt, -1, 106); ry = clamp(ry + vy * dt, -1, 69);
      }
      xs[i] = rx; ys[i] = ry;
    }
    this.ref = { xs, ys, n };
    // Fouled players go down for a few seconds.
    this.falls = this.fouls.map(f => {
      const idx = this.d.players.findIndex(p => p.id === f.on);
      if (idx < 0) return null;
      const pos = this.fr.at(f.t).players[idx], prev = this.fr.at(f.t - 0.3).players[idx];
      return { idx, t: f.t, until: f.t + 3.2, x: pos[0], y: pos[1], ang: Math.atan2(pos[1] - prev[1], pos[0] - prev[0]) || 0 };
    }).filter(Boolean);
    this.vars = this.d.events.filter(e => e.type === 'var' && e.end_t > e.t);   // VAR checks (9 Dec 2026)
    // Each card goes up once the referee reaches the players.
    this.cards = this.d.events.filter(e => e.type === 'card').map(e => {
      const f = [...this.fouls].reverse().find(f => f.player === e.player && f.t <= e.t + 0.01 && e.t - f.t < 3) || { t: e.t, x: e.x, y: e.y };
      let up = f.t + 1.5;
      for (let t = f.t; t < f.t + 8; t += 0.1) { const r = this.refPos(t), [px, py] = this.playerAt(e.player, t) || [f.x, f.y]; if (Math.hypot(r[0] - px, r[1] - py) < 3.5) { up = t + 0.6; break; } }
      return { t: Math.max(up, e.t), until: Math.max(up, e.t) + 3.8 + (e.card === 'second_yellow' ? SECOND_EXTRA : 0), colour: e.card === 'yellow' ? 'yellow' : 'red', second: e.card === 'second_yellow', player: e.player, e };
    });
  }
  refPos(t) {
    const { xs, ys, n } = this.ref, u = clamp((t - this.t0) / REF_DT, 0, n - 1), i = Math.floor(u), j = Math.min(i + 1, n - 1), k = u - i;
    return [xs[i] + (xs[j] - xs[i]) * k, ys[i] + (ys[j] - ys[i]) * k];
  }

  // ------------------------------------------------ main camera
  // Broadcast wide angle from the main stand: follows the ball, wide in midfield and tighter, leaning towards the goal, near the box,
  // then held so the ball stays well inside the frame. B-35: it only ever uses where the ball is now and has been, like a camera operator
  // following play. It used to aim 0.4 s ahead and smooth the path backwards in time as well as forwards, so the picture started moving
  // towards where the ball was about to go and could give away a goal or a ball going out before it happened.
  camTarget(t) {
    const b = this.fr.ball(t);
    const gx = b[0] > 52.5 ? 105 : 0, k = clamp(1 - Math.hypot(b[0] - gx, b[1] - 34) / 34, 0, 0.35);
    // B-33: the main camera is the gantry (RIG.gantry), panning and zooming from the halfway line; the third value is how many metres across the picture is
    // (36 in midfield, 29 near the box: the players the same size on screen as the old 50 to 40 m camera, B-06).
    return [clamp(lerp(b[0], gx, k), 12, 93), clamp(lerp(b[1], 34, k * 0.6), 14, 52), lerp(36, 29, k / 0.35)];
  }
  buildCamera() {
    const n = Math.ceil((this.t1 - this.t0) / CAM_DT) + 1, X = new Float32Array(n), Y = new Float32Array(n), D = new Float32Array(n);
    const tAt = i => this.t0 + i * CAM_DT;
    const smooth = (A, tau, dir) => {
      const a = 1 - Math.exp(-CAM_DT / tau);
      if (dir > 0) { for (let i = 1; i < n; i++) if (!this.cutBefore(i)) A[i] = lerp(A[i - 1], A[i], a); }
      else for (let i = n - 2; i >= 0; i--) if (!this.cutBefore(i + 1)) A[i] = lerp(A[i + 1], A[i], a);
    };
    this.camN = n; this.camHalf = Math.round((this.half2 - this.t0) / CAM_DT);
    for (let i = 0; i < n; i++) { const [x, y, d] = this.camTarget(tAt(i)); X[i] = x; Y[i] = y; D[i] = d; }
    smooth(X, 0.6, 1); smooth(Y, 0.9, 1); smooth(D, 1.4, 1);   // forwards only (B-35): a little quicker than before, as it no longer gets a head start
    // Keep the actual ball inside the picture. B-40: measured on the picture itself, in pixels, with the real gantry camera. It used to be a box in
    // metres around where the camera aims, but from the gantry the picture is narrower in metres near the near touchline than in midfield, so a fast long
    // ball or a switch could slip up to 150 px off the edge. Only where the ball is at that moment is used (no looking ahead, B-35).
    const live = i => this.fr.f[this.fr.idx(tAt(i))][5];   // ball dead (being placed for a restart): let the camera pan there smoothly
    const keep = (mx, mTop, mBot, bugR = BUG_RIGHT, bugB = BUG_BOTTOM) => { for (let i = 0; i < n; i++) if (live(i) || (i && live(i - 1))) this.keepBall(X, Y, D, i, tAt(i), mx, mTop, mBot, bugR, bugB); };   // (and the moment it goes out, so it can't slip off on the way)
    // B-33: held well inside the picture, then smoothed twice (so a pan starts and stops gently instead of jolting when the ball nears the edge), with a
    // last, tighter hold so the ball never leaves the picture.
    keep(460, 400, 340, 0, 0);   // B-40: starts the catch-up well before the edge, so it is gentle (the score box is left to the last hold: steering round it early made the camera jolt)
    smooth(X, 0.3, 1); smooth(Y, 0.3, 1); smooth(D, 0.4, 1);
    smooth(X, 0.15, 1); smooth(Y, 0.15, 1); smooth(D, 0.2, 1);
    keep(KEEP_PX, KEEP_PX, KEEP_PX);
    // Moments where the assistant referee must be in the picture (a flag up for offside, the sign for a throw-in, goal kick or corner): the camera
    // opens out and moves to a spot that holds the assistant, his flag and the place the play restarts, then eases back (1.18). Done last, so the smoothing
    // above can't water it down, and while the ball is dead (so it never fights the keep-the-ball-in-frame rule).
    for (const w of this.framings()) {
      for (let i = Math.max(0, Math.floor((w.from - this.t0) / CAM_DT)); i < n && tAt(i) < w.to; i++) {
        const ez = Math.min(2.2, (w.to - w.from) / 2.4);   // B-33: from the gantry these moves are longer, so they ease in and out over up to 2.2 s (was 1.2), not jolting
        const t = tAt(i), a = easeInOut(seg01(t, w.from, w.from + ez)) * (1 - easeInOut(seg01(t, w.to - ez, w.to)));
        X[i] = lerp(X[i], w.x, a); Y[i] = lerp(Y[i], w.y, a); D[i] = lerp(D[i], w.d, a);
      }
    }
    keep(KEEP_PX, KEEP_PX, KEEP_PX);   // B-40: a framing that runs on after the restart is taken still keeps the ball in the picture
    this.cam = { X, Y, D };
  }
  // B-40: moves the camera's aim at sample i just enough that the ball, where it is at time t, is at least mx px from the picture's sides, mTop from its
  // top (and clear of the score box) and mBot from its bottom: first by panning (a few Newton steps on the real projection, the aim kept over the pitch),
  // then, if that is not enough (a ball high over the far side, or going out over the goal line), by widening the shot, as an operator zooms out.
  keepBall(X, Y, D, i, t, mx, mTop, mBot, bugR, bugB) {
    const b = this.fr.ballState(t), z = b.z || 0;
    const off = () => {
      const p = RIG.gantry(X[i], Y[i], D[i]).p(b.x, b.y, z); if (!p) return null;
      // Under the score box the ball must stay lower: the bar rises gently from the box's right edge (no cliff for the camera to jolt over).
      const ramp = clamp((bugR - p[0]) / 200, 0, 1), top = Math.max(mTop, mTop + (bugB - mTop) * ramp * ramp * (3 - 2 * ramp));
      let ex = p[0] < mx ? p[0] - mx : p[0] > W - mx ? p[0] - (W - mx) : 0, ey = p[1] < top ? p[1] - top : p[1] > H - mBot ? p[1] - (H - mBot) : 0;
      if (ey < 0 && Y[i] <= 4.001 && ramp > 0) { ex = p[0] - bugR; ey = p[1] < mTop ? p[1] - mTop : 0; }   // can't tilt any further: out from under the box sideways
      return [ex, ey, p];
    };
    for (let step = 0; step < 4; step++) {
      const e = off(); if (!e) return; const [ex, ey, p] = e;
      if (!ex && !ey) return;
      // how far the ball moves on the picture when the aim moves 1 m along x or y (the ball moves the other way)
      const px = RIG.gantry(X[i] + 1, Y[i], D[i]).p(b.x, b.y, z), py = RIG.gantry(X[i], Y[i] + 1, D[i]).p(b.x, b.y, z); if (!px || !py) return;
      const jx = px[0] - p[0], jy = py[1] - p[1];
      if (ex && Math.abs(jx) > 1e-3) X[i] = clamp(X[i] - ex / jx * 1.05, 2, 103);
      if (ey && Math.abs(jy) > 1e-3) Y[i] = clamp(Y[i] - ey / jy * 1.05, 4, 64);
    }
    for (let k = 0; k < 12; k++) { const e = off(); if (!e || (!e[0] && !e[1])) return; D[i] = Math.min(KEEP_WIDEST, D[i] * 1.08); }
  }
  // The windows that need the assistant referee in shot: { from, to, x, y, d } (the camera's target and the picture's width). Each is the closest view, from
  // the usual angle, that has every point that matters (the assistant from his boots to the raised flag, and where the play is) inside the picture
  // and clear of the score box. Nothing is tighter than the normal wide shot, so nobody is zoomed in on.
  framings() {
    const ev = this.d.events, out = [];
    const fit = (pts, tx) => {
      for (let d = 36; d <= 68; d += 2) {   // d: the picture's width in metres (B-33: the gantry camera)
        const ok = [];
        for (let ty = 6; ty <= 66; ty += 2) {
          const cam = RIG.gantry(tx, ty, d);
          if (pts.every(([x, y, z]) => { const p = cam.p(x, y, z); return p && p[1] > 130 && p[1] < H - 70 && p[0] > 90 && p[0] < W - 90; })) ok.push(ty);
        }
        if (ok.length) return [tx, ok[Math.floor(ok.length / 2)], d];
      }
      return null;
    };
    const add = (from, to, t, focus, tx) => {
      const ar = this.assistants(this.fr.at(t), t).find(a => a.flag);
      if (!ar) return;
      const f = fit([[ar.x, ar.y, 0], [ar.x, ar.y, 2.9], ...focus], tx ?? (ar.x + focus[0][0]) / 2);
      if (f) out.push({ from, to, x: f[0], y: f[1], d: f[2] });
    };
    for (const o of ev.filter(e => e.type === 'offside')) add(o.t + 0.1, o.t + 5.6, o.t + 1, [[o.x, o.y, 0], [o.x, o.y, 1.9]]);
    this.assistants(this.fr.at(this.t0), this.t0);   // (makes the list of restarts)
    for (const { r, from, to } of this.arEvents.restarts) {
      add(from, to + 0.4, r.t - 0.05, [[r.x, r.y, 0], [r.x, r.y, 1.9]]);
    }
    return out;
  }
  // A hard cut in the camera path: the second-half kick-off (everyone is back in position).
  cutBefore(i) { return i === this.camHalf; }
  // The main camera at match time t: the gantry, at the planned aim and width.
  mainCam(t) { const [x, y, w] = this.camAt(t); return RIG.gantry(x, y, w); }
  // A replay's camera (B-33): replays take turns between the high camera behind the goal, the 18-yard-line camera and the reverse angle, so they
  // aren't the same shot every time and never the live picture again. Each looks at the ball, leaning towards the goal.
  replayCam(sh, bx, by) {
    const gx = sh.goalX, tx = lerp(bx, gx, 0.3), ty = lerp(by, 34, 0.3), toGoal = Math.hypot(bx - gx, by - 34);
    if (sh.angle === 'low18') return RIG.low18(gx, tx, ty, clamp(18 + toGoal * 0.5, 26, 40));
    if (sh.angle === 'reverse') return RIG.reverse(tx, ty, clamp(22 + toGoal * 0.5, 30, 44));
    return RIG.goalHigh(gx, tx, ty, clamp(20 + toGoal * 0.6, 28, 44));
  }
  // A set piece's camera (B-33): a corner from high behind the goal, showing the box; a free kick near goal from behind the taker. It cuts in as the
  // ball is placed and back to the gantry a fixed time after the kick, whatever happens, so the cut gives nothing away.
  setPieceCam(sh, t) {
    const e = sh.e, gx = sh.goalX;
    // Both follow the ball where it is now (never ahead of it). A free kick: from behind the taker, turning with the ball once it's struck.
    // A corner: from behind the goal, leaning towards the box, so the taker, the cross and the box are all in shot.
    const b = this.fr.ball(t);
    if (sh.angle === 'kicker') return RIG.kicker(e.x, e.y, gx, b[0], b[1]);
    return RIG.goalHigh(gx, lerp(b[0], gx ? 94 : 11, 0.45), lerp(b[1], 34, 0.45), 44);
  }
  camAt(t) {
    const { X, Y, D } = this.cam, u = clamp((t - this.t0) / CAM_DT, 0, this.camN - 1), i = Math.floor(u), j = Math.min(i + 1, this.camN - 1), k = j === this.camHalf ? 0 : u - i;
    return [X[i] + (X[j] - X[i]) * k, Y[i] + (Y[j] - Y[i]) * k, D[i] + (D[j] - D[i]) * k];
  }

  // A camera path following pick(t) from one time to another, smoothed both ways: only for what has already been played (replays, close-ups).
  smoothPath(from, to, pick, tau = 0.35) {
    const out = []; let x = null, y = null;
    for (let t = from; t <= to + CAM_DT; t += CAM_DT) {
      const p = pick(t); if (x == null) { x = p[0]; y = p[1]; }
      const a = 1 - Math.exp(-CAM_DT / tau); x = lerp(x, p[0], a); y = lerp(y, p[1], a); out.push([x, y]);
    }
    for (let i = out.length - 2; i >= 0; i--) { const a = 1 - Math.exp(-CAM_DT / tau); out[i] = [lerp(out[i + 1][0], out[i][0], a), lerp(out[i + 1][1], out[i][1], a)]; }
    return { from, pts: out };
  }

  // ------------------------------------------------ director
  // Special shots, each only after its moment has happened:
  //   goal      -> close-up on the scorer celebrating, then a replay in the stoppage
  //   card      -> REF CAM on the referee showing the card
  //   big chance (save, woodwork, a sitter missed) -> replay in the next stoppage, if it's long enough
  buildDirector() {
    const d = this.d, shots = [], fr = this.fr;
    // Stoppages: stretches where the ball is out of play.
    const stops = [], f = d.frames.data;
    for (let i = 0, start = null; i < f.length; i++) {
      const out = !f[i][5];
      if (out && start == null) start = f[i][0] / 10;
      if ((!out || i === f.length - 1) && start != null) { stops.push([start, f[i][0] / 10]); start = null; }
    }
    const stopAfter = t => stops.find(s => s[1] > t + 0.5 && s[0] >= t - 0.2);
    const kickoffs = d.events.filter(e => e.type === 'kickoff' || e.type === 'period_end');
    const path = (...a) => this.smoothPath(...a);
    // wide = a foul: the normal broadcast camera follows the replay, instead of the goal-end camera.
    const replay = (e, prio, before, after, stop, wide = false) => {
      if (!stop) return;
      const s0 = stop.from, avail = stop.to - s0;
      let r1 = e.t + after, r0 = e.t - before;
      if ((r1 - r0) / REPLAY_RATE > avail) r0 = r1 - avail * REPLAY_RATE;
      if (r1 - r0 < 2.5) return;
      const goalX = (e.x ?? fr.ball(e.t)[0]) > 52.5 ? 105 : 0;
      shots.push({ kind: 'replay', prio, from: s0, to: s0 + (r1 - r0) / REPLAY_RATE, r0, r1, before, after, stop, wide, goalX, e, path: path(r0 - 1, r1 + 1, t => fr.ball(t)) });
    };
    for (const g of this.goals) {
      const scorer = d.players.findIndex(p => p.id === g.scorer);
      if (scorer >= 0) shots.push({ kind: 'celebrate', prio: 0, from: g.t + 1.2, to: g.t + 6.6, path: path(g.t, g.t + 7, t => fr.at(t).players[scorer], 0.5) });
      const ko = kickoffs.find(k => k.t > g.t);
      const shot = d.events.find(s => s.id === g.shot);
      const start = shot ? Math.max(8, Math.min(12, g.t - (d.events.find(x => x.poss === g.poss)?.t ?? g.t - 8) + 1)) : 8;
      replay(g, 1, start, 1.5, ko && { from: g.t + 7.4, to: ko.t - 1 });
    }
    for (const k of this.cards) shots.push({ kind: 'refcam', prio: 2, from: Math.max(k.e.t, k.t - 0.8), to: k.t + 3.2 + (k.second ? SECOND_EXTRA : 0) });
    for (const s of d.events.filter(e => e.type === 'shot' && e.outcome !== 'goal')) {
      // Penalties always, whatever the outcome; every save; woodwork and other big chances.
      const pen = s.subtype === 'penalty', save = s.outcome === 'saved';
      const big = pen || save || s.outcome === 'woodwork' || s.xg >= 0.25;
      if (!big) continue;
      const stop = stopAfter(s.t);
      if (!stop || stop[0] - s.t > 30) continue;   // replayed at the next stoppage, like TV
      const w = { from: stop[0] + 0.8, to: stop[1] - 0.8 };
      if (pen) replay(s, 1, 6, 2, w);   // the run-up and the kick
      else replay(s, save ? 2 : 3, 3.5, 1.3, w);
    }
    // Fouls that matter: those that lead to a card or a penalty, or to a free kick within 30 m of goal. The replay waits for the
    // referee's card to finish. (A scored penalty is covered by its goal replay, which starts with the build-up.)
    for (const f of d.events.filter(e => e.type === 'foul')) {
      const next = d.events.find(e => e.t > f.t && e.t < f.t + 12 && ['penalty', 'free_kick'].includes(e.type));
      const { x: fx, y: fy } = f;
      const card = this.cards.find(k => k.e.player === f.player && k.e.t >= f.t && k.e.t < f.t + 12);
      const near = next && Math.hypot(Math.min(fx, 105 - fx), fy - 34) < 30;
      if (!(card || next?.type === 'penalty' || near)) continue;
      const stop = stopAfter(f.t);
      if (!stop || stop[0] - f.t > 3) continue;   // the whistle that stops play
      replay(f, 3, 3, 1.5, { from: Math.max(stop[0] + 0.8, card ? card.t + 3.4 : 0), to: stop[1] - 0.8 }, true);
    }
    // Set pieces (B-33): corners, penalties and free kicks within about 32 m of the goal they're aimed at get their own camera, from just before the kick
    // to a fixed 4.5 s after it, whatever happens (the length never depends on the outcome). Replays have first call on the stoppage before them.
    const attacking = (team, t) => {
      const p = [...d.periods].reverse().find(q => q.start_t <= t + 1e-6) || d.periods[0];
      const right = (team === this.home.code) === (p.home_attacks !== 'left');
      return right ? 105 : 0;
    };
    for (const e of d.events) {
      if (e.type === 'corner') shots.push({ kind: 'setpiece', angle: 'goalHigh', prio: 4, from: e.t - 0.25, to: e.t + 4.5, e, goalX: (e.x ?? 0) > 52.5 ? 105 : 0 });
      else if (e.type === 'penalty' || e.type === 'free_kick') {
        const gx = attacking(e.team, e.t), x = e.x ?? (gx ? 94 : 11), y = e.y ?? 34;
        if (e.type === 'free_kick' && (Math.hypot(x - gx, y - 34) > 32 || Math.abs(y - 34) > 24)) continue;
        shots.push({ kind: 'setpiece', angle: 'kicker', prio: 4, from: e.t - 0.25, to: e.t + 4.5, e: { ...e, x, y }, goalX: gx });
      }
    }
    // ...or until the ball leaves that camera's picture (a short free kick, a clearance), whichever comes first. That only uses where the ball is at that moment,
    // which the viewer can see, so it gives nothing away either.
    for (const sp of shots.filter(x => x.kind === 'setpiece')) {
      for (let t = sp.e.t + 0.4; t < sp.to; t += 0.1) {
        const st = this.fr.at(t), q = this.setPieceCam(sp, t).p(st.ball[0], st.ball[1], st.ball[2]);
        if (!q || q[0] < 60 || q[0] > W - 60 || q[1] < 60 || q[1] > H - 60) { sp.to = t; break; }
      }
    }
    // Back-to-back moments (a save then the rebound goal) in one stoppage, at the same end, play as one continuous replay
    // rather than two with a wipe between them (B-28). If the stoppage is too short, the lead-in is trimmed, never the second moment.
    const reps = shots.filter(s => s.kind === 'replay').sort((a, b) => a.stop.from - b.stop.from || a.r0 - b.r0);
    for (let i = 0; i < reps.length; i++) {
      const a = reps[i];
      if (a.merged) continue;
      for (let j = i + 1; j < reps.length; j++) {
        const b = reps[j];
        if (b.merged || b.stop.from !== a.stop.from || b.goalX !== a.goalX || b.wide !== a.wide || b.r0 > a.r1 + 4) continue;
        const r1 = Math.max(a.r1, b.r1), avail = a.stop.to - a.stop.from;
        const r0 = Math.max(Math.min(a.r0, b.r0), r1 - avail * REPLAY_RATE);
        if (r0 > a.e.t - 1) continue;   // not enough room to show the first moment too
        Object.assign(a, { prio: Math.min(a.prio, b.prio), r0, r1, to: a.from + (r1 - r0) / REPLAY_RATE, path: path(r0 - 1, r1 + 1, t => fr.ball(t)) });
        b.merged = true;
      }
    }
    shots.splice(0, shots.length, ...shots.filter(s => !s.merged));
    // Highest priority first; skip anything that clashes with a shot already on the schedule.
    // The half-time and full-time scorelines own their moments.
    const P = d.periods, placed = [{ kind: 'panel', from: this.t1 - 4.5, to: this.t1 + 1 }];
    if (P.length > 1) placed.push({ kind: 'panel', from: P[0].end_t - 4.5, to: P[0].end_t + 2 });
    // Set pieces go on first (B-33), so whether one gets its camera never depends on what happens after the kick (a goal, a save, a card): a later shot
    // can only cut it short from the moment that shot starts, which is after the event. (When they were placed last, a penalty about to be scored lost its
    // camera to the celebration and one about to be missed kept it, giving the result away at the run-up.) Only the half-time and full-time scorelines,
    // fixed by the clock, come before them.
    const setPieces = shots.filter(s => s.kind === 'setpiece').sort((a, b) => a.from - b.from);
    for (const sp of setPieces) {
      const prev = placed.filter(p => p.kind === 'setpiece').pop();
      if (prev && prev.to > sp.from - 0.3) prev.to = sp.from - 0.3;   // the next set piece takes over
      const panel = placed.find(p => p.kind === 'panel' && sp.to > p.from - 0.5 && sp.from < p.to + 0.5);
      if (panel) { if (sp.from >= panel.from - 0.8) continue; sp.to = panel.from - 0.5; }
      placed.push(sp);
    }
    const trim = s => {   // a later shot cuts a set piece short; one that started before it (a card for the foul) pushes its start back
      for (const sp of placed) {
        if (sp.kind !== 'setpiece' || !(s.from < sp.to + 0.3 && s.to > sp.from - 0.3)) continue;
        if (s.from > sp.from + 0.3) sp.to = Math.min(sp.to, s.from - 0.3);
        else sp.from = Math.max(sp.from, s.to + 0.3);
      }
      for (let i = placed.length - 1; i >= 0; i--) if (placed[i].kind === 'setpiece' && placed[i].to - placed[i].from < 0.3) placed.splice(i, 1);
    };
    for (const s of shots.filter(x => x.kind !== 'setpiece').sort((a, b) => a.prio - b.prio || a.from - b.from)) {
      if (s.to - s.from < 1.5) continue;
      // Fill the stoppage: if a replay clashes with one already placed, move it to just after that one, shortening its lead-in
      // to fit, as long as it still ends inside its own stoppage.
      for (let clash; s.kind === 'replay' && (clash = placed.find(p => s.from < p.to + 0.5 && s.to > p.from - 0.5)) && clash.to + 0.5 < s.stop.to;) {
        const from = clash.to + 0.5, r0 = Math.max(s.r0, s.r1 - (s.stop.to - from) * REPLAY_RATE);
        if (s.r1 - r0 < 2.5) break;
        Object.assign(s, { from, to: from + (s.r1 - r0) / REPLAY_RATE, r0, path: path(r0 - 1, s.r1 + 1, t => fr.ball(t)) });
      }
      trim(s);
      if (placed.some(p => p.kind !== 'setpiece' && s.from < p.to + 0.5 && s.to > p.from - 0.5)) continue;
      placed.push(s);
    }
    this.shots = placed.filter(s => s.kind !== 'panel').sort((a, b) => a.from - b.from);
    // Replays take turns between the three replay cameras (B-33), so two in a row are never the same shot.
    const ANGLES = ['goalHigh', 'low18', 'reverse'];
    this.shots.filter(s => s.kind === 'replay' && !s.wide).forEach((s, i) => { s.angle = ANGLES[i % ANGLES.length]; });
    this.kickoffs = d.events.filter(e => e.type === 'period_start');
  }
  shotAt(t) {
    for (const s of this.shots) { if (s.from > t) break; if (t < s.to) return s; }
    return null;
  }
  pathAt(p, t) {
    const i = clamp((t - p.from) / CAM_DT, 0, p.pts.length - 1), a = Math.floor(i), b = Math.min(a + 1, p.pts.length - 1), k = i - a;
    return [lerp(p.pts[a][0], p.pts[b][0], k), lerp(p.pts[a][1], p.pts[b][1], k)];
  }

  // ------------------------------------------------ frame

  frame(tSim) {
    const t = clamp(+tSim || 0, this.t0, this.t1), c = this.c, sh = this.shotAt(t); this.sceneT = null;
    c.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    c.clearRect(0, 0, W, H);
    if (drawVar(this, t)) return this.cv;   // a VAR check owns the picture while it runs (9 Dec 2026)
    let cam, ts = t;   // ts = the moment of the match being shown (differs during replays)
    if (sh?.kind === 'replay') {
      ts = sh.r0 + (t - sh.from) * REPLAY_RATE;
      const [bx, by] = this.pathAt(sh.path, ts), gs = sh.goalX === 105 ? 1 : -1;
      cam = sh.wide ? this.mainCam(ts) : this.replayCam(sh, bx, by);
    } else if (sh?.kind === 'celebrate') {
      const [x, y] = this.pathAt(sh.path, t);
      cam = RIG.pitchside(clamp(x, 4, 101), clamp(y, 6, 62), 18);   // B-33: from the touchline on a long lens
    } else if (sh?.kind === 'refcam') {
      const [x, y] = this.refPos(t), k = seg01(t, sh.from, sh.to);
      cam = RIG.pitchside(x, y, lerp(11, 8.5, easeInOut(k)), 1.5);   // B-33: from the touchline on a long lens
    } else {
      cam = sh?.kind === 'setpiece' ? this.setPieceCam(sh, t) : this.mainCam(t);
    }
    this.drawScene(cam, ts);
    if (sh?.kind === 'refcam') this.drawRefCamOverlay(t - sh.from);
    this.overlays(t, sh);
    return this.cv;
  }

  // The matchday show on the live broadcast (js/viewer/matchday-show.js).
  showFrame(show, t) {
    this.c.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    this.c.clearRect(0, 0, W, H);
    drawShow(this, show, t);
    return this.cv;
  }

  drawScene(cam, t) {
    const c = this.c, st = this.fr.at(t); this.ballAt = st.ball; this.sceneT = t;
    this.drawPitch(cam);
    this.drawGoal(cam, 0); this.drawGoal(cam, 105);
    this.onGround?.(cam, t);   // marks painted on the grass, under the players (the VAR's offside lines)
    // Players and referee, far to near.
    const items = st.players.map((p, i) => {
      const fall = this.falls.find(f => f.idx === i && t >= f.t && t < f.until + 0.5);
      let x = p[0], y = p[1], lying = false;
      if (fall) { const k = seg01(t, fall.until, fall.until + 0.5); x = lerp(fall.x, p[0], k); y = lerp(fall.y, p[1], k); lying = t < fall.until ? fall : false; }
      return { i, x, y, vx: st.vel[i][0], vy: st.vel[i][1], lying, dive: this.efx.diveAt(i, t), d: cam.p(x, y)?.[2] ?? 0 };
    });
    for (let k = items.length - 1; k >= 0; k--) if (this.benched(items[k].i, t)) items.splice(k, 1);
    const [rx, ry] = this.refPos(t);
    items.push({ ref: true, x: rx, y: ry, card: this.cards.find(k => t >= k.t && t < k.until), pose: this.refPose, d: cam.p(rx, ry)?.[2] ?? 0 });
    for (const a of this.assistants(st, t)) items.push({ ...a, ar: true, d: cam.p(a.x, a.y)?.[2] ?? 0 });
    for (const o of this.fourthOfficial?.(t) || []) items.push({ ...o, ref: true, d: cam.p(o.x, o.y)?.[2] ?? 0 });   // live matches only (live-broadcast.js)
    items.push(...this.cornerFlags(cam));
    items.sort((a, b) => a.d - b.d);
    // Ball trail: where the ball was over the last 0.3s (worked out from t, so it's the same on every call).
    this.trail = [];
    if (st.inPlay) for (let i = 7; i >= 1; i--) {
      const q = this.fr.ballState(t - i * 0.04); if (q.dead) continue;   // just the ball: asking for the whole match state made all 22 players again, seven times a frame
      const p = cam.p(q.x, q.y, q.z + 0.11); if (p) this.trail.push(p);
    }
    const bd = cam.p(st.ball[0], st.ball[1])?.[2] ?? 0;
    let ballDrawn = false;
    for (const it of items) {
      if (!ballDrawn && it.d > bd) { this.drawBall(cam, st); ballDrawn = true; }
      if (it.corner != null) this.drawCornerFlag(cam, it, t);
      else if (it.ref) this.drawReferee(cam, it, t);
      else if (it.ar) this.drawAssistant(cam, it);
      else if (it.lying) this.drawLying(cam, it);
      else this.drawPlayer(cam, it, st.holder === it.i);
    }
    if (!ballDrawn) this.drawBall(cam, st);
    if (!this.vignette) {
      this.vignette = c.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, H * 1.0);
      this.vignette.addColorStop(0, 'rgba(0,0,0,0)'); this.vignette.addColorStop(1, 'rgba(0,0,0,0.45)');
    }
    c.fillStyle = this.vignette; c.fillRect(0, 0, W, H);
  }


  // ------------------------------------------------ possession so far
  // Frames with the ball held (in play) for each side, as running totals, so the share at any moment is a lookup.
  buildPossession() {
    const f = this.d.frames.data, n = f.length, nh = this.nHome, ch = new Uint32Array(n + 1), ca = new Uint32Array(n + 1);
    for (let i = 0; i < n; i++) {
      const h = f[i][4], on = f[i][5] && h >= 0;
      ch[i + 1] = ch[i] + (on && h < nh ? 1 : 0); ca[i + 1] = ca[i] + (on && h >= nh ? 1 : 0);
    }
    this.posH = ch; this.posA = ca;
  }
  possAt(t) {
    const i = this.fr.idx(t) + 1, h = this.posH[i], a = this.posA[i], tot = h + a;
    return tot < 50 ? [50, 50] : [Math.round(100 * h / tot), 100 - Math.round(100 * h / tot)];
  }

  // The panel comes and goes, like the stats graphics on TV: 24 seconds of match time every 10 minutes of each half (from the 5th
  // minute), fading in and out. It stays away while a replay plays, once added time is on (the board sits where the panel would),
  // and after full time. Returns 0..1.
  possessionShow(t, sh) {
    if (t >= this.t1 || sh?.kind === 'replay' || this.addedAt(t)) return 0;
    const p = [...this.d.periods].reverse().find(q => q.start_t <= t + 1e-6) || this.d.periods[0];
    const el = t - p.start_t - 300;
    if (el < 0) return 0;
    const k = el % 600, SHOW = 24, FADE = 1.2;
    return k >= SHOW ? 0 : seg01(k, 0, FADE) * (1 - seg01(k, SHOW - FADE, SHOW));
  }

  // A possession panel under the scoreboard: the numbers sit on dark glass (so they read on any club colours), the bar below them.
  possessionBar(t) {
    const c = this.c, [h, a] = this.possAt(t), x = 60, y = 156, w = 560, ph = 52;
    c.save(); c.shadowColor = 'rgba(0,0,0,.4)'; c.shadowBlur = 14; this.pill(x, y, w, ph, 'rgba(6,26,56,0.92)', 10); c.restore();
    this.text(`${h}%`, x + 18, y + 26, { size: 24, weight: 900 });
    this.text('POSSESSION', x + w / 2, y + 24, { size: 15, weight: 800, align: 'center', colour: 'rgba(255,255,255,.75)', spacing: 3 });
    this.text(`${a}%`, x + w - 18, y + 26, { size: 24, weight: 900, align: 'right' });
    c.save(); c.beginPath(); c.roundRect(x + 14, y + 35, w - 28, 8, 4); c.clip();
    c.fillStyle = this.hbar; c.fillRect(x + 14, y + 35, (w - 28) * h / 100, 8);
    c.fillStyle = this.abar; c.fillRect(x + 14 + (w - 28) * h / 100, y + 35, (w - 28) * a / 100, 8);
    c.restore();
  }

  // ------------------------------------------------ overlays

  overlays(t, sh) {
    const P = this.d.periods;
    if (sh?.kind === 'replay') this.replayTag(t - sh.from, sh);
    // Half-time and full-time scorelines.
    if (P.length > 1) {
      const h = P[0].end_t, a = this.lateGoal(h) ? 0 : seg01(t, h - 4, h - 3.4) * (1 - seg01(t, h + 1, h + 1.6));
      if (a > 0) this.momentPanel('HALF-TIME', this.scoreAt(h - 0.01), a, false);
    }
    // Goal banners and card captions.
    for (const g of this.goals) { const s = t - g.t; if (s >= 0 && s < BANNER_HOLD + 0.6) this.goalBanner(g, s, BANNER_HOLD); }
    for (const k of this.cards) { const s = t - k.t - (k.second ? RED_AT : 0); if (s >= 0 && s < CARD_SHOW) this.lowerThird({ kind: k.colour, e: k.e }, s); }
    for (const ps of this.kickoffs) { const s = t - ps.t; if (s >= 0 && s < 4.5) this.kickoffTag(ps, s); }
    for (const v of this.vars) if (v.kick_t == null && t >= v.t && t < v.end_t + VAR_DECISION) this.varTag(v, t);   // a check without the full show
    const ft = this.lateGoal(this.t1) ? 0 : seg01(t, this.t1 - 4, this.t1 - 3.4);
    const R = this.d.result;   // S-52: after extra time, or the shootout's score
    if (ft > 0) this.momentPanel(R.pens ? `PENS ${R.pens.home}-${R.pens.away}` : R.extra_time ? 'AFTER EXTRA TIME' : 'FULL-TIME', [R.home, R.away], ft, true);
    this.bug(t);
    const pa = this.possessionShow(t, sh);
    if (pa > 0) { this.c.save(); this.c.globalAlpha *= pa; this.possessionBar(t); this.c.restore(); }
    // Branded wipe into and out of replays.
    for (const s of this.shots) {
      if (s.kind !== 'replay') continue;
      for (const b of [s.from, s.to]) if (Math.abs(t - b) < WIPE) this.wipe((t - b + WIPE) / (2 * WIPE));
      if (s.from > t + WIPE) break;
    }
  }

  // "REPLAY" tag and lime frame bars, plus what's being replayed.
  replayTag(local, sh) {
    const c = this.c, a = seg01(local, 0.2, 0.6);
    c.save(); c.globalAlpha = a;
    this.pill(W - 290, 52, 220, 56, 'rgba(6,26,56,0.88)', 12);
    c.fillStyle = LIME; c.beginPath(); c.arc(W - 258, 80, 9, 0, Math.PI * 2); c.fill();
    this.text('REPLAY', W - 236, 91, { size: 30, weight: 900, spacing: 4 });
    const e = sh.e, what = e.type === 'foul' ? `FOUL · ${lastName(this.names[e.player]).toUpperCase()}`
      : e.subtype === 'penalty' ? `PENALTY · ${lastName(this.names[e.player]).toUpperCase()}`
      : e.type === 'goal' ? `GOAL · ${lastName(this.names[e.scorer]).toUpperCase()}`
      : e.outcome === 'woodwork' ? `OFF THE WOODWORK · ${lastName(this.names[e.player]).toUpperCase()}`
      : e.outcome === 'saved' ? `GREAT SAVE · ${this.keeperName(e)}` : `SO CLOSE · ${lastName(this.names[e.player]).toUpperCase()}`;
    c.font = `700 26px Oswald, Figtree, system-ui, sans-serif`;
    const w = c.measureText(what).width + 90, x = 70, y = H - 150;
    this.pill(x, y, 110, 54, this.limeGrad(x, y, x + 110, y + 54), 10);
    this.text(`${e.minute}'`, x + 55, y + 38, { size: 30, weight: 900, align: 'center', colour: '#fff' });
    this.pill(x + 120, y, w, 54, 'rgba(6,26,56,0.88)', 10);
    c.fillStyle = e.team === this.home.code ? this.hc : this.ac; c.fillRect(x + 120, y, 6, 54);
    this.text(what, x + 142, y + 37, { size: 26, weight: 900, spacing: 2 });
    c.restore();
    c.fillStyle = 'rgba(66,165,245,0.9)'; c.fillRect(0, 0, W, 5); c.fillRect(0, H - 5, W, 5);
  }

  // VAR check on a goal (9 Dec 2026): "VAR · CHECKING" with the reason while the goal is reviewed (in the stoppage, over its replay), then the
  // decision. Top right, under the REPLAY tag. The match file's `var` event holds the timing: t (check starts), end_t (decision given).
  varTag(v, t) {
    const c = this.c, deciding = t >= v.end_t, s = deciding ? t - v.end_t : t - v.t;
    const a = deciding ? 1 - seg01(s, VAR_DECISION - 0.6, VAR_DECISION) : seg01(s, 0, 0.5);
    if (a <= 0) return;
    const why = { offside: 'POSSIBLE OFFSIDE', penalty: 'POSSIBLE PENALTY', foul: 'POSSIBLE FOUL', handball: 'POSSIBLE HANDBALL' }[v.check] || 'CHECKING';
    const what = deciding ? ({ goal_stands: 'GOAL STANDS', no_goal: 'NO GOAL', penalty: 'PENALTY', no_penalty: 'NO PENALTY' }[v.decision] || 'DECISION') : `CHECKING · ${why}`;
    c.save(); c.globalAlpha = a;
    c.font = `900 26px Oswald, Figtree, system-ui, sans-serif`;
    const w = c.measureText(what).width + what.length * 2 + (deciding ? 50 : 70), x = W - 70 - (100 + w), y = 124;   // + the letter spacing
    this.pill(x, y, 92, 54, '#fff', 10);
    this.text('VAR', x + 46, y + 38, { size: 30, weight: 900, align: 'center', colour: DARK, spacing: 2 });
    this.pill(x + 100, y, w, 54, deciding ? this.limeGrad(x + 100, y, x + 100 + w, y + 54) : 'rgba(6,26,56,0.88)', 10);
    if (!deciding) { c.globalAlpha = a * (0.45 + 0.55 * Math.abs(Math.sin(s * 3))); c.fillStyle = LIME; c.beginPath(); c.arc(x + 124, y + 27, 8, 0, Math.PI * 2); c.fill(); c.globalAlpha = a; }
    this.text(what, x + 100 + (deciding ? w / 2 : 44), y + 37, { size: 26, weight: 900, spacing: 2, align: deciding ? 'center' : 'left', colour: deciding ? DARK : '#fff' });
    c.restore();
  }

  // "1ST HALF · KICK-OFF" tag at the start of each half.
  kickoffTag(ps, s) {
    const c = this.c, a = seg01(s, 0.2, 0.7) * (1 - seg01(s, 3.8, 4.4));
    if (a <= 0) return;
    const x = 70 - (1 - easeOut(a)) * 60, y = H - 150, half = { 1: '1ST HALF', 2: '2ND HALF', 3: 'EXTRA TIME', 4: 'ET 2ND HALF' }[ps.period] || `PERIOD ${ps.period}`;
    c.save(); c.globalAlpha = a;
    this.pill(x, y, 190, 54, this.limeGrad(x, y, x + 190, y + 54), 10);
    this.text(half, x + 95, y + 37, { size: 26, weight: 900, align: 'center', colour: '#fff', spacing: 2 });
    this.pill(x + 200, y, 230, 54, 'rgba(6,26,56,0.88)', 10);
    this.text('KICK-OFF', x + 222, y + 37, { size: 26, weight: 900, spacing: 4 });
    c.restore();
  }

  // Branded wipe (k: 0..1 across the cut), as between the highlights' clips.
  wipe(k) {
    const c = this.c, x = lerp(W * 1.25, -W * 0.6, easeInOut(k));
    c.save(); c.translate(x, 0); c.transform(1, 0, -0.35, 1, 0, 0);
    c.fillStyle = DARK; c.fillRect(0, 0, W * 0.9, H);
    c.fillStyle = this.limeGrad(0, 0, 140, 0); c.fillRect(-60, 0, 60, H);
    c.fillStyle = 'rgba(66,165,245,0.35)'; c.fillRect(-110, 0, 22, H);
    c.restore();
    if (this.A.league && Math.abs(k - 0.5) < 0.3) { c.save(); c.globalAlpha = 1 - Math.abs(k - 0.5) / 0.3; this.leagueFit((W / 2 - 80) + (160) / 2, (H / 2 - 80) + (160) / 2, 160, 160); c.restore(); }
  }

  // S-45: a small sign on the score bug, beside that team's red cards, while its boosted captain's live rating is under 6.0: the boost
  // badge, dimmed, with a red arrow down. Nothing more (the user: "don't force it"). Ratings are worked out once a match second.
  captainTrouble(t, side, x, y) {
    const tm = this.d.teams?.[side];
    if (!tm?.captain_boost || !tm.captain || !this.d.events) return;
    const s = Math.floor(t);
    if (this._rtAt !== s) { this._rtAt = s; this._rt = ratingsAt(this.d, t); }
    const r = this._rt?.[tm.captain];
    if (r == null || r >= 6) return;
    const c = this.c, n = this.cards.filter(k => k.colour === 'red' && k.e.team === tm.code && k.t <= t).length, cx = x + n * 14 + 12, cy = y + 6;
    c.save(); c.globalAlpha = 0.9; this.boostBadge(cx, cy, 11);
    c.fillStyle = '#ff6b6b'; c.beginPath(); c.moveTo(cx + 14, cy - 5); c.lineTo(cx + 26, cy - 5); c.lineTo(cx + 20, cy + 5); c.closePath(); c.fill();
    c.restore();
  }

  // Small red cards above a team's name on the score bug, one per player sent off so far.
  redCards(t, code, x, y) {
    const n = this.cards.filter(k => k.colour === 'red' && k.e.team === code && k.t <= t).length, c = this.c;
    for (let i = 0; i < n; i++) {
      c.fillStyle = '#e53935'; c.fillRect(x + i * 14, y, 10, 14);
      c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 1.5; c.strokeRect(x + i * 14, y, 10, 14);
    }
  }

  // A goal in the last seconds before a whistle: its banner and celebration get the screen, not the scoreline (the goal show after it ends on it).
  lateGoal(end) { return this.goals.some(g => g.t <= end && end - g.t < BANNER_HOLD + 2); }

  // The score as the bug shows it: a goal under VAR review counts from the decision (the goal banner and the highlights count it at once).
  scoreAt(t, pending = true) {
    const sc = [0, 0];
    for (const g of this.goals) if ((pending ? g.counts_at ?? g.t : g.t) <= t) sc[g.team === this.home.code ? 0 : 1]++;
    return sc;
  }

  // Score bug with the match clock (top left) and the league mark (bottom right).
  bug(t) {
    const c = this.c, sc = this.scoreAt(t), x = 60, y = 86;
    this._T = this.fxClock ? this.fxClock() : t;   // what moves on the score bug (falling confetti, twinkling lights) runs on real time when watching, not at the match's speed; a saved goal clip plays at 1x and keeps the match's time
    this.scoreBoard(x, y, sc, t >= this.t1 ? 'FT' : this.clockAt(t));
    this.redCards(t, this.home.code, x + 88, y + 4);
    this.redCards(t, this.away.code, x + 322, y + 4);
    this.captainTrouble(t, 'home', x + 88, y + 4);
    this.captainTrouble(t, 'away', x + 322, y + 4);
    if (t < this.t1) this.addedBoard(x, y, t);
    const vg = this.goals.find(g => g.counts_at != null && t < g.counts_at && t >= (this.vars.find(v => v.id === g.var)?.t ?? g.t));   // a goal being checked: VAR under the score, from when the check is announced
    if (vg) {
      this.pill(x + 200, y + 66, 116, 36, '#fff', 8);
      c.fillStyle = vg.team === this.home.code ? this.hc : this.ac; c.fillRect(x + 200, y + 66, 6, 36);
      this.text('VAR', x + 262, y + 93, { size: 24, weight: 900, align: 'center', colour: DARK, spacing: 3 });
    }
    if (this.A.league) { c.globalAlpha = 0.75; this.leagueFit((W - 110) + (60) / 2, (H - 110) + (60) / 2, 60, 60); c.globalAlpha = 1; }
  }

  // A scoreline over the pitch at half-time and full-time.
  momentPanel(label, sc, a, scorers) {
    const c = this.c;
    c.save(); c.globalAlpha = a;
    c.fillStyle = 'rgba(6,26,56,0.62)'; c.fillRect(0, 0, W, H);
    this.stripes(0, 0.35);
    const k = easeOut(a);
    this.text(label, W / 2, 330, { size: 50, weight: 900, align: 'center', colour: LIME, spacing: 12, shadow: 16 });
    this.scoreLine(sc, 580, k);
    c.globalAlpha = a;   // scoreLine resets it
    if (scorers) {
      const list = side => this.goals.filter(g => g.team === (side ? this.away.code : this.home.code))   // B-51: own goals count for the team in g.team
       
        .map(g => `${lastName(this.names[g.scorer])} ${g.minute}'${g.own_goal ? ' (OG)' : ''}`);
      list(0).slice(0, 4).forEach((s, i) => this.scorerLine(s, W / 2 - 520, 760 + i * 38));
      list(1).slice(0, 4).forEach((s, i) => this.scorerLine(s, W / 2 + 520, 760 + i * 38));
    }
    c.restore();
  }
}
