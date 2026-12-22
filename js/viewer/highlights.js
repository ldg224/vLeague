// Highlights video generator. Everything runs in the browser:
//   picks the best moments from a match file, renders a broadcast-style 1080p video
//   (multi-angle 3D cameras, referee and REF CAM, scorebug, goal banners, branded transitions,
//   intro / full-time / player-of-the-match cards), encodes a silent MP4 (video only) with
//   WebCodecs, and makes a matching thumbnail plus YouTube title and description.

import { safeColour, onColour, logoPath } from './ui.js';
import { restartSpots, OFF_SPOT } from './restarts.js';
import { barPair } from '../club-colour.js';
import { resolveLook, artOf, artInk, spillOf, stageName } from '../looks.js';
import { cupLabel } from '../summer-cup.js';
import { drawLookArt, drawLookFx, drawLookSpill, drawMoustache } from './look-canvas.js';
import { kickoff } from './data.js';
import { buildEffects } from './effects.js';
import { kitSprite, cleanDesign, drawPrint, TURNS, turnIndex } from '../kit.js';
import { possPair } from '../possession.js';

export const W = 1920, H = 1080, FPS = 30;
const FESTIVE_HOLD = 2.6;   // seconds the festive goal graphic (S-53) covers the screen before the usual banner shows
const flake = (i, salt) => { const v = Math.sin((i + 1) * (12.9898 + salt * 7.233)) * 43758.5453; return v - Math.floor(v); };
const MIN_PLAYER = 110;   // px at 1920 x 1080: how tall a player where the camera is looking is drawn on a wide shot (highlights were showing tiny players on high and wide shots)
const MAX_BOOST = 1.8;    // the most a shot enlarges its figures to get there
const MIN_FIGURE = 40;    // px at 1920 x 1080: the smallest anyone is drawn, however far away
const GOAL_Y1 = 30.34, GOAL_Y2 = 37.66, GOAL_H = 2.44;
// vLeague brand (docs/BRAND.md): Material Blue ramp, white as the accent, navy background. The old
// names stay so the graphics code reads the same: LIME = Blue 300 (accent text), YEL -> LIME2 = the
// Blue 400 -> 800 button gradient (white text on it), DARK = navy.
const LIME = '#64b5f6', LIME2 = '#1565c0', YEL = '#42a5f5', DARK = '#061a38';
const FONT = 'Oswald, Figtree, system-ui, sans-serif';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const easeOut = t => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const easeInOut = t => { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
const seg01 = (t, a, b) => clamp((t - a) / (b - a), 0, 1);

function loadImg(src) {
  return new Promise(res => { if (!src) return res(null); const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
}
const shirt = id => String(Number(String(id).slice(-2)) || String(id).slice(-2));   // a test match's made-up ids end in the shirt number
// A colour moved toward another by t (0 = a, 1 = b), as a hex string.
const mixHex = (a, b, t) => { const n = s => parseInt(String(s).slice(1), 16), x = n(a), y = n(b), f = (p, q) => Math.round(p + (q - p) * t); return '#' + [16, 8, 0].map(sh => f(x >> sh & 255, y >> sh & 255).toString(16).padStart(2, '0')).join(''); };
const LEAGUE_ASPECT = 116 / 158;   // the vLeague crest's width over its height (assets/brand/crest.svg viewBox)
const lastName = n => String(n || '').split(' ').slice(-1)[0];

// ---------------------------------------------------------------- match state

// Catmull-Rom through four samples (k = 0..1 between the middle two): smooth paths from frames written five times a second.
const cr = (p0, p1, p2, p3, k) => 0.5 * (2 * p1 + (p2 - p0) * k + (2 * p0 - 5 * p1 + 4 * p2 - p3) * k * k + (3 * p1 - p0 - 3 * p2 + p3) * k * k * k);
// Is the ball's path through these steps one smooth movement (no kick, bounce or deflection in the middle)?
const smoothSteps = (p, q, s) => {   // three frames in a row
  const ux = q[1] - p[1], uy = q[2] - p[2], uz = q[3] - p[3], vx = s[1] - q[1], vy = s[2] - q[2], vz = s[3] - q[3];
  const lu = Math.sqrt(ux * ux + uy * uy + uz * uz), lv = Math.sqrt(vx * vx + vy * vy + vz * vz);
  if (lu < 8 || lv < 8) return true;
  const dot = (ux * vx + uy * vy + uz * vz) / (lu * lv), r = lv / lu;
  return dot > 0.8 && r > 0.4 && r < 2.5;
};

class Frames {
  constructor(d) {
    this.d = d; this.f = d.frames.data; this.sc = d.frames.scale; this.n = d.players.length;
    this.half2 = d.periods[1]?.start_t ?? Infinity;
    this.spots = restartSpots(d);
    this.buildDead();
  }
  idx(t) {
    const f = this.f, ds = t * 10; let lo = 0, hi = f.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (f[m][0] <= ds) lo = m; else hi = m - 1; }
    return lo;
  }
  // When play stops the engine leaves the ball where it stopped (in the net, over the line) and only places it on the restart spot when
  // the restart is taken, which on screen was a jump. These are the stoppages: where the ball stopped (p0), where it is put back (p1).
  buildDead() {
    const f = this.f, n = f.length, sc = this.sc; this.dead = [];
    for (let i = 0; i < n; i++) {
      if (f[i][5] || (i > 0 && !f[i - 1][5])) continue;
      let j = i; while (j < n && !f[j][5]) j++;
      const p0 = [f[i][1] / sc, f[i][2] / sc], sp = j < n ? this.spotAt(f[j][0] / 10) : null, p1 = sp ? [sp.x, sp.y] : j < n ? [f[j][1] / sc, f[j][2] / sc] : p0, z1 = j < n ? f[j][3] / sc : 0, z0 = f[i][3] / sc;   // z1: a throw-in is taken with the ball overhead
      this.dead.push({ s: f[i][0] / 10, e: (j < n ? f[j][0] : f[n - 1][0] + 10) / 10, p0, p1, z0, z1 });
      i = j;
    }
  }
  // The restart being taken at t, if the ball is still waiting on its spot.
  spotAt(t) {
    const L = this.spots; let lo = 0, hi = L.length - 1;
    if (!L.length) return null;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (L[m].t - 0.11 <= t) lo = m; else hi = m - 1; }
    return t >= L[lo].t - 0.11 && t < L[lo].end + OFF_SPOT ? L[lo] : null;
  }
  deadAt(t) {
    const D = this.dead; let lo = 0, hi = D.length - 1;
    if (!D.length || t < D[0].s) return null;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (D[m].s <= t) lo = m; else hi = m - 1; }
    return t < D[lo].e ? D[lo] : null;
  }
  // True when the four frames around step i sit in one half (no kick-off reset between them), so a curve through them is safe.
  sameHalf(i) {
    const f = this.f, h = this.half2 * 10;
    return !(f[Math.max(0, i - 1)][0] < h && f[Math.min(f.length - 1, i + 2)][0] >= h);
  }
  // The ball: x, y, z, how visible it is, and whether play is stopped. At a stoppage it waits where it stopped, then is put back on the
  // restart spot: out of sight while it travels, fading in before the restart. The camera follows the same path, so it glides there
  // instead of cutting.
  ballState(t) {
    const dd = this.deadAt(t);
    if (dd) {
      const len = dd.e - dd.s, hold = Math.min(1.4, 0.35 * len), fade = Math.min(1.1, 0.3 * len), g0 = dd.s + hold, g1 = dd.e - fade;
      if (t < g0) return { x: dd.p0[0], y: dd.p0[1], z: dd.z0 * (1 - seg01(t, dd.s, dd.s + 0.5)), alpha: 1 - 0.65 * seg01(t, dd.s + hold * 0.5, g0), dead: true };
      if (t < g1) { const u = easeInOut((t - g0) / Math.max(0.01, g1 - g0)); return { x: lerp(dd.p0[0], dd.p1[0], u), y: lerp(dd.p0[1], dd.p1[1], u), z: 0, alpha: 0, dead: true }; }
      return { x: dd.p1[0], y: dd.p1[1], z: dd.z1, alpha: seg01(t, g1, dd.e), dead: true };
    }
    const spot = this.spotAt(t);
    if (spot && t <= spot.end) return { x: spot.x, y: spot.y, z: 0, alpha: 1, dead: false };   // waiting on its spot
    const f = this.f, n = f.length, i = this.idx(t), a = f[i], b = f[Math.min(i + 1, n - 1)], sc = this.sc;
    const cross = a[0] / 10 < this.half2 && b[0] / 10 >= this.half2;
    const k = b[0] > a[0] && !cross ? clamp((t * 10 - a[0]) / (b[0] - a[0]), 0, 1) : 0;
    let x = (a[1] + (b[1] - a[1]) * k) / sc, y = (a[2] + (b[2] - a[2]) * k) / sc, z = (a[3] + (b[3] - a[3]) * k) / sc;
    if (a[5] && b[5] && !cross && i > 0 && i + 2 < n && f[i - 1][5] && f[i + 2][5] && this.sameHalf(i)) {
      const a0 = f[i - 1], b2 = f[i + 2];
      if (smoothSteps(a0, a, b) && smoothSteps(a, b, b2)) {
        x = cr(a0[1], a[1], b[1], b2[1], k) / sc; y = cr(a0[2], a[2], b[2], b2[2], k) / sc; z = Math.max(0, cr(a0[3], a[3], b[3], b2[3], k) / sc);
      }
    }
    if (spot) { const u = (t - spot.end) / OFF_SPOT; x = lerp(spot.x, x, u); y = lerp(spot.y, y, u); z *= u; }
    return { x, y, z, alpha: 1, dead: false };
  }
  at(t) {
    const f = this.f, n = f.length, i = this.idx(t), a = f[i], b = f[Math.min(i + 1, n - 1)], sc = this.sc;
    const cross = a[0] / 10 < this.half2 && b[0] / 10 >= this.half2;
    const k = b[0] > a[0] && !cross ? clamp((t * 10 - a[0]) / (b[0] - a[0]), 0, 1) : 0;
    const curve = !cross && i > 0 && i + 2 < n && this.sameHalf(i), a0 = f[Math.max(0, i - 1)], b2 = f[Math.min(n - 1, i + 2)];
    const da = Math.max(1, b[0] - a0[0]), db = Math.max(1, b2[0] - a[0]);
    const players = [], vel = [];
    for (let p = 0; p < this.n; p++) {
      const jx = 6 + 2 * p, jy = 7 + 2 * p;
      const x = curve ? cr(a0[jx], a[jx], b[jx], b2[jx], k) : a[jx] + (b[jx] - a[jx]) * k, y = curve ? cr(a0[jy], a[jy], b[jy], b2[jy], k) : a[jy] + (b[jy] - a[jy]) * k;
      players.push([x / sc, y / sc]);
      // Velocity (m/s): the slope each side of this step, blended across it.
      const vax = (b[jx] - a0[jx]) / da * 10 / sc, vay = (b[jy] - a0[jy]) / da * 10 / sc, vbx = (b2[jx] - a[jx]) / db * 10 / sc, vby = (b2[jy] - a[jy]) / db * 10 / sc;
      vel.push(cross ? [0, 0] : [vax + (vbx - vax) * k, vay + (vby - vay) * k]);
    }
    const bs = this.ballState(t);
    return { ball: [bs.x, bs.y, bs.z], inPlay: !bs.dead, ballAlpha: bs.alpha, holder: bs.dead ? -1 : a[4], players, vel };
  }
  // Just the ball [x, y] at t (cheaper than at() when the players aren't needed).
  ball(t) { const b = this.ballState(t); return [b.x, b.y]; }
}

// A point on a path sampled FPS times a second, at fractional sample position u: blended between the two samples either side.
function pathAt(path, u) {
  const n = path.length, x = clamp(u, 0, n - 1), i = Math.floor(x), j = Math.min(i + 1, n - 1), k = x - i;
  return [lerp(path[i][0], path[j][0], k), lerp(path[i][1], path[j][1], k)];
}

// ---------------------------------------------------------------- cameras (pinhole)

// Camera in the main stand, `dist` metres from the target at `elevDeg` above the pitch.
function makeCam(tx, ty, dist, elevDeg, fovDeg) {
  const e = elevDeg * Math.PI / 180;
  return makeCamAt([tx, ty + dist * Math.cos(e), dist * Math.sin(e)], [tx, ty, 0], fovDeg);
}

// Camera at any position C looking at target T.
function makeCamAt(C, T, fovDeg, capMul = 1.9) {
  let f = [T[0] - C[0], T[1] - C[1], T[2] - C[2]]; const fl = Math.hypot(...f); f = f.map(v => v / fl);
  // r = up x f with up = (0,0,1)  ->  (-f1, f0, 0), normalised
  const rl = Math.hypot(f[1], f[0]) || 1;
  const r = [-f[1] / rl, f[0] / rl, 0];
  // u = f x r
  const u = [f[1] * r[2] - f[2] * r[1], f[2] * r[0] - f[0] * r[2], f[0] * r[1] - f[1] * r[0]];
  const focal = (W / 2) / Math.tan(fovDeg * Math.PI / 360);
  const NEAR = 0.5;
  // B-33: the tallest anyone may be drawn in this shot: a little under twice a player standing where the camera is looking. Closer than that (a keeper
  // under a camera behind the goal, someone walking past a touchline camera) he is held at this size and fades out of shot, as on TV, instead of
  // filling the screen.
  // How much bigger than life every figure in this shot is drawn: one number for the whole shot, so the player at the aim point is about MIN_PLAYER
  // tall on a wide shot and perspective holds (someone on the far touchline stays smaller than someone on the near one). It used to be a floor per
  // figure, which drew everyone on the far side of a wide shot at the same size as the near side, up to three times too big next to the boards.
  const aimH = focal * 1.85 / Math.max(1, fl), boost = clamp(MIN_PLAYER / aimH, 1, MAX_BOOST);
  const cap = Math.max(MIN_PLAYER * 1.25, capMul * aimH * boost);   // capMul: how much bigger than that a camera allows (the free-kick camera lets the taker loom)
  // World point -> camera space [right, up, depth].
  const toCam = (x, y, z = 0) => {
    const v0 = x - C[0], v1 = y - C[1], v2 = z - C[2];
    return [v0 * r[0] + v1 * r[1] + v2 * r[2], v0 * u[0] + v1 * u[1] + v2 * u[2], v0 * f[0] + v1 * f[1] + v2 * f[2]];
  };
  const proj = ([xc, yc, zc]) => [W / 2 + focal * xc / zc, H / 2 - focal * yc / zc, focal / zc];
  // B-36: the calls a frame makes thousands of times work in plain numbers. Making small arrays for each point came to about 15 MB of rubbish a second, and clearing it up
  // froze the picture every so often.
  const [C0, C1, C2] = C, [r0, r1] = r, [u0, u1, u2] = u, [f0, f1, f2] = f, cx = W / 2, cy = H / 2;
  return {
    focal, C, T, fov: fovDeg, cap, boost,
    p(x, y, z = 0) {
      const a = x - C0, b = y - C1, d = z - C2, zc = a * f0 + b * f1 + d * f2;
      if (zc < NEAR) return null;
      const s = focal / zc;
      return [cx + s * (a * r0 + b * r1), cy - s * (a * u0 + b * u1 + d * u2), s];
    },
    // Adds the line a to b to the context's path, clipped against the near plane.
    addSeg(c, a, b) {
      const a0 = a[0] - C0, a1 = a[1] - C1, a2 = (a.length > 2 ? a[2] : 0) - C2, b0 = b[0] - C0, b1 = b[1] - C1, b2 = (b.length > 2 ? b[2] : 0) - C2;
      let ax = a0 * r0 + a1 * r1, ay = a0 * u0 + a1 * u1 + a2 * u2, az = a0 * f0 + a1 * f1 + a2 * f2, bx = b0 * r0 + b1 * r1, by = b0 * u0 + b1 * u1 + b2 * u2, bz = b0 * f0 + b1 * f1 + b2 * f2;
      if (az < NEAR && bz < NEAR) return;
      if (az < NEAR) { const t = (NEAR - az) / (bz - az); ax += (bx - ax) * t; ay += (by - ay) * t; az = NEAR; }
      else if (bz < NEAR) { const t = (NEAR - bz) / (az - bz); bx += (ax - bx) * t; by += (ay - by) * t; bz = NEAR; }
      const sa = focal / az, sb = focal / bz;
      c.moveTo(cx + sa * ax, cy - sa * ay); c.lineTo(cx + sb * bx, cy - sb * by);
    },
    // Adds a polygon to the context's path. False (nothing added) if any corner is behind the camera: poly() clips that case.
    addPoly(c, pts) {
      const n = pts.length;
      for (let i = 0; i < n; i++) { const q = pts[i]; if ((q[0] - C0) * f0 + (q[1] - C1) * f1 + ((q.length > 2 ? q[2] : 0) - C2) * f2 < NEAR) return false; }
      for (let i = 0; i < n; i++) {
        const q = pts[i], a = q[0] - C0, b = q[1] - C1, d = (q.length > 2 ? q[2] : 0) - C2, s = focal / (a * f0 + b * f1 + d * f2), sx = cx + s * (a * r0 + b * r1), sy = cy - s * (a * u0 + b * u1 + d * u2);
        if (i) c.lineTo(sx, sy); else c.moveTo(sx, sy);
      }
      return true;
    },
    // The way a player at (x, y) facing (hx, hy) turns to this camera: 0 = his front to the camera, PI = his back, PI/2 = he faces the right of the screen.
    turn(x, y, hx, hy) { const a = toCam(x, y, 0), b = toCam(x + hx, y + hy, 0); return Math.atan2(b[0] - a[0], -(b[2] - a[2])); },
    // Polygon clipped against the near plane (so shapes partly behind the camera still draw).
    poly(pts) {
      const inp = pts.map(([x, y, z = 0]) => toCam(x, y, z)), out = [];
      for (let i = 0; i < inp.length; i++) {
        const a = inp[i], b = inp[(i + 1) % inp.length], ain = a[2] >= NEAR, bin = b[2] >= NEAR;
        if (ain) out.push(a);
        if (ain !== bin) { const t = (NEAR - a[2]) / (b[2] - a[2]); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, NEAR]); }
      }
      return out.map(proj);
    },
    // Line segment clipped against the near plane; null if entirely behind.
    seg(a, b) {
      let A = toCam(...a), B = toCam(...b);
      if (A[2] < NEAR && B[2] < NEAR) return null;
      if (A[2] < NEAR) { const t = (NEAR - A[2]) / (B[2] - A[2]); A = [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, NEAR]; }
      if (B[2] < NEAR) { const t = (NEAR - B[2]) / (A[2] - B[2]); B = [B[0] + (A[0] - B[0]) * t, B[1] + (A[1] - B[1]) * t, NEAR]; }
      return [proj(A), proj(B)];
    },
  };
}

// ---------------------------------------------------------------- camera rigs (B-33)
// Cameras where a TV crew puts them. They stay put and pan, tilt and zoom to follow play, instead of sliding along beside it at one height
// (which looked flat, and let anyone near a low camera fill the screen). width: how many metres across the picture is where it looks.
const GANTRY = [52.5, 91, 20];    // the main camera: on the halfway line, at the front of the main stand's upper tier, 23 m back from the touchline and 20 m up
const fovFor = (C, T, width) => 2 * Math.atan(width / 2 / Math.max(1, Math.hypot(T[0] - C[0], T[1] - C[1], T[2] - C[2]))) * 180 / Math.PI;
const aim = (C, T, width, capMul) => makeCamAt(C, T, fovFor(C, T, width), capMul);
const RIG = {
  // the main camera, panning from the gantry
  gantry: (tx, ty, width = 34) => aim(GANTRY, [tx, ty, 0], width),
  // low on the main stand at the 18-yard line nearest the play: looks across the box at an angle
  low18: (gx, tx, ty, width = 30) => aim([gx === 0 ? 16.5 : 88.5, 90, 9], [tx, ty, 0.8], width),
  // high behind the goal, well back (the keeper is never under the lens)
  goalHigh: (gx, tx, ty, width = 34) => { const s = gx === 105 ? 1 : -1; return aim([gx + s * 30, 34 + (ty - 34) * 0.25, 15], [tx, ty, 0.5], width); },
  // the reverse angle, from high in the far stand (replays only: left and right swap, as on TV)
  reverse: (tx, ty, width = 34) => aim([clamp(tx, 20, 85), -34, 19], [tx, ty, 0], width),
  // the cable camera, above and behind the attack, looking the way it goes
  cable: (bx, by, dir) => aim([clamp(bx - dir * 16, -5, 110), clamp(by + 4, 4, 64), 17], [clamp(bx + dir * 9, 0, 105), by, 0], 34),
  // a close-up from the touchline on the camera's side, on a long lens (a celebration, the referee, a tackle): the same framing as a camera standing near
  // the players, but from far enough back that nobody between it and them fills the screen. width: metres across the picture at the subject; z: the height it looks at.
  pitchside: (tx, ty, width = 16, z = 1.1) => aim([clamp(tx, -5, 110), 78, 9], [tx, ty, z], width),
  // behind a free kick taker, looking over the ball and the wall at the goal: far enough back and aimed low enough that the ball, the wall and the goal are all in the picture
  // (ex, ey: the kick; bx, by: where the ball is now, which it turns to follow once the kick is taken)
  kicker: (ex, ey, gx, bx = ex, by = ey) => { const dx = ex - gx, dy = ey - 34, d = Math.hypot(dx, dy) || 1; return aim([ex + dx / d * 14, ey + dy / d * 14, 3.6], [lerp(bx, gx, 0.45), lerp(by, 34, 0.45), 0.6], 26, 3.2); },   // the taker, close to the lens, is the shot: he looms large rather than fading
};
// A blend between two cameras (position, aim and zoom), for moves from one to another without a cut.
function lerpCam(A, B, k) {
  const L = (a, b) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
  return makeCamAt(L(A.C, B.C), L(A.T, B.T), lerp(A.fov, B.fov, k));
}

// ---------------------------------------------------------------- what never moves
// The pitch's markings, stands and goals in metres, worked out once. (They were made again for every frame.)
const arcPts = (cx, cy, r, a0, a1, n = 40) => { const out = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } return out; };
const GRASS = [[-7, -6], [112, -6], [112, 74], [-7, 74]];
const MOW = Array.from({ length: 12 }, (_, i) => [[i * 8.75, 0], [(i + 1) * 8.75, 0], [(i + 1) * 8.75, 68], [i * 8.75, 68]]);
const TOUCHLINES = [[0, 0], [105, 0], [105, 68], [0, 68]], HALFWAY = [[52.5, 0], [52.5, 68]], CENTRE_CIRCLE = arcPts(52.5, 34, 9.15, 0, Math.PI * 2, 60);
const spotRing = (x, y) => ({ x, y, ring: arcPts(x, y, 0.3, 0, Math.PI * 2, 18) });
const CENTRE_SPOT = spotRing(52.5, 34), ARC_A = Math.acos(5.5 / 9.15);
const CORNERS = [[0, 0], [105, 0], [105, 68], [0, 68]];   // where the corner flags stand (S-50)
const CORNER_ARCS = [[0, 0, 0], [105, 0, 1], [105, 68, 2], [0, 68, 3]].map(([x, y, q]) => arcPts(x, y, 1, q * Math.PI / 2, (q + 1) * Math.PI / 2, 10));   // S-49
const BOXES = [[0, 1], [105, -1]].map(([x0, s]) => ({
  big: [[x0, 13.84], [x0 + s * 16.5, 13.84], [x0 + s * 16.5, 54.16], [x0, 54.16]],
  small: [[x0, 24.84], [x0 + s * 5.5, 24.84], [x0 + s * 5.5, 43.16], [x0, 43.16]],
  arc: arcPts(x0 + s * 11, 34, 9.15, s > 0 ? -ARC_A : Math.PI - ARC_A, s > 0 ? ARC_A : Math.PI + ARC_A, 24),
  spot: spotRing(x0 + s * 11, 34),
}));
// B-33: a full bowl. The stands rise to about 30 m and wrap round the corners, so a camera panning towards a corner or an end sees crowd, not empty dark
// (the old ones were 12 to 14 m high and stopped at the corners). The near side, where the gantry sits, stays low: it is under and behind the cameras.
const STANDS = [
  [[-50, -6, 0], [155, -6, 0], [155, -48, 32], [-50, -48, 32]],     // far side
  [[-7, -48, 0], [-7, 116, 0], [-50, 116, 30], [-50, -48, 30]],      // left end
  [[112, -48, 0], [112, 116, 0], [155, 116, 30], [155, -48, 30]],    // right end
  [[-50, 74, 0], [155, 74, 0], [155, 94, 14], [-50, 94, 14]],        // near side
];
const goalLines = gx => {
  const s = gx === 0 ? -1 : 1, d = 2, net = [];
  for (let i = 0; i <= 6; i++) { const y = GOAL_Y1 + (GOAL_Y2 - GOAL_Y1) * i / 6; net.push([[gx, y, GOAL_H], [gx + s * d, y, GOAL_H * 0.7], [gx + s * d, y, 0]]); }
  for (let i = 0; i <= 4; i++) { const z = GOAL_H * i / 4; net.push([[gx + s * d, GOAL_Y1, z * 0.7], [gx + s * d, GOAL_Y2, z * 0.7]]); }
  return { net, frame: [[gx, GOAL_Y1, 0], [gx, GOAL_Y1, GOAL_H], [gx, GOAL_Y2, GOAL_H], [gx, GOAL_Y2, 0]] };
};
const GOALS = new Map([[0, goalLines(0)], [105, goalLines(105)]]);

// ---------------------------------------------------------------- highlight selection

function attackStart(d, e) {
  const same = d.events.filter(x => x.poss === e.poss && x.t <= e.t);
  const first = same.length ? same[0].t : e.t - 8;
  return clamp(first - 1.5, e.t - 13, e.t - 5);
}

// Card moments need time after the foul for the referee to arrive and show the card (ref cam).
export const CARD_AFTER = 6.5;
// A second yellow plays out as two cards: the yellow goes up, comes down, the referee reaches into his pocket, then the red goes up.
export const RED_AT = 2.75, SECOND_EXTRA = 2.6;   // seconds after the first card goes up that the red goes up; extra time the shot stays on him
function secondCardPhase(s) {
  if (s < 0) return { up: 0, col: null };
  if (s < 0.25) return { up: easeOut(s / 0.25), col: 'yellow' };
  if (s < 1.7) return { up: 1, col: 'yellow' };
  if (s < 2.15) { const u = 1 - easeInOut((s - 1.7) / 0.45); return { up: u, col: u > 0.12 ? 'yellow' : null }; }
  if (s < RED_AT) return { up: 0, col: null, reach: (s - 2.15) / (RED_AT - 2.15) };
  if (s < RED_AT + 0.25) return { up: easeOut((s - RED_AT) / 0.25), col: 'red' };
  return { up: 1, col: 'red' };
}
// Most of each kind of moment in one video, so it isn't wall-to-wall saves.
const KIND_CAP = { save: 3, chance: 4, woodwork: 3, yellow: 3, red: 2, goal: 99 };

export function planHighlights(d, targetSeconds = 180) {
  const shots = d.events.filter(e => e.type === 'shot');
  const cand = [];
  for (const e of d.events) {
    if (e.type === 'goal') {
      const shot = shots.find(s => s.id === e.shot) || null;
      cand.push({ kind: 'goal', score: 100 + e.t / 1e4, t: e.t, t0: attackStart(d, shot || e), t1: e.t + 4.5, e, shot });
    } else if (e.type === 'shot' && e.outcome !== 'goal') {
      // Only genuine chances: a real save from a good opening, a big miss, or the woodwork.
      const wood = e.outcome === 'woodwork';
      const save = e.outcome === 'saved' && e.xg >= 0.12;
      const chance = e.outcome !== 'saved' && e.xg >= 0.2;
      if (wood || save || chance) cand.push({ kind: wood ? 'woodwork' : save ? 'save' : 'chance', score: 30 + e.xg * 70 + (wood ? 25 : 0), t: e.t, t0: attackStart(d, e), t1: e.t + 2.8, e });
      // A quiet match (B-23): lesser shots held back, used only if the genuine moments leave the video short.
      else if (e.xg >= (e.outcome === 'saved' ? 0.04 : 0.08)) cand.push({ kind: e.outcome === 'saved' ? 'save' : 'chance', minor: true, score: 10 + e.xg * 70, t: e.t, t0: attackStart(d, e), t1: e.t + 2.8, e });
    } else if (e.type === 'card') {
      const red = e.card !== 'yellow';
      const foul = [...d.events].reverse().find(f => f.type === 'foul' && f.player === e.player && f.t <= e.t + 0.01 && e.t - f.t < 3);
      const ft = foul ? foul.t : e.t;
      cand.push({ kind: red ? 'red' : 'yellow', score: red ? 60 : 32, t: ft, t0: ft - 6, t1: ft + CARD_AFTER + (e.card === 'second_yellow' ? SECOND_EXTRA : 0), e, foul });
    }
  }
  const fixed = 4.5 + 4.5 + 3.5 + 9 + 5.5 + 4.5;   // intro, versus, half-time, full-time, motm, outro
  let budget = targetSeconds - fixed;
  const picked = [], used = {};
  // B-14: every goal, red card and penalty is always shown, however long that makes the video (a 9-9 game runs well past three
  // minutes). Only the extras (saves, chances, woodwork, yellows) are fitted into what's left of the target length.
  const must = c => c.kind === 'goal' || c.kind === 'red' || c.e.subtype === 'penalty';
  for (const c of cand.filter(must).sort((a, b) => a.t - b.t)) {
    if (picked.some(p => c.t >= p.t0 && c.t <= p.t1)) continue;   // already on screen in another clip
    picked.push(c); budget -= c.t1 - c.t0; used[c.kind] = (used[c.kind] || 0) + 1;
  }
  // B-23: no three-minute limit. Every genuine save, chance, woodwork and booking goes in (up to KIND_CAP of each kind, so it isn't wall-to-wall), however long the video
  // gets, and nothing is sped up to fit. If that still leaves it short of the target, the lesser shots are added too.
  const extras = list => {
    for (const c of list.sort((a, b) => b.score - a.score)) {
      if ((used[c.kind] || 0) >= KIND_CAP[c.kind] + (c.minor ? 2 : 0)) continue;
      if (picked.some(p => c.t0 < p.t1 + 1 && c.t1 > p.t0 - 1)) continue;   // overlaps another clip
      picked.push(c); budget -= c.t1 - c.t0; used[c.kind] = (used[c.kind] || 0) + 1;
    }
  };
  extras(cand.filter(c => !must(c) && !c.minor));
  if (budget > targetSeconds * 0.4) extras(cand.filter(c => c.minor));
  picked.sort((a, b) => a.t - b.t);
  // Spare time (only when the video is still short of the target): widen clips a little, never speeding anything up.
  const spare = Math.max(0, budget);
  const each = picked.length ? Math.min(8, spare / picked.length) : 0;
  picked.forEach(c => {
    const per = d.periods.find(p => p.start_t <= c.t && (p.end_t ?? 1e9) >= c.t) || d.periods[0];
    c.t0 = Math.max(c.t0 - each * 0.7, per.start_t + 1);
    c.t1 = Math.min(c.t1 + each * 0.3, (per.end_t ?? c.t1 + 99) - 0.5);
  });
  // Keep clips apart after widening.
  for (let i = 1; i < picked.length; i++) picked[i].t0 = Math.max(picked[i].t0, picked[i - 1].t1 + 0.5);
  return picked;
}

// ---------------------------------------------------------------- timeline

function buildTimeline(d, clips) {
  const segs = [];
  const add = s => { s.start = segs.length ? segs[segs.length - 1].end : 0; s.end = s.start + s.dur; segs.push(s); };
  add({ type: 'intro', dur: 4.5 });
  add({ type: 'versus', dur: 4.5 });
  const half2 = d.periods[1]?.start_t ?? Infinity;
  let htDone = false;
  for (const c of clips) {
    if (!htDone && c.t >= half2 && clips.some(x => x.t < half2)) { add({ type: 'halftime', dur: 3.5 }); htDone = true; }
    add({ type: 'clip', dur: c.t1 - c.t0, t0: c.t0, speed: 1, clip: c });
  }
  add({ type: 'fulltime', dur: 9 });
  add({ type: 'motm', dur: 5.5 });
  add({ type: 'outro', dur: 4.5 });
  return segs;
}

// ---------------------------------------------------------------- renderer

// frame(T) returns a canvas of W*scale × H*scale. Everything is drawn in W×H units on a scaled
// context, so a smaller scale (e.g. 0.5 on phones) just renders fewer pixels. Export uses scale 1.
export class HighlightsRenderer {
  constructor(data, { season, fixture, assets, scale = 1, kitArt = null, hats = null, festive = null }) {
    this.kitArt = kitArt;
    this.hats = hats;   // S-53 Advent Santa hats: { home, away } true for a side whose club wears Santa hats this December
    this.festive = festive;   // S-53 Advent goal graphic: { home, away } true for a side whose goals get the festive full-screen GOAL
    this.d = data; this.fr = new Frames(data); this.efx = buildEffects(data, this.fr); this.season = season; this.fx = fixture; this.A = assets;
    this.home = data.teams.home; this.away = data.teams.away;
    this.hc = safeColour(kitArt?.home?.field?.main || this.home.colour); this.ac = safeColour(kitArt?.away?.field?.main || this.away.colour);   // the shirt each side wears in this match; a club with no kit uses its colour
    const shirt = (side, main) => ({ shirt: kitArt?.[side]?.field?.design?.colours || [main], club: safeColour(this[side].colour) });
    [this.hbar, this.abar] = barPair(shirt('home', this.hc), shirt('away', this.ac));   // B-65: the same two sides on the stat bars, where a black shirt would not show
    this.nHome = this.home.lineup.length;
    this.names = Object.fromEntries(data.players.map(p => [p.id, p.name]));
    this.clips = planHighlights(data);
    this.segs = buildTimeline(data, this.clips);
    this.duration = this.segs[this.segs.length - 1].end;
    this.goals = data.events.filter(e => e.type === 'goal');
    this.scale = clamp(+scale || 1, 0.1, 2);
    this.cv = document.createElement('canvas'); this.cv.width = Math.round(W * this.scale); this.cv.height = Math.round(H * this.scale);
    this.c = this.cv.getContext('2d');
    this.camState = new Map();
    this.trail = [];
    this.gkIdx = new Set(data.players.filter(p => p.slot === 'GK').map(p => p.idx));
    // A substitute (the backup keeper, on when the keeper is sent off) isn't drawn before he comes on.
    const idxOf = new Map(data.players.map(p => [p.id, p.idx]));
    this.onAt = new Map((data.events || []).filter(e => e.type === 'substitution').map(e => [idxOf.get(e.player), e.t]));
  }
  benched(i, t) { const on = this.onAt?.get(i); return on != null && t < on; }

  // Change the drawing resolution without rebuilding anything (the camera and director plans don't depend on it).
  // Lite drawing (B-33, for slow phones): the player turns it on for touch devices and for anything struggling to keep up. The stands are plain colour with
  // tier lines instead of the crowd texture (the texture over the whole bowl cost about 30 ms a frame on a slow phone), the advertising boards are drawn in
  // fewer slices, and no shadow is blurred (each blur is a costly pass on a phone's graphics). The picture is the same, a little plainer.
  setLite(on) {
    on = !!on; if (on === this.lite) return;
    this.lite = on;
    const c = this.c, proto = Object.getPrototypeOf(c), d = Object.getOwnPropertyDescriptor(proto, 'shadowBlur');
    if (on && d) Object.defineProperty(c, 'shadowBlur', { configurable: true, get: () => d.get.call(c), set: v => d.set.call(c, 0) });
    else delete c.shadowBlur;
  }
  setScale(s) {
    s = clamp(+s || 1, 0.1, 2);
    if (s === this.scale) return;
    this.scale = s;
    this.cv.width = Math.round(W * s); this.cv.height = Math.round(H * s);
  }

  segAt(T) { return this.segs.find(s => T >= s.start && T < s.end) || this.segs[this.segs.length - 1]; }

  scoreAt(t) {
    const sc = [0, 0];
    for (const g of this.goals) if (g.t <= t) sc[g.team === this.home.code ? 0 : 1]++;
    return sc;
  }
  // The clock runs on through added time (46:12, 93:56); addedAt() gives the "+4" shown under it.
  clockAt(t) {
    const p = [...this.d.periods].reverse().find(p => p.start_t <= t + 1e-6) || this.d.periods[0];
    const el = Math.max(0, t - p.start_t), base = { 1: 0, 2: 45, 3: 90, 4: 105 }[p.period] || 0;   // S-52: 3 and 4 are extra time
    const m = Math.floor(el / 60) + base, s = Math.floor(el % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  addedAt(t) {
    const p = [...this.d.periods].reverse().find(p => p.start_t <= t + 1e-6) || this.d.periods[0];
    return p && t - p.start_t >= (p.period > 2 ? 900 : 2700) && p.added_minutes ? p.added_minutes : 0;
  }
  // The fourth official's board under the clock of the score bug (x, y = the bug's corner).
  addedBoard(x, y, t) {
    const n = this.addedAt(t);
    if (!n) return;
    this.pill(x + 450, y + 56, 76, 32, 'rgba(6,26,56,0.9)', 8);
    this.text(`+${n}`, x + 488, y + 81, { size: 22, weight: 900, align: 'center', colour: LIME });
  }

  // Draw the video frame at output time T (seconds).
  draw(T) {
    const s = this.segAt(T), local = T - s.start, c = this.c;
    c.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    c.save();
    c.clearRect(0, 0, W, H);
    switch (s.type) {
      case 'intro': this.drawIntro(local, s); break;
      case 'versus': this.drawVersus(local, s); break;
      case 'clip': case 'replay': this.drawClip(s, local); break;
      case 'halftime': this.drawHalftime(local, s); break;
      case 'fulltime': this.drawFulltime(local, s); break;
      case 'motm': this.drawMotm(local, s); break;
      case 'outro': this.drawOutro(local, s); break;
    }
    c.restore();
    this.drawTransition(T);
    if (!['intro', 'outro'].includes(s.type)) this.drawBug();
  }

  // ------------------------------------------------ backgrounds and text

  bg(tint = 0.78) {
    const c = this.c, img = this.A.title;
    c.fillStyle = DARK; c.fillRect(0, 0, W, H);
    if (img) {
      const r = Math.max(W / img.width, H / img.height);
      c.drawImage(img, (W - img.width * r) / 2, (H - img.height * r) / 2, img.width * r, img.height * r);
      // Blue duotone, so the stadium photo sits in the brand colours.
      c.save(); c.globalCompositeOperation = 'color'; c.fillStyle = '#1565c0'; c.fillRect(0, 0, W, H); c.restore();
    }
    c.fillStyle = `rgba(6,26,56,${tint})`; c.fillRect(0, 0, W, H);
    this.grid();
  }
  grid() {
    const c = this.c; c.strokeStyle = 'rgba(255,255,255,0.035)'; c.lineWidth = 1;
    c.beginPath();
    for (let x = 0; x <= W; x += 48) { c.moveTo(x + 0.5, 0); c.lineTo(x + 0.5, H); }
    for (let y = 0; y <= H; y += 48) { c.moveTo(0, y + 0.5); c.lineTo(W, y + 0.5); }
    c.stroke();
  }
  text(str, x, y, { size = 40, weight = 800, colour = '#fff', align = 'left', italic = false, spacing = 0, shadow = 0, alpha = 1, base = 'alphabetic' } = {}) {
    const c = this.c; c.save();
    c.globalAlpha *= alpha;
    c.font = `${weight} ${size}px ${FONT}`; c.fillStyle = colour; c.textAlign = align; c.textBaseline = base;
    if ('letterSpacing' in c) c.letterSpacing = `${spacing}px`;
    if (shadow) { c.shadowColor = 'rgba(0,0,0,0.55)'; c.shadowBlur = shadow; c.shadowOffsetY = shadow / 3; }
    if (italic) { c.translate(x, y); c.transform(1, 0, -0.18, 1, 0, 0); c.fillText(str, 0, 0); } else c.fillText(str, x, y);
    c.restore();
  }
  // A football drawn as a shape, centred at (cx, cy) with diameter d. (The ball emoji is drawn by each device's own font and
  // looks different everywhere; this is the same ball as the icons in the Game centre.)
  ball(cx, cy, d, alpha = 1) {
    const c = this.c; c.save(); c.globalAlpha *= alpha;
    c.translate(cx - d / 2, cy - d / 2); c.scale(d / 24, d / 24);
    c.fillStyle = '#fff'; c.fill(new Path2D('M16.93 17.12L16.13 15.76L17.59 11.39L19 10.92L20 11.67C20 11.7 20 11.75 20 11.81C20 11.88 20.03 11.94 20.03 12C20.03 13.97 19.37 15.71 18.06 17.21L16.93 17.12M9.75 15L8.38 10.97L12 8.43L15.62 10.97L14.25 15H9.75M12 20.03C11.12 20.03 10.29 19.89 9.5 19.61L8.81 18.1L9.47 17H14.58L15.19 18.1L14.5 19.61C13.71 19.89 12.88 20.03 12 20.03M5.94 17.21C5.41 16.59 4.95 15.76 4.56 14.75C4.17 13.73 3.97 12.81 3.97 12C3.97 11.94 4 11.88 4 11.81C4 11.75 4 11.7 4 11.67L5 10.92L6.41 11.39L7.87 15.76L7.07 17.12L5.94 17.21M11 5.29V6.69L7 9.46L5.66 9.04L5.24 7.68C5.68 7 6.33 6.32 7.19 5.66S8.87 4.57 9.65 4.35L11 5.29M14.35 4.35C15.13 4.57 15.95 5 16.81 5.66C17.67 6.32 18.32 7 18.76 7.68L18.34 9.04L17 9.47L13 6.7V5.29L14.35 4.35M4.93 4.93C3 6.89 2 9.25 2 12S3 17.11 4.93 19.07 9.25 22 12 22 17.11 21 19.07 19.07 22 14.75 22 12 21 6.89 19.07 4.93 14.75 2 12 2 6.89 3 4.93 4.93Z'));
    c.restore();
  }
  // A scorer's line: a ball, then the text, the pair centred on x.
  scorerLine(str, x, y, { size = 27, alpha = 1 } = {}) {
    const c = this.c; c.save();
    c.font = `700 ${size}px ${FONT}`; if ('letterSpacing' in c) c.letterSpacing = '0px';
    const w = c.measureText(str).width; c.restore();
    const d = size * 0.95, gap = size * 0.35, x0 = x - (d + gap + w) / 2;
    this.ball(x0 + d / 2, y - size * 0.33, d, alpha);
    this.text(str, x0 + d + gap, y, { size, weight: 700, align: 'left', alpha });
  }
  // Draw a picture centred at (cx, cy), as large as fits inside w x h WITHOUT changing its shape (the crests aren't square).
  fitImg(img, cx, cy, w, h, aspect) {
    const iw = aspect ? aspect * 100 : (img.naturalWidth || img.width || 1), ih = aspect ? 100 : (img.naturalHeight || img.height || 1), s = Math.min(w / iw, h / ih);
    this.c.drawImage(img, cx - iw * s / 2, cy - ih * s / 2, iw * s, ih * s);
  }
  leagueFit(cx, cy, w, h) { this.fitImg(this.A.league, cx, cy, w, h, LEAGUE_ASPECT); }
  logoAt(team, x, y, size, alpha = 1) {
    const c = this.c, img = this.A.logos[team.code];
    c.save(); c.globalAlpha *= alpha;
    if (img) this.fitImg(img, x, y, size, size);
    else {
      c.fillStyle = safeColour(team.colour); c.beginPath(); c.arc(x, y, size / 2, 0, Math.PI * 2); c.fill();
      this.text(team.code, x, y + size * 0.12, { size: size * 0.32, weight: 900, align: 'center', colour: onColour(team.colour) });
    }
    c.restore();
  }
  pill(x, y, w, h, fill, r = h / 2) {   // r may be one radius or four ([top-left, top-right, bottom-right, bottom-left])
    const c = this.c; c.beginPath(); c.roundRect(x, y, w, h, r); c.fillStyle = fill; c.fill();
  }
  limeGrad(x0, y0, x1, y1) { const g = this.c.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, YEL); g.addColorStop(1, LIME2); return g; }

  // ------------------------------------------------ cards

  drawIntro(t) {
    const c = this.c;
    this.bg(0.86);
    // Light sweep
    const sx = lerp(-600, W + 600, easeInOut(t / 2.2));
    const g = c.createLinearGradient(sx - 300, 0, sx + 300, 0);
    g.addColorStop(0, 'rgba(66,165,245,0)'); g.addColorStop(0.5, 'rgba(66,165,245,0.16)'); g.addColorStop(1, 'rgba(66,165,245,0)');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    // Diagonal brand bars
    c.save(); c.translate(W / 2, H / 2); c.rotate(-0.35);
    for (let i = 0; i < 3; i++) {
      const w = lerp(0, W * 1.6, easeOut((t - 0.1 * i) / 0.9));
      c.fillStyle = i === 1 ? this.limeGrad(-w / 2, 0, w / 2, 0) : `rgba(66,165,245,${0.08 + i * 0.04})`;
      c.fillRect(-w / 2, -260 + i * 170 + (i === 1 ? 70 : 0), w, i === 1 ? 14 : 60);
    }
    c.restore();
    const k = easeOut((t - 0.4) / 0.8);
    if (this.A.league) {
      c.save(); c.shadowColor = 'rgba(66,165,245,0.6)'; c.shadowBlur = 60 * k;
      const s = 260 * (0.6 + 0.4 * k); c.globalAlpha = k;
      this.leagueFit((W / 2 - s / 2) + (s) / 2, (H / 2 - 190 - s / 2 + 60) + (s) / 2, s, s); c.restore();
    }
    const a = easeOut((t - 1.0) / 0.7);
    this.text('vLEAGUE', W / 2, H / 2 + 150, { size: 104, weight: 900, align: 'center', spacing: 6 * a, alpha: a, shadow: 20 });
    const b = easeOut((t - 1.5) / 0.7);
    const L = this.look();
    this.text(`${L.big.toUpperCase()}${L.small ? `  ·  ${L.small.toUpperCase()}` : ''}  ·  HIGHLIGHTS`, W / 2, H / 2 + 225, { size: 34, weight: 800, align: 'center', colour: LIME, spacing: 5, alpha: b });
    this.fadeOut(t, 4.5, 0.35);
  }

  drawVersus(t) {
    const c = this.c;
    c.fillStyle = DARK; c.fillRect(0, 0, W, H);
    const split = W / 2 + Math.sin(t * 0.6) * 10, slant = 180;
    const k = easeOut(t / 0.7);
    for (const [side, col] of [[0, this.hc], [1, this.ac]]) {
      c.save(); c.beginPath();
      if (side === 0) { c.moveTo(0, 0); c.lineTo(split + slant / 2, 0); c.lineTo(split - slant / 2, H); c.lineTo(0, H); }
      else { c.moveTo(W, 0); c.lineTo(split + slant / 2 + 6, 0); c.lineTo(split - slant / 2 + 6, H); c.lineTo(W, H); }
      c.closePath(); c.clip();
      const g = c.createLinearGradient(side ? W : 0, 0, split, H);
      g.addColorStop(0, col); g.addColorStop(1, DARK);
      c.globalAlpha = 0.85; c.fillStyle = g; c.fillRect(0, 0, W, H); c.globalAlpha = 1;
      this.stripes(t, 0.35);
      const team = side ? this.away : this.home, wm = this.A.logosAlt[team.code] || this.A.logos[team.code];
      if (wm) { c.globalAlpha = 0.08; const s = 900; c.translate(side ? W - 300 : 300, H / 2); c.rotate(side ? 0.35 : -0.35); this.fitImg(wm, 0, 0, s, s); }
      c.restore();
    }
    this.grid();
    const off = (1 - k) * 500;
    for (const [side, team] of [[0, this.home], [1, this.away]]) {
      const x = side ? W * 0.75 + off : W * 0.25 - off;
      c.save(); c.shadowColor = 'rgba(0,0,0,.6)'; c.shadowBlur = 40; this.logoAt(team, x, H / 2 - 70, 330); c.restore();
      this.text(team.name.toUpperCase(), x, H / 2 + 175, { size: 62, weight: 900, align: 'center', shadow: 16, italic: true });
      this.text(team.code, x, H / 2 + 230, { size: 30, weight: 800, align: 'center', colour: 'rgba(255,255,255,.7)', spacing: 8 });
    }
    const v = easeOut((t - 0.5) / 0.5);
    c.save(); c.translate(W / 2, H / 2 - 60); c.scale(0.6 + 0.4 * v, 0.6 + 0.4 * v); c.globalAlpha = v;
    this.pill(-95, -95, 190, 190, this.limeGrad(-95, -95, 95, 95), 95);
    this.text('VS', 0, 38, { size: 110, weight: 900, align: 'center', colour: '#fff', italic: true });
    c.restore();
    const k0 = kickoff(this.fx || {});
    const when = k0 ? k0.toLocaleString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' }) : '';
    this.text(`${[this.look().big, this.look().small].filter(Boolean).join('  ·  ').toUpperCase()}${when ? '  ·  ' + when.toUpperCase() : ''}`, W / 2, H - 90, { size: 30, weight: 800, align: 'center', spacing: 4, alpha: easeOut((t - 0.8) / 0.6) });
  }

  stripes(t, alpha) {
    const c = this.c; c.save(); c.globalAlpha *= alpha; c.strokeStyle = 'rgba(255,255,255,0.10)'; c.lineWidth = 4;
    const off = (t * 40) % 80;
    c.beginPath();
    for (let x = -H; x < W + H; x += 80) { c.moveTo(x + off, H); c.lineTo(x + off + H, 0); }
    c.stroke(); c.restore();
  }

  fadeOut(t, dur, len) { const a = seg01(t, dur - len, dur); if (a > 0) { this.c.fillStyle = `rgba(0,0,0,${a})`; this.c.fillRect(0, 0, W, H); } }

  drawHalftime(t) {
    this.bg(0.84); this.stripes(t, 0.5);
    const half2 = this.d.periods[1]?.start_t ?? 0;
    const sc = this.scoreAt(half2 - 1);
    const k = easeOut(t / 0.6);
    this.text('HALF-TIME', W / 2, 330, { size: 46, weight: 900, align: 'center', colour: LIME, spacing: 10, alpha: k });
    this.scoreLine(sc, 560, k);
  }

  scoreLine(sc, y, k = 1) {
    const c = this.c;
    this.logoAt(this.home, W / 2 - 520, y - 40, 190, k);
    this.logoAt(this.away, W / 2 + 520, y - 40, 190, k);
    this.pill(W / 2 - 230, y - 150, 460, 200, 'rgba(255,255,255,0.96)', 28);
    this.text(`${sc[0]}  -  ${sc[1]}`, W / 2, y + 12, { size: 150, weight: 900, align: 'center', colour: DARK });
    this.text(this.home.name.toUpperCase(), W / 2 - 520, y + 110, { size: 34, weight: 900, align: 'center', alpha: k });
    this.text(this.away.name.toUpperCase(), W / 2 + 520, y + 110, { size: 34, weight: 900, align: 'center', alpha: k });
    c.globalAlpha = 1;
  }

  drawFulltime(t) {
    const c = this.c;
    this.bg(0.86); this.stripes(t, 0.4);
    const k = easeOut(t / 0.6);
    this.text('FULL-TIME', W / 2, 150, { size: 50, weight: 900, align: 'center', colour: LIME, spacing: 12, alpha: k });
    this.scoreLine([this.d.result.home, this.d.result.away], 380, k);
    // Scorers
    const list = side => this.goals.filter(g => g.team === (side ? this.away.code : this.home.code))   // B-51: own goals count for the team in g.team
       
      .map(g => `${lastName(this.names[g.scorer])} ${g.minute}'${g.own_goal ? ' (OG)' : ''}`);
    const a = easeOut((t - 0.6) / 0.6);
    list(0).slice(0, 4).forEach((s, i) => this.scorerLine(s, W / 2 - 520, 555 + i * 38, { alpha: a }));
    list(1).slice(0, 4).forEach((s, i) => this.scorerLine(s, W / 2 + 520, 555 + i * 38, { alpha: a }));
    // Stat bars, centred under the score
    const st = this.d.stats.teams;
    const rows = [['POSSESSION %', 'possession'], ['xG', 'xg'], ['SHOTS', 'shots'], ['ON TARGET', 'shots_on_target'], ['PASS ACCURACY %', 'pass_accuracy']];
    rows.forEach(([label, key], i) => {
      const y = 530 + i * 102, b = easeOut((t - 1.1 - i * 0.15) / 0.7);
      const [h, aw] = key === 'possession' ? possPair(st.home[key], st.away[key]) : [+st.home[key] || 0, +st.away[key] || 0], tot = h + aw || 1;   // B-39: possession adds up to 100
      this.text(label, W / 2, y, { size: 22, weight: 800, align: 'center', colour: 'rgba(255,255,255,.65)', spacing: 3, alpha: b });
      this.text(String(key === 'possession' ? h : st.home[key]), W / 2 - 330, y + 38, { size: 32, weight: 900, align: 'right', alpha: b });
      this.text(String(key === 'possession' ? aw : st.away[key]), W / 2 + 330, y + 38, { size: 32, weight: 900, alpha: b });
      const bw = 560 * b;
      this.pill(W / 2 - 290, y + 16, 580, 16, 'rgba(255,255,255,0.08)');
      c.fillStyle = this.hbar; c.beginPath(); c.roundRect(W / 2 - bw / 2, y + 16, bw * h / tot, 16, 8); c.fill();
      c.fillStyle = this.abar; c.beginPath(); c.roundRect(W / 2 - bw / 2 + bw * h / tot, y + 16, bw * aw / tot, 16, 8); c.fill();
    });
  }

  drawMotm(t) {
    const c = this.c;
    const ps = this.d.stats.players;
    const id = Object.keys(ps).reduce((b, k) => (!b || ps[k].rating > ps[b].rating ? k : b), null);
    const p = this.d.players.find(x => x.id === id), s = ps[id];
    const team = p.team === this.home.code ? this.home : this.away;
    c.fillStyle = DARK; c.fillRect(0, 0, W, H);
    const g = c.createRadialGradient(W * 0.3, H / 2, 50, W * 0.3, H / 2, 900);
    g.addColorStop(0, safeColour(team.colour)); g.addColorStop(1, DARK);
    c.globalAlpha = 0.55; c.fillStyle = g; c.fillRect(0, 0, W, H); c.globalAlpha = 1;
    this.stripes(t, 0.4); this.grid();
    const k = easeOut(t / 0.7);
    c.save(); c.shadowColor = 'rgba(100,181,246,.55)'; c.shadowBlur = 60; this.logoAt(team, W * 0.3 - (1 - k) * 300, H / 2, 420, k); c.restore();
    const gold = c.createLinearGradient(0, 0, 600, 0); gold.addColorStop(0, '#ffffff'); gold.addColorStop(1, '#bbdefb');   // was gold; white is the brand's accent
    this.text('PLAYER OF THE MATCH', W * 0.52, 360, { size: 40, weight: 900, colour: gold, spacing: 8, alpha: k });
    this.text(p.name.toUpperCase(), W * 0.52 + (1 - k) * 200, 470, { size: 92, weight: 900, italic: true, alpha: k, shadow: 20 });
    this.text(team.name.toUpperCase(), W * 0.52, 530, { size: 30, weight: 800, colour: 'rgba(255,255,255,.7)', spacing: 4, alpha: k });
    const b = easeOut((t - 0.6) / 0.6);
    this.pill(W * 0.52, 575, 200, 110, '#1e88e5', 20);   // Man of the Match rating: mid blue, as in real-world apps
    this.text(s.rating.toFixed(1), W * 0.52 + 100, 655, { size: 72, weight: 900, align: 'center', colour: '#fff', alpha: b });
    const line = [s.goals && `${s.goals} goal${s.goals > 1 ? 's' : ''}`, s.assists && `${s.assists} assist${s.assists > 1 ? 's' : ''}`, `${s.passes_completed}/${s.passes} passes`, s.saves && `${s.saves} saves`, s.tackles_won && `${s.tackles_won} tackles won`].filter(Boolean).slice(0, 4).join('   ·   ');
    this.text(line, W * 0.52 + 240, 645, { size: 30, weight: 700, alpha: b });
  }

  drawOutro(t) {
    const c = this.c;
    this.bg(0.9);
    const k = easeOut(t / 0.8);
    if (this.A.league) { c.save(); c.globalAlpha = k; c.shadowColor = 'rgba(66,165,245,.5)'; c.shadowBlur = 50; this.leagueFit((W / 2 - 110) + (220) / 2, (240) + (220) / 2, 220, 220); c.restore(); }
    this.text('vLEAGUE', W / 2, 560, { size: 90, weight: 900, align: 'center', spacing: 6, alpha: k });
    this.text('FULL MATCH REPLAY, LADDER AND STATS', W / 2, 640, { size: 30, weight: 800, align: 'center', colour: 'rgba(255,255,255,.7)', spacing: 4, alpha: easeOut((t - 0.5) / 0.6) });
    this.text('ldg224.github.io/vLeague', W / 2, 700, { size: 40, weight: 900, align: 'center', colour: LIME, alpha: easeOut((t - 0.8) / 0.6) });
    this.fadeOut(t, 4.5, 0.8);
  }

  // ------------------------------------------------ match footage

  // Director: splits each clip into camera shots, like a TV match director cutting between angles.
  //   build-up -> main broadcast camera or high wide "tactical" camera
  //   the chance -> behind-the-goal camera or low touchline close-up
  //   after a goal -> close-up following the scorer's celebration
  shotsFor(s) {
    if (this.camState.has(s)) return this.camState.get(s);
    const clip = s.clip, ev = clip.e, dur = s.dur, evL = clip.t - s.t0;
    const ballAtEvent = this.fr.at(clip.t).ball;
    const goalX = (ev.x ?? ballAtEvent[0]) > 52.5 ? 105 : 0;
    const idx = this.clips.indexOf(clip);
    // When does the attack reach the danger zone (30 m from goal)?
    let tA = null;
    for (let l = 0; l < evL; l += 0.2) {
      const b = this.fr.at(s.t0 + l).ball;
      if (Math.hypot(b[0] - goalX, b[1] - 34) < 30) { tA = l; break; }
    }
    // B-33: the camera never changes in the 3 s before the shot is struck, nor until the ball has got there (it used to cut as late as the shot itself,
    // so the moment that mattered was lost in the cut). If the attack is too quick for that, the whole clip is on the finishing camera.
    const shotL = ((clip.kind === 'goal' ? clip.shot?.t : ev.t) ?? clip.t) - s.t0;
    if (tA == null) tA = shotL - 3;
    tA = Math.min(tA, shotL - 3);
    const opening = ['main', 'cable', 'wide', 'main', 'spider'][idx % 5];
    const climax = clip.kind === 'save' ? 'goalHigh' : ['goalHigh', 'low18', 'main', 'low18', 'goalHigh'][idx % 5];
    const shots = [];
    const card = clip.kind === 'yellow' || clip.kind === 'red';
    if (card) {
      // Build-up, a close look at the foul (the player goes down), then REF CAM for the card.
      const foulL = evL, refFrom = Math.min(dur - 1.5, foulL + 1.7);
      if (foulL - 2.5 >= 2) shots.push({ from: 0, to: foulL - 2.5, angle: opening });
      shots.push({ from: shots.length ? foulL - 2.5 : 0, to: refFrom, angle: 'tight' });
      shots.push({ from: refFrom, to: dur, angle: 'refcam' });
    } else {
      if (tA >= 1.5) shots.push({ from: 0, to: tA, angle: opening });
      const after = clip.kind === 'goal' ? evL + 1.2 : Math.max(evL, shotL) + 1.8;   // a goal: once it's in; a save or a miss: once the ball has got there
      shots.push({ from: shots.length ? tA : 0, to: Math.min(dur, after), angle: climax });
      if (dur - after >= 1.6) shots.push({ from: after, to: dur, angle: clip.kind === 'goal' ? 'celebrate' : 'main' });
      else shots[shots.length - 1].to = dur;
    }
    // Break up long shots with a second angle, so no single camera holds for too long.
    for (let i = 0; i < shots.length; i++) {
      const sh = shots[i], len = sh.to - sh.from;
      if (len > 8 && !['celebrate', 'refcam'].includes(sh.angle)) {
        const alt = { main: 'wide', wide: 'main', corner: 'main', high: 'wide', spider: 'main', endcam: 'main', tight: 'main', cable: 'main', goalHigh: 'low18', low18: 'goalHigh' }[sh.angle] || 'main';
        const mid = sh.to - Math.min(6, len / 2);
        if (!card && mid > shotL - 3 - 1e-6 && mid < shotL + 2) continue;   // B-33: never a cut in the 3 s before the shot or while the ball travels
        shots.splice(i, 1, { from: sh.from, to: mid, angle: alt }, { from: mid, to: sh.to, angle: sh.angle });
        i++;
      }
    }
    const plan = { shots, goalX };
    this.planReferee(s, plan);
    // Scorer, followed by the celebration camera.
    const scorerIdx = clip.kind === 'goal' ? this.d.players.findIndex(p => p.id === ev.scorer) : -1;
    // Smoothed target path per shot, so cuts are clean and each shot glides.
    for (const sh of shots) {
      const n = Math.ceil((sh.to - sh.from) * FPS) + 2, raw = [];
      for (let i = 0; i < n; i++) {
        const t = s.t0 + sh.from + i / FPS, st = this.fr.at(t);
        if (sh.angle === 'celebrate' && scorerIdx >= 0) raw.push(st.players[scorerIdx]);
        else if (sh.angle === 'refcam') raw.push(this.refAt(plan, t));
        else if (card && sh.angle === 'tight' && clip.foul && t >= clip.foul.t) raw.push([clip.foul.x, clip.foul.y]);
        else raw.push(st.ball);
      }
      const a = sh.angle === 'tight' || sh.angle === 'celebrate' || sh.angle === 'refcam' ? 0.12 : 0.07;
      const path = []; let cx = raw[0][0], cy = raw[0][1];
      for (const b of raw) { cx = lerp(cx, b[0], a); cy = lerp(cy, b[1], a); path.push([cx, cy]); }
      for (let i = path.length - 2; i >= 0; i--) { path[i][0] = lerp(path[i][0], path[i + 1][0], a * 2); path[i][1] = lerp(path[i][1], path[i + 1][1], a * 2); }
      sh.path = path;
    }
    this.camState.set(s, plan);
    return plan;
  }

  // The referee isn't in the match data, so he's animated here: he shadows play from the
  // inside of the pitch, about 10-15 m away, and sprints to the spot when there's a foul.
  // Fouled players go down; cards are shown by the referee once he arrives.
  planReferee(s, plan) {
    const t0 = s.t0, n = Math.ceil(s.dur * FPS) + 2;
    const fouls = this.d.events.filter(e => e.type === 'foul' && e.t >= t0 - 1 && e.t <= t0 + s.dur);
    const cards = this.d.events.filter(e => e.type === 'card' && e.t >= t0 - 1 && e.t <= t0 + s.dur);
    const ideal = b => [b[0] + (b[0] > 52.5 ? -11 : 11), b[1] + (b[1] < 34 ? 10 : -10)];
    const cardFouls = new Set(fouls.filter(f => cards.some(c => c.player === f.player && c.t >= f.t && c.t - f.t < 3)));
    const carded = f => cardFouls.has(f);
    // At a penalty he stands wide of the box, off the line of players at its edge (B-27); same as the broadcast view.
    const pens = this.d.events.filter(e => e.type === 'shot' && e.subtype === 'penalty' && e.t >= t0 - 1 && e.t <= t0 + s.dur).map(e => {
      const foul = this.d.events.filter(f => f.type === 'foul' && f.penalty && f.t <= e.t).pop(), goalX = (e.x ?? this.fr.at(e.t).ball[0]) > 52.5 ? 105 : 0;
      return { from: foul ? foul.t + 6 : e.t - 30, to: e.t + 4, tx: goalX + (goalX ? -13 : 13) };
    });
    const penAt = t => pens.find(q => t >= q.from && t <= q.to);
    let [rx, ry] = ideal(this.fr.at(t0).ball), vx = 0, vy = 0;
    const p0 = penAt(t0); if (p0) { rx = p0.tx; ry = ry < 34 ? 7 : 61; }
    const path = [];
    for (let i = 0; i < n; i++) {
      const t = t0 + i / FPS, b = this.fr.at(t).ball;
      let [tx, ty] = ideal(b), vmax = 5.5;
      const f = fouls.find(f => t >= f.t && t < f.t + (carded(f) ? 12 : 6));
      if (f) {
        // B-29: for a card he goes to the player who earned it (who may have walked away), not to where the foul was.
        const who = carded(f) ? this.playerAt(f.player, t) : null, [fx, fy] = who || [f.x, f.y];
        tx = fx + 1.6; ty = fy + (fy < 34 ? 1.4 : -1.4); vmax = 7.6;
      }
      else { const pn = penAt(t); if (pn) { tx = pn.tx; ty = ry < 34 ? 7 : 61; } }
      const dx = tx - rx, dy = ty - ry, d = Math.hypot(dx, dy);
      const want = Math.min(vmax, Math.sqrt(2 * 4 * Math.max(0, d - 0.4)));
      let dvx = (d > 1e-6 ? dx / d * want : 0) - vx, dvy = (d > 1e-6 ? dy / d * want : 0) - vy;
      const dv = Math.hypot(dvx, dvy), lim = 5 / FPS;
      if (dv > lim) { dvx *= lim / dv; dvy *= lim / dv; }
      vx += dvx; vy += dvy; rx = clamp(rx + vx / FPS, -1, 106); ry = clamp(ry + vy / FPS, -1, 69);
      path.push([rx, ry]);
    }
    plan.ref = { t0, path };
    plan.falls = fouls.map(f => {
      const idx = this.d.players.findIndex(p => p.id === f.on);
      if (idx < 0) return null;
      const pos = this.fr.at(f.t).players[idx];
      const prev = this.fr.at(f.t - 0.3).players[idx];
      return { idx, t: f.t, until: f.t + 3.2, x: pos[0], y: pos[1], ang: Math.atan2(pos[1] - prev[1], pos[0] - prev[0]) || 0 };
    }).filter(Boolean);
    // Card goes up once the referee reaches the players.
    plan.cards = cards.map(c => {
      const f = fouls.find(f => f.player === c.player && c.t - f.t < 3) || { t: c.t, x: c.x, y: c.y };
      let up = f.t + 1.5;
      for (let t = f.t; t < f.t + 8; t += 0.1) { const r = this.refAt(plan, t), [px, py] = this.playerAt(c.player, t) || [f.x, f.y]; if (Math.hypot(r[0] - px, r[1] - py) < 3.5) { up = t + 0.6; break; } }
      return { t: up, until: up + 3.8 + (c.card === 'second_yellow' ? SECOND_EXTRA : 0), colour: c.card === 'yellow' ? 'yellow' : 'red', second: c.card === 'second_yellow', player: c.player, foulT: f.t, e: c };
    });
  }
  // S-34: two assistant referees, one on each touchline, each keeping level with the second-last defender of the goal in his half (the offside
  // line). The flag goes straight up for an offside, and waves for a foul near him that earned a card or a penalty. When the ball goes out, the
  // assistant on that side runs to the spot and shows the restart with the flag, pointing the way the ball is going: a throw-in towards the goal
  // the throwing team attacks, a goal kick up the pitch, a corner down at the corner flag (1.18).
  assistants(st, t) {
    if (!this.arEvents) {
      const ev = this.d.events, near = (e, y) => Math.abs(e.y - y) < 14, outs = ev.filter(e => e.type === 'out');
      this.arEvents = {
        offside: ev.filter(e => e.type === 'offside'),
        fouls: ev.filter(e => e.type === 'foul' && (e.penalty || ev.some(c => c.type === 'card' && c.player === e.player && c.t >= e.t && c.t - e.t < 3))),
        near,
        // each throw-in, goal kick and corner, with the moment the ball went out before it (the flag is up from just after that until just after the restart)
        restarts: ev.filter(e => e.type === 'throw_in' || e.type === 'goal_kick' || e.type === 'corner').map(r => {
          const o = outs.filter(q => q.t <= r.t && r.t - q.t < 45).pop();
          return { r, from: (o ? o.t : r.t - 6) + 0.4, to: r.t + 0.6, idx: r.type === 'goal_kick' || r.y >= 34 ? 1 : 0 };   // a goal kick is shown by the assistant on the camera's side of the pitch
        }),
      };
    }
    const { offside, fouls, near, restarts } = this.arEvents, out = [];
    // the team defending a goal is the one whose keeper is nearer to it
    const gk = side => { const gi = [...this.gkIdx].find(i => (i < this.nHome) === (side === 0)); return gi == null ? 52.5 : st.players[gi][0]; };
    [[0, -1.6], [105, 69.6]].forEach(([goalX, y], idx) => {
      const side = Math.abs(gk(0) - goalX) < Math.abs(gk(1) - goalX) ? 0 : 1;
      const xs = st.players.filter((_, i) => (i < this.nHome) === (side === 0)).map(p => p[0]).sort((a, b) => Math.abs(a - goalX) - Math.abs(b - goalX));
      let x = clamp(xs[1] ?? xs[0] ?? 52.5, goalX ? 52.5 : 0, goalX ? 105 : 52.5);
      const half = e => (e.x > 52.5) === !!goalX;
      // a restart on his touchline: he runs to the spot (at a jog), and back to the offside line after
      let rs = null, w = 0;
      for (const q of restarts) {
        if (q.idx !== idx || t < q.from || t >= q.to + 8) continue;
        const spot = this.arSpot(q.r), run = clamp(Math.abs(x - spot) / 7, 0.6, 6);
        const a = seg01(t, q.from, q.from + run) * (1 - seg01(t, q.to, q.to + run));
        if (a >= w) { w = a; rs = q; x = lerp(x, spot, a); }
      }
      let flag = null;
      const o = offside.find(e => t >= e.t + 0.4 && t < e.t + 4 && half(e)); if (o) flag = { kind: 'up', k: seg01(t, o.t + 0.4, o.t + 0.9) };
      if (!flag && rs && t >= rs.from + 0.3 && t < rs.to + 0.5) {
        const r = rs.r, team = r.team === this.home.code ? 0 : 1, atk = gk(team) < 52.5 ? 1 : -1;
        const dx = r.type === 'throw_in' ? atk : r.type === 'goal_kick' ? (r.x < 52.5 ? 1 : -1) : (r.x < 52.5 ? -1 : 1);
        flag = { kind: 'point', k: seg01(t, rs.from + 0.3, rs.from + 0.9) * (1 - seg01(t, rs.to, rs.to + 0.5)), dx, lift: r.type === 'corner' ? -0.8 : 0.05 };
      }
      const f = !flag && fouls.find(e => t >= e.t + 0.5 && t < e.t + 3.5 && half(e) && near(e, y < 34 ? 0 : 68)); if (f) flag = { kind: 'wave', k: seg01(t, f.t + 0.5, f.t + 0.9), phase: t * 9 };
      out.push({ x, y, flag, toward: goalX ? 1 : -1 });
    });
    return out;
  }
  // Where the assistant stands for a restart: level with a throw-in, at the corner flag for a corner, at the edge of the box for a goal kick.
  arSpot(r) { return r.type === 'goal_kick' ? r.x + (r.x < 52.5 ? 17 : -17) : r.type === 'corner' ? r.x + (r.x < 52.5 ? 1.5 : -1.5) : clamp(r.x, 2, 103); }
  // Where a player is at time t (null for an id that is not in the match).
  playerAt(id, t) {
    if (!this.idxOf) this.idxOf = new Map(this.d.players.map(p => [p.id, p.idx]));
    const i = this.idxOf.get(id); return i == null ? null : this.fr.at(t).players[i];
  }
  refAt(plan, t) {
    return pathAt(plan.ref.path, (t - plan.ref.t0) * FPS);
  }

  camFor(s, local) {
    const tSim = s.t0 + local;
    const plan = this.shotsFor(s), { shots, goalX } = plan;
    const sh = shots.find(x => local >= x.from && local < x.to) || shots[shots.length - 1];
    const [bx, by] = pathAt(sh.path, (local - sh.from) * FPS);   // blended between samples, so close-up shots glide at any frame rate (B-05)
    const toGoal = Math.hypot(bx - goalX, by - 34);
    const gs = goalX === 105 ? 1 : -1;
    let cam;
    switch (sh.angle) {
      case 'corner': { // high in the corner of the stand, looking diagonally across the box
        const cy = by < 34 ? -16 : 84;
        cam = makeCamAt([goalX + gs * 16, cy, 21], [lerp(bx, goalX, 0.25), lerp(by, 34, 0.3), 0], 42); break;
      }
      case 'cable':  // B-33: the cable camera, above and behind the attack
        cam = RIG.cable(bx, by, gs); break;
      case 'goalHigh': case 'endcam': {   // B-33: high behind the goal, well back (it used to sit 13 m back at 7.5 m, so the keeper filled the screen)
        cam = RIG.goalHigh(goalX, lerp(bx, goalX, 0.3), lerp(by, 34, 0.3), clamp(20 + toGoal * 0.6, 28, 44)); break;
      }
      case 'low18':  // B-33: low on the main stand at the 18-yard line, across the box
        cam = RIG.low18(goalX, lerp(bx, goalX, 0.25), lerp(by, 34, 0.3), clamp(18 + toGoal * 0.5, 26, 40)); break;
      case 'spider': // overhead cable camera following the ball (B-33: right to the touchlines; it used to stop 10 m short and lose a ball out wide)
        cam = makeCam(clamp(bx, 3, 102), clamp(by, 3, 65), 30, 72, 52); break;
      case 'refcam': { // close on the referee, slowly pushing in (B-33: from the touchline on a long lens)
        const k = clamp((local - sh.from) / Math.max(1, sh.to - sh.from), 0, 1);
        cam = RIG.pitchside(bx, by, lerp(11, 8.5, easeInOut(k)), 1.5); break;
      }
      case 'wide':   // the gantry, wide: shows the team shapes
        cam = RIG.gantry(clamp(lerp(bx, 52.5, 0.4), 25, 80), 34 + (by - 34) * 0.3, 54); break;
      case 'high':   // steep from the gantry, following play
        cam = makeCam(clamp(bx, 14, 91), clamp(by, 18, 50), 40, 58, 40); break;
      case 'tight':  // close to the ball, from the touchline (B-33: on a long lens)
        cam = RIG.pitchside(clamp(bx, 4, 101), clamp(by, 6, 62), 22); break;
      case 'celebrate':   // B-33: from the touchline on a long lens
        cam = RIG.pitchside(clamp(bx, 4, 101), clamp(by, 6, 62), 18); break;
      default: {     // the main camera (B-33: the gantry, as on the broadcast), leaning towards the goal as play gets close
        const k = clamp(1 - toGoal / 34, 0, 0.45);
        cam = RIG.gantry(clamp(lerp(bx, goalX, k), 10, 95), clamp(lerp(by, 34, k * 0.6), 14, 54), lerp(34, 27, k / 0.45));
      }
    }
    return { cam, tSim, cut: local - sh.from < 1 / FPS, angle: sh.angle, plan };
  }

  drawClip(s, local) {
    const c = this.c;
    const { cam, tSim, cut, angle, plan } = this.camFor(s, local);
    const st = this.fr.at(tSim); this.ballAt = st.ball; this.sceneT = tSim;   // sceneT: the moment on screen, for the sound (match-sound.js)
    this.drawPitch(cam);
    this.drawGoal(cam, 0); this.drawGoal(cam, 105);
    // Players (and the referee) far to near, by distance from this camera
    const items = st.players.map((p, i) => {
      const fall = plan.falls.find(f => f.idx === i && tSim >= f.t && tSim < f.until + 0.5);
      let x = p[0], y = p[1], lying = false;
      if (fall) {
        // Down where he was fouled, then gets back up and rejoins his real position.
        const k = seg01(tSim, fall.until, fall.until + 0.5);
        x = lerp(fall.x, p[0], k); y = lerp(fall.y, p[1], k); lying = tSim < fall.until ? fall : false;
      }
      return { i, x, y, vx: st.vel[i][0], vy: st.vel[i][1], lying, dive: this.efx.diveAt(i, tSim), d: cam.p(x, y)?.[2] ?? 0 };
    });
    for (let k = items.length - 1; k >= 0; k--) if (this.benched(items[k].i, tSim)) items.splice(k, 1);
    const [rx, ry] = this.refAt(plan, tSim);
    const card = plan.cards.find(k => tSim >= k.t && tSim < k.until);
    items.push({ ref: true, x: rx, y: ry, card, d: cam.p(rx, ry)?.[2] ?? 0 });
    for (const a of this.assistants(st, tSim)) items.push({ ...a, ar: true, d: cam.p(a.x, a.y)?.[2] ?? 0 });
    items.push(...this.cornerFlags(cam));
    items.sort((a, b) => a.d - b.d);
    // ball trail (reset on every camera cut)
    const bp = cam.p(st.ball[0], st.ball[1], st.ball[2]);
    if (local < 1 / FPS * 1.5 || cut) this.trail = [];
    if (bp && st.inPlay) { this.trail.push(bp); if (this.trail.length > 10) this.trail.shift(); }
    const bd = cam.p(st.ball[0], st.ball[1])?.[2] ?? 0;
    let ballDrawn = false;
    for (const it of items) {
      if (!ballDrawn && it.d > bd) { this.drawBall(cam, st); ballDrawn = true; }
      if (it.corner != null) this.drawCornerFlag(cam, it, tSim);
      else if (it.ref) this.drawReferee(cam, it, tSim);
      else if (it.ar) this.drawAssistant(cam, it);
      else if (it.lying) this.drawLying(cam, it);
      else this.drawPlayer(cam, it, st.holder === it.i);
    }
    if (!ballDrawn) this.drawBall(cam, st);
    // Vignette
    const v = c.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, H * 1.0);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.45)');
    c.fillStyle = v; c.fillRect(0, 0, W, H);
    if (angle === 'refcam') this.drawRefCamOverlay(local);
    this.drawClipOverlays(s, local, tSim, plan);
  }

  drawRefCamOverlay(local) {
    const c = this.c;
    // Letterbox bars and a "REF CAM" tag, like a broadcast's referee camera.
    c.fillStyle = 'rgba(0,0,0,0.85)'; c.fillRect(0, 0, W, 70); c.fillRect(0, H - 70, W, 70);
    const x = W - 330, y = 100;
    this.pill(x, y, 270, 60, 'rgba(6,26,56,0.9)', 12);
    if (Math.floor(local * 2) % 2 === 0) { c.fillStyle = '#ffffff'; c.beginPath(); c.arc(x + 34, y + 30, 10, 0, Math.PI * 2); c.fill(); }
    this.text('REF CAM', x + 58, y + 42, { size: 32, weight: 900, spacing: 4 });
    c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 3;
    for (const [cx, cy, sx, sy] of [[90, 110, 1, 1], [W - 90, 110 + 80, -1, 1], [90, H - 110, 1, -1], [W - 90, H - 110, -1, -1]]) {
      c.beginPath(); c.moveTo(cx, cy + sy * 40); c.lineTo(cx, cy); c.lineTo(cx + sx * 40, cy); c.stroke();
    }
  }

  // The officials' kit for this match: one shirt for the referee and both assistants, picked in the usual order of preference
  // (black, yellow, green, orange, pink, teal) as the first that clashes with neither team's outfield or goalkeeper shirts.
  officialsKit() {
    if (this._offKit) return this._offKit;
    const rgb = s => { const n = parseInt(String(s).slice(1, 7), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
    const dist = (a, b) => { const x = rgb(a), y = rgb(b), rm = (x[0] + y[0]) / 2; return Math.sqrt((2 + rm / 256) * (x[0] - y[0]) ** 2 + 4 * (x[1] - y[1]) ** 2 + (2 + (255 - rm) / 256) * (x[2] - y[2]) ** 2); };
    const worn = [this.hc, this.ac, '#a855f7', '#f5b042'];
    for (const s of ['home', 'away']) for (const k of ['field', 'gk']) { const m = this.kitArt?.[s]?.[k]?.main; if (m) worn.push(m); }
    const opts = ['#16181d', '#f2d21b', '#39d353', '#f97316', '#ec4899', '#14b8a6'];
    const score = o => Math.min(...worn.filter(w => /^#[0-9a-f]{6}/i.test(w)).map(w => dist(o, w)));
    let best = opts[0], bs = -1;
    for (const o of opts) { const s = score(o); if (s >= 260) { best = o; break; } if (s > bs) { bs = s; best = o; } }
    const dark = rgb(best).reduce((a, b) => a + b) < 300;
    return this._offKit = { shirt: best, trim: dark ? '#f2d21b' : '#16181d', shorts: dark ? '#0b0d11' : '#16181d' };
  }

  // Referee: the officials' kit; runs in after a foul and holds the card up, with its colour shown above his head.
  drawReferee(cam, it, tSim) { const c = this.c; c.save(); try { this.drawRefereeBody(cam, it, tSim); } finally { c.restore(); } }
  drawRefereeBody(cam, it, tSim) {
    const c = this.c, p = cam.p(it.x, it.y); if (!p) return;
    const fg = this.figure(cam, p, it.x, it.y); if (fg.alpha < 0.02) return;
    c.globalAlpha *= fg.alpha;
    const bh = fg.h, bw = Math.max(12, bh * 0.42), bx = p[0], top = p[1] - bh;
    const r = Math.max(10, p[2] * 0.6) * fg.k;
    c.fillStyle = 'rgba(0,0,0,0.35)'; c.beginPath(); c.ellipse(bx + r * 0.4, p[1], r * 1.05, r * 0.42, 0, 0, Math.PI * 2); c.fill();
    const K = this.officialsKit();
    c.fillStyle = K.shirt; c.beginPath(); c.roundRect(bx - bw / 2, top + bh * 0.28, bw, bh * 0.5, bw / 2); c.fill();   // top
    c.fillStyle = K.shorts; c.fillRect(bx - bw / 2 + 1, top + bh * 0.72, bw - 2, bh * 0.28);                          // shorts
    c.fillStyle = K.trim; c.fillRect(bx - bw / 2, top + bh * 0.3, bw, Math.max(2, bh * 0.04));                        // collar trim
    c.fillStyle = '#e8b894'; c.beginPath(); c.arc(bx, top + bh * 0.16, bw * 0.34, 0, Math.PI * 2); c.fill();
    if (it.pose) return this.drawRefPose(cam, it, bx, top, bh, bw, K);   // VAR signals (js/viewer/var-show.js)
    if (it.card) {
      const sc = it.card.second ? secondCardPhase(tSim - it.card.t) : null;   // a second yellow: yellow up, hand down, pocket, red up
      const shown = sc ? sc.col : it.card.colour;                              // the card in his hand (none while he reaches)
      const col = shown === 'yellow' ? '#facc15' : '#ef4444';
      const k = sc ? sc.up : easeOut((tSim - it.card.t) / 0.25);
      const shoulder = [bx + bw * 0.35, top + bh * 0.34];
      let hand;
      if (sc) {
        const hip = [bx + bw * 0.42, top + bh * 0.66], raised = [bx + bw * 0.55, top - bh * 0.28], p = sc.reach ?? 0;
        hand = [lerp(hip[0], raised[0], k) + bw * 0.1 * Math.sin(p * Math.PI), lerp(hip[1], raised[1], k) + bh * 0.05 * Math.sin(p * Math.PI * 3)];
      } else hand = [bx + bw * 0.55, top - bh * 0.28 * k];
      c.strokeStyle = '#1d212a'; c.lineWidth = Math.max(3, bw * 0.28); c.lineCap = 'round';
      c.beginPath(); c.moveTo(...shoulder); c.lineTo(...hand); c.stroke();
      if (shown) {
        const cw = Math.max(8, bw * 0.5), ch = cw * 1.4;
        c.fillStyle = col; c.fillRect(hand[0] - cw / 2, hand[1] - ch, cw, ch);
        // Big card icon floating above his head so it reads at any distance
        const iw = clamp(bw * 0.8, 24, 70), ih = iw * 1.4, ix = bx - iw / 2, iy = top - ih - Math.max(14, bh * 0.22) - (1 - k) * 20;
        c.save(); c.shadowColor = col; c.shadowBlur = 30; c.fillStyle = col; c.beginPath(); c.roundRect(ix, iy, iw, ih, 4); c.fill(); c.restore();
        c.strokeStyle = 'rgba(0,0,0,0.5)'; c.lineWidth = 2; c.strokeRect(ix, iy, iw, ih);
      }
    } else {
      this.text('REF', bx, top - 10, { size: Math.max(10, bw * 0.45), weight: 900, align: 'center', colour: 'rgba(255,255,255,0.75)' });
    }
  }

  // The referee's VAR signals: a finger to his earpiece while the check runs; the TV screen drawn with both hands (they meet at the top, go out,
  // down and back together at the bottom); pointing to where play restarts.
  drawRefPose(cam, it, bx, top, bh, bw, K) {
    const c = this.c, ls = [bx - bw * 0.35, top + bh * 0.34], rs = [bx + bw * 0.35, top + bh * 0.34], arm = Math.max(3, bw * 0.26);
    const limb = (sh, hand, elbow) => {
      c.strokeStyle = K.shirt; c.lineWidth = arm; c.lineCap = 'round'; c.lineJoin = 'round';
      c.beginPath(); c.moveTo(...sh); if (elbow) c.lineTo(...elbow); c.lineTo(...hand); c.stroke();
      c.fillStyle = '#e8b894'; c.beginPath(); c.arc(hand[0], hand[1], arm * 0.55, 0, Math.PI * 2); c.fill();
    };
    const p = it.pose;
    if (p.kind === 'ear') {
      limb(ls, [bx - bw * 0.45, top + bh * 0.66]);
      limb(rs, [bx + bw * 0.3, top + bh * 0.15], [bx + bw * 0.85, top + bh * 0.36]);
    } else if (p.kind === 'square') {
      const L = bx - bw * 0.95, R = bx + bw * 0.95, T = top - bh * 0.05, B = top + bh * 0.3, k = clamp(p.k, 0, 1);
      const path = u => u < 0.12 ? [[bx, T], [bx, T]]
        : u < 0.42 ? (q => [[lerp(bx, L, q), T], [lerp(bx, R, q), T]])((u - 0.12) / 0.3)
        : u < 0.7 ? (q => [[L, lerp(T, B, q)], [R, lerp(T, B, q)]])((u - 0.42) / 0.28)
        : (q => [[lerp(L, bx, q), B], [lerp(R, bx, q), B]])(Math.min(1, (u - 0.7) / 0.25));
      const [hl, hr] = path(k);
      limb(ls, hl, [bx - bw * 0.8, top + bh * 0.42]); limb(rs, hr, [bx + bw * 0.8, top + bh * 0.42]);
    } else {
      const q = cam.p(p.to[0], p.to[1], 0), here = cam.p(it.x, it.y, 0), dir = q && here ? Math.sign(q[0] - here[0]) || 1 : 1;
      limb(ls, [bx - bw * 0.45, top + bh * 0.66]);
      limb(rs, [bx + dir * bw * 1.25, top + bh * 0.3]);
    }
  }

  // An assistant referee: the referee's build and kit, with a checked flag (down by his side, straight up for an offside, waving for a foul).
  drawAssistant(cam, it) { const c = this.c; c.save(); try { this.drawAssistantBody(cam, it); } finally { c.restore(); } }
  drawAssistantBody(cam, it) {
    const c = this.c, p = cam.p(it.x, it.y); if (!p) return;
    const fg = this.figure(cam, p, it.x, it.y); if (fg.alpha < 0.02) return;
    c.globalAlpha *= fg.alpha;
    const bh = fg.h, bw = Math.max(12, bh * 0.42), bx = p[0], top = p[1] - bh;
    const r = Math.max(10, p[2] * 0.6) * fg.k;
    c.fillStyle = 'rgba(0,0,0,0.35)'; c.beginPath(); c.ellipse(bx + r * 0.4, p[1], r * 1.05, r * 0.42, 0, 0, Math.PI * 2); c.fill();
    const K = this.officialsKit();
    c.fillStyle = K.shirt; c.beginPath(); c.roundRect(bx - bw / 2, top + bh * 0.28, bw, bh * 0.5, bw / 2); c.fill();   // top, the referee's
    c.fillStyle = K.shorts; c.fillRect(bx - bw / 2 + 1, top + bh * 0.72, bw - 2, bh * 0.28);                          // shorts
    c.fillStyle = K.trim; c.fillRect(bx - bw / 2, top + bh * 0.3, bw, Math.max(2, bh * 0.04));                        // collar trim
    c.fillStyle = '#e8b894'; c.beginPath(); c.arc(bx, top + bh * 0.16, bw * 0.34, 0, Math.PI * 2); c.fill();
    if (it.flag?.kind === 'point') {   // B-33: his arm and flag at the same scale as his (capped) body
      if (fg.k >= 0.999) return this.drawPointFlag(cam, it, bx, top, bh, bw);
      const k = fg.k, sc = { ...cam, p: (...a) => { const q = cam.p(...a); return q && [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, q[2] * k]; } };
      return this.drawPointFlag(sc, it, bx, top, bh, bw);
    }
    const f = it.flag, k = f ? easeOut(f.k) : 0, shoulder = [bx + bw * 0.35, top + bh * 0.34], hip = [bx + bw * 0.5, top + bh * 0.66];
    const tip = [bx + bw * 0.5, top - bh * 0.34 * k];                       // the flag raised straight up
    const hand = f ? [lerp(hip[0], tip[0], k) + (f.kind === 'wave' ? Math.sin(f.phase) * bw * 0.5 * k : 0), lerp(hip[1], tip[1] + bh * 0.1, k)] : hip;
    c.strokeStyle = '#1d212a'; c.lineWidth = Math.max(3, bw * 0.28); c.lineCap = 'round';
    c.beginPath(); c.moveTo(...shoulder); c.lineTo(...hand); c.stroke();
    const fw = Math.max(14, bw * 1.05), fh = fw * 0.75, fx = hand[0], fy = f ? hand[1] - bh * 0.2 - fh : hand[1];   // the flag sits on top of a short pole when raised, hangs from his hand when down
    c.strokeStyle = '#d6d3d1'; c.lineWidth = Math.max(1.5, bw * 0.08);
    c.beginPath(); c.moveTo(hand[0], hand[1]); c.lineTo(hand[0], f ? fy : fy + fh); c.stroke();                               // pole
    c.fillStyle = '#facc15'; c.fillRect(fx, fy, fw / 2, fh / 2); c.fillRect(fx + fw / 2, fy + fh / 2, fw / 2, fh / 2);
    c.fillStyle = '#dc2626'; c.fillRect(fx + fw / 2, fy, fw / 2, fh / 2); c.fillRect(fx, fy + fh / 2, fw / 2, fh / 2);
  }

  // The assistant's arm out along the line with the checked flag held at the end of it: it points the way the ball is going (it.flag.dx: +1 towards
  // the right-hand goal, -1 the left) and, for a corner, down towards the corner flag. Drawn from pitch positions, so it points the right way from any camera.
  drawPointFlag(cam, it, bx, top, bh, bw) {
    const c = this.c, f = it.flag, k = easeOut(f.k), face = it.y < 34 ? 1 : -1, len = Math.hypot(1, f.lift);
    const dir = [f.dx / len, 0, f.lift / len], sh = [it.x, it.y + face * 0.12, 1.42];
    const reach = (m, kk = k) => [lerp(it.x + f.dx * 0.1, sh[0] + dir[0] * m, kk), sh[1] + face * 0.1 * kk, lerp(0.95, sh[2] + dir[2] * m, kk)];
    const hand = reach(0.75), tip = reach(1.45), drop = 0.62 * k, S = cam.p(sh[0], sh[1], sh[2]), Hd = cam.p(...hand), Tp = cam.p(...tip);
    if (!S || !Hd || !Tp) return;
    c.strokeStyle = '#1d212a'; c.lineWidth = Math.max(3, bw * 0.28); c.lineCap = 'round';
    c.beginPath(); c.moveTo(S[0], S[1]); c.lineTo(Hd[0], Hd[1]); c.stroke();
    c.strokeStyle = '#d6d3d1'; c.lineWidth = Math.max(1.5, bw * 0.08);
    c.beginPath(); c.moveTo(Hd[0], Hd[1]); c.lineTo(Tp[0], Tp[1]); c.stroke();                         // the pole
    // the cloth: a 2 x 2 check hanging from the pole, from the hand out to the tip
    const at = (u, v) => cam.p(hand[0] + (tip[0] - hand[0]) * u, hand[1] + (tip[1] - hand[1]) * u, hand[2] + (tip[2] - hand[2]) * u - drop * v);
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
      const q = [at(a / 2, b / 2), at((a + 1) / 2, b / 2), at((a + 1) / 2, (b + 1) / 2), at(a / 2, (b + 1) / 2)];
      if (q.some(v => !v)) continue;
      c.fillStyle = (a + b) % 2 ? '#dc2626' : '#facc15';
      c.beginPath(); c.moveTo(q[0][0], q[0][1]); for (const v of q.slice(1)) c.lineTo(v[0], v[1]); c.closePath(); c.fill();
    }
  }

  // The kit a player wears in this match (S-23): { main, sprite } or null (then the club colours and the old goalkeeper colours apply).
  // 9 Dec 2026: forget every picture this renderer drew once and kept (bodies, numbers, boards, the crowd), so they are drawn again: a phone can wipe
  // canvases kept off screen while the tab is in the background, which left players with a head and no body.
  dropCanvasCaches() { this._bodies?.clear(); this._numCache?.clear(); this._boardArt?.clear(); this.crowd = null; }
  kitOf(it) { const A = this.kitArt?.[it.i < this.nHome ? 'home' : 'away']; return A ? (this.gkIdx.has(it.i) ? A.gk : A.field) || null : null; }

  // A fouled player lying on the grass.
  drawLying(cam, it) { const c = this.c; c.save(); try { this.drawLyingBody(cam, it); } finally { c.restore(); } }
  drawLyingBody(cam, it) {
    const c = this.c, side = it.i < this.nHome ? 0 : 1;
    let col = side ? this.ac : this.hc;
    if (this.gkIdx.has(it.i)) col = side ? '#a855f7' : '#f5b042';
    const kitL = this.kitOf(it); if (kitL) col = kitL.main;
    const a = it.lying.ang, hx = it.x + Math.cos(a) * 0.95, hy = it.y + Math.sin(a) * 0.95, fx = it.x - Math.cos(a) * 0.85, fy = it.y - Math.sin(a) * 0.85;
    const H0 = cam.p(hx, hy, 0.18), F0 = cam.p(fx, fy, 0.15), M = cam.p(it.x, it.y, 0.2);
    if (!H0 || !F0 || !M) return;
    const G = cam.p(it.x, it.y); if (!G) return;
    const fg = this.figure(cam, G, it.x, it.y); if (fg.alpha < 0.02) return;   // B-33: the same limit as a standing player, length and width
    c.globalAlpha *= fg.alpha;
    for (const Q of [H0, F0]) { Q[0] = M[0] + (Q[0] - M[0]) * fg.k; Q[1] = M[1] + (Q[1] - M[1]) * fg.k; }
    const w = Math.max(8, M[2] * 0.5) * fg.k;
    c.fillStyle = 'rgba(0,0,0,0.35)'; c.beginPath(); c.ellipse(M[0], M[1] + w * 0.3, Math.abs(H0[0] - F0[0]) / 2 + w, w * 0.6, 0, 0, Math.PI * 2); c.fill();
    c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round';
    c.beginPath(); c.moveTo(F0[0], F0[1]); c.lineTo(H0[0], H0[1]); c.stroke();
    c.fillStyle = '#f1c9a5'; c.beginPath(); c.arc(H0[0], H0[1], w * 0.55, 0, Math.PI * 2); c.fill();
  }

  quad(cam, pts, fill) {
    const c = this.c; c.beginPath();
    if (!cam.addPoly(c, pts)) {   // part of it is behind the camera: clip it
      const P = cam.poly(pts); if (P.length < 3) return;
      c.moveTo(P[0][0], P[0][1]); for (let i = 1; i < P.length; i++) c.lineTo(P[i][0], P[i][1]);
    }
    c.closePath(); c.fillStyle = fill; c.fill();
  }
  line(cam, pts, width = 3, colour = 'rgba(255,255,255,0.85)', close = false) {
    const c = this.c, n = pts.length; c.beginPath();
    for (let i = 0; i + 1 < n; i++) cam.addSeg(c, pts[i], pts[i + 1]);
    if (close) cam.addSeg(c, pts[n - 1], pts[0]);
    c.lineWidth = width; c.lineCap = 'round'; c.strokeStyle = colour; c.stroke();
  }

  // A penalty or centre spot, painted on the grass: it grows with the camera, and stays a visible dot when the camera is far away (B-34).
  spot(cam, { x, y, ring }) {
    const c = this.c, p = cam.p(x, y); if (!p) return;
    this.quad(cam, ring, 'rgba(255,255,255,.85)');
    c.fillStyle = 'rgba(255,255,255,.85)'; c.beginPath(); c.arc(p[0], p[1], 3, 0, Math.PI * 2); c.fill();
  }

  drawPitch(cam) {
    const c = this.c;
    if (!this.sky) { this.sky = c.createLinearGradient(0, 0, 0, H); this.sky.addColorStop(0, '#05070a'); this.sky.addColorStop(1, '#0b1410'); }
    c.fillStyle = this.lite ? '#080d0e' : this.sky; c.fillRect(0, 0, W, H);   // lite: a plain sky (a full-screen gradient cost about 11 ms a frame on a slow phone)
    this.drawStands(cam);
    this.quad(cam, GRASS, '#1d5a2a');
    for (let i = 0; i < 12; i++) this.quad(cam, MOW[i], i % 2 ? '#2d7a3b' : '#327f40');
    const lw = 3;
    this.line(cam, TOUCHLINES, lw, undefined, true);
    this.line(cam, HALFWAY, lw);
    this.line(cam, CENTRE_CIRCLE, lw);
    for (const a of CORNER_ARCS) this.line(cam, a, lw);
    for (let i = 0; i < 2; i++) {
      const b = BOXES[i];
      this.line(cam, b.big, lw);
      this.line(cam, b.small, lw);
      this.line(cam, b.arc, lw);
      this.spot(cam, b.spot);
    }
    this.spot(cam, CENTRE_SPOT);
    this.drawBoards(cam);
  }

  // Advertising boards along the far touchline (y = -3, 1 m tall, facing the pitch). The branding is
  // painted onto each 15 m panel in perspective, so it turns with the boards as the camera moves
  // (it used to be flat screen text that always faced the camera). From behind, only the back shows.
  drawBoards(cam) {
    const c = this.c, Y = -3, Z = 1, X0 = -5, X1 = 110, PANEL = 15;
    this.quad(cam, [[X0, Y, 0], [X1, Y, 0], [X1, Y, Z], [X0, Y, Z]], DARK);
    if (cam.C && cam.C[1] <= Y) return;   // behind the boards: their back is blank
    const cup = this.cupBoards();
    for (let x = X0, i = 0; x < X1; x += PANEL, i++) {
      if (cup) { this.boardPanel(cam, x, Math.min(X1, x + PANEL), Y, Z, cup[i % cup.length]); continue; }
      this.boardPanel(cam, x, Math.min(X1, x + PANEL), Y, Z, ...(i % 2 ? ['VIRTUAL FOOTBALL', '#90caf9', DARK] : ['vLEAGUE', '#ffffff', '#1565c0']));
    }
  }
  // A Summer Cup match (S-51) takes over the boards: the cup's own panels (a sun over a striped pitch, as on the emblem) between the league's.
  // The Festive Summer Cup look swaps one for a Christmas panel. Each entry is a board design for boardArt.
  cupBoards() {
    if (!this.fx?.cup || this.fx.stage === 'EF') return null;
    const name = (this.fx.cup_name || 'Summer Cup').toUpperCase(), festive = this.fx.look === 'summer_festive';
    const ko = this.fx.stage === 'SF' ? 'SEMI-FINAL' : this.fx.stage === 'GF' ? 'THE FINAL' : null;
    return [
      { label: name, colour: '#fff3df', back: ['#0b2f3a', '#061a21'], sun: true },
      festive ? { label: 'MERRY CHRISTMAS', colour: '#ffffff', back: ['#c4213f', '#8f1a2e'], bulbs: true }
        : { label: ko || 'EVERY MATCH COUNTS TWICE', colour: '#061a21', back: ['#ff6b4a', '#ffb627'] },
      { label: 'vLEAGUE', colour: '#ffffff', back: ['#1565c0', '#1565c0'] },
      { label: name, colour: '#061a21', back: ['#22b8b0', '#1a9a93'], sun: true },
    ];
  }
  // One panel's artwork, drawn in thin vertical strips; each strip is an affine map of the image
  // onto the projected board, which together give the perspective.
  boardPanel(cam, xa, xb, y, z, label, colour, back = DARK) {   // label: the text, or a cup board design ({ label, colour, back: [left, right], sun, bulbs })
    // A panel off the side of the picture isn't drawn: the boards were a quarter of the cost of a frame, and about half of them are out of shot on the usual camera (B-36).
    const ends = [cam.p(xa, y, z), cam.p(xb, y, z), cam.p(xa, y, 0), cam.p(xb, y, 0)];
    if (ends.every(Boolean) && (ends.every(q => q[0] < -40) || ends.every(q => q[0] > W + 40))) return;
    const art = this.boardArt(label, colour, (xb - xa) / z, back), c = this.c, N = this.lite ? 6 : 14, sw = art.width / N;
    for (let k = 0; k < N; k++) {
      const x = xa + (xb - xa) * k / N, x2 = xa + (xb - xa) * (k + 1) / N;
      const tl = cam.p(x, y, z), tr = cam.p(x2, y, z), bl = cam.p(x, y, 0);
      if (!tl || !tr || !bl) continue;
      c.save();
      c.transform((tr[0] - tl[0]) / sw, (tr[1] - tl[1]) / sw, (bl[0] - tl[0]) / art.height, (bl[1] - tl[1]) / art.height, tl[0], tl[1]);
      c.drawImage(art, k * sw, 0, sw, art.height, 0, 0, sw + 0.6, art.height);   // a hair of overlap hides seams
      c.restore();
    }
  }
  boardArt(label, colour, aspect, back = DARK) {
    const d = typeof label === 'object' ? label : null;
    const key = d ? `cup|${d.label}|${d.back}|${d.sun}|${d.bulbs}|${aspect}` : `${label}|${colour}|${aspect}|${back}`;
    this._boardArt ||= new Map();
    if (this._boardArt.has(key)) return this._boardArt.get(key);
    const h = 64, w = Math.round(h * aspect), cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const g = cv.getContext('2d');
    if (d) {
      const grad = g.createLinearGradient(0, 0, w, 0); grad.addColorStop(0, d.back[0]); grad.addColorStop(1, d.back[1]);
      g.fillStyle = grad; g.fillRect(0, 0, w, h);
      let tx = w / 2, room = w * 0.92;
      if (d.sun) {   // the emblem's picture: a sun rising over a striped pitch, at the left of the panel
        const cx = h * 0.95, base = h * 0.7, r = h * 0.3;
        g.save(); g.beginPath(); g.rect(0, 0, w, base); g.clip();
        g.strokeStyle = '#ffb627'; g.lineWidth = h * 0.06; g.lineCap = 'round';
        for (let k = -4; k <= 4; k++) { const a = k * Math.PI / 10 - Math.PI / 2; g.beginPath(); g.moveTo(cx + Math.cos(a) * r * 1.3, base + Math.sin(a) * r * 1.3); g.lineTo(cx + Math.cos(a) * r * 1.65, base + Math.sin(a) * r * 1.65); g.stroke(); }
        const sun = g.createLinearGradient(0, base - r, 0, base); sun.addColorStop(0, '#ffd166'); sun.addColorStop(1, '#ff6b4a');
        g.fillStyle = sun; g.beginPath(); g.arc(cx, base, r, 0, Math.PI * 2); g.fill(); g.restore();
        for (let k = 0; k < 2; k++) { g.fillStyle = k % 2 ? 'rgba(255,255,255,.10)' : 'rgba(255,255,255,.04)'; g.fillRect(0, base + k * (h - base) / 2, h * 1.9, (h - base) / 2); }
        g.fillStyle = '#fff3df'; g.fillRect(0, base - 1, h * 1.9, 2);
        tx = h * 1.9 + (w - h * 1.9) / 2; room = (w - h * 1.9) * 0.9;
      }
      if (d.bulbs) { const BUL = ['#ffc247', '#37c47a', '#e9e9e9', '#ffc247']; for (let x = 10, k = 0; x < w; x += 22, k++) { g.fillStyle = BUL[k % BUL.length]; g.beginPath(); g.arc(x, 7 + Math.sin(k) * 2, 3.5, 0, Math.PI * 2); g.fill(); } }
      g.fillStyle = d.colour; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = `900 ${Math.round(h * 0.56)}px ${FONT}`;
      g.fillText(d.label, tx, h / 2 + 3, room);
      this._boardArt.set(key, cv);
      return cv;
    }
    g.fillStyle = back; g.fillRect(0, 0, w, h);
    g.fillStyle = colour; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `900 ${Math.round(h * 0.62)}px ${FONT}`;
    g.fillText(label, w / 2, h / 2 + 2, w * 0.92);
    this._boardArt.set(key, cv);
    return cv;
  }

  // Four stands of crowd around the pitch (only the faces this camera can see).
  drawStands(cam) {
    const c = this.c;
    if (!this.crowd) {
      const s = document.createElement('canvas'); s.width = s.height = 64; const g = s.getContext('2d');
      g.fillStyle = '#10141b'; g.fillRect(0, 0, 64, 64);
      const cols = ['#2a3140', '#3b4252', '#1c2230', '#4b5563', '#5b2130', '#1f3b5b', this.hc, this.ac, '#cbd5e1'];
      for (let i = 0; i < 260; i++) { g.fillStyle = cols[(Math.random() * cols.length) | 0]; g.globalAlpha = 0.35 + Math.random() * 0.5; g.fillRect(Math.random() * 64, Math.random() * 64, 2, 2); }
      this.crowd = c.createPattern(s, 'repeat');
    }
    for (const f of STANDS) {
      const P = cam.poly(f);
      if (P.length < 3) continue;
      c.beginPath(); c.moveTo(P[0][0], P[0][1]); for (let i = 1; i < P.length; i++) c.lineTo(P[i][0], P[i][1]); c.closePath();
      if (this.lite) {   // plain colour, and the tiers of seats as lines across it
        c.fillStyle = '#161c27'; c.fill();
        for (let k = 1; k < 5; k++) { const u = k / 5, a = [lerp(f[0][0], f[3][0], u), lerp(f[0][1], f[3][1], u), lerp(f[0][2], f[3][2], u)], b = [lerp(f[1][0], f[2][0], u), lerp(f[1][1], f[2][1], u), lerp(f[1][2], f[2][2], u)]; this.line(cam, [a, b], 2, 'rgba(120,135,160,0.22)'); }
        continue;
      }
      c.fillStyle = this.crowd; c.fill();
      const g = c.createLinearGradient(0, Math.min(...P.map(p => p[1])), 0, Math.max(...P.map(p => p[1])));
      g.addColorStop(0, 'rgba(5,7,10,0.75)'); g.addColorStop(1, 'rgba(5,7,10,0.15)');
      c.fillStyle = g; c.fill();
    }
  }

  drawGoal(cam, gx) {
    const g = GOALS.get(gx);
    for (let i = 0; i < g.net.length; i++) this.line(cam, g.net[i], 1, 'rgba(255,255,255,0.35)');
    this.line(cam, g.frame, 5, '#ffffff');
  }

  // Corner flags (S-50): one on each corner, sorted in with the players so whoever is nearer the camera covers it. A 1.5 m pole at the players' own
  // scale (figure()), with the home side's shirt colour on it, stirring a little in the wind. t is match time, so a frame always looks the same.
  cornerFlags(cam) { return CORNERS.map(([x, y], n) => ({ corner: n, x, y, d: cam.p(x, y)?.[2] ?? 0 })); }
  drawCornerFlag(cam, it, t = 0) {
    const p = cam.p(it.x, it.y); if (!p) return;
    const fg = this.figure(cam, p, it.x, it.y); if (fg.alpha < 0.02) return;
    const c = this.c, h = fg.h * 0.81, x = p[0], y = p[1], top = y - h, fw = h * 0.34, fh = h * 0.27;
    if (x < -fw * 2 || x > W + fw * 2 || top > H || y < 0) return;
    c.save(); c.globalAlpha *= fg.alpha;
    c.fillStyle = 'rgba(0,0,0,0.35)'; c.beginPath(); c.ellipse(x + h * 0.05, y, h * 0.09, h * 0.03, 0, 0, Math.PI * 2); c.fill();
    c.lineCap = 'round'; c.lineJoin = 'round';
    c.strokeStyle = '#f4f4f5'; c.lineWidth = Math.max(2, h * 0.04); c.beginPath(); c.moveTo(x, y); c.lineTo(x, top); c.stroke();
    const w = k => Math.sin(t * 5 + it.corner * 1.7 - k * 2.4) * fh * 0.14 * k;   // the free end moves most
    c.beginPath(); c.moveTo(x, top); c.quadraticCurveTo(x + fw * 0.5, top + w(0.5) * 2, x + fw, top + fh * 0.12 + w(1));
    c.lineTo(x + fw, top + fh * 0.88 + w(1)); c.quadraticCurveTo(x + fw * 0.5, top + fh + w(0.5) * 2, x, top + fh); c.closePath();
    c.fillStyle = this.hc; c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = Math.max(1, h * 0.015); c.stroke();   // a light edge, so a green or dark flag still shows on the grass
    c.restore();
  }

  // The shirt number on a player's disc: the league's real number, or for a test match's made-up players the last two digits of the id.
  shirtNo(id) {
    this._no ||= new Map((this.season?.players || []).map(p => [String(p.id), p.number]));
    const n = this._no.get(String(id));
    return n == null || n === '' ? shirt(id) : String(n);
  }
  // A shirt number, drawn once into a small picture and stamped from then on: setting the font and drawing text for 22 players every frame
  // was most of the cost of the whole picture (about nine tenths of drawPlayer). Sizes are rounded so the same few pictures are reused.
  number(str, x, y, size, colour) {
    // Sizes snap to a few steps (the picture is scaled to the exact size when stamped), so there are only a handful of pictures per number.
    const fs = Math.max(10, 2 * Math.round(size / 2)), key = `${str}|${fs}|${colour}`, cache = (this._numCache ||= new Map());
    let spr = cache.get(key);
    if (!spr) {
      const k = 2, w = Math.ceil(fs * 0.8 * String(str).length) + 4, h = Math.ceil(fs * 1.4);   // roomy: no measuring the text
      const cv = document.createElement('canvas');
      cv.width = w * k; cv.height = h * k;
      const g = cv.getContext('2d'); g.scale(k, k); g.font = `900 ${fs}px ${FONT}`; g.fillStyle = colour; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(str, w / 2, h / 2);
      spr = { cv, w, h };
      if (cache.size > 3000) cache.clear();
      cache.set(key, spr);
    }
    const r = size / fs;
    this.c.drawImage(spr.cv, x - spr.w * r / 2, y - spr.h * r / 2, spr.w * r, spr.h * r);
  }
  // B-33: every figure on the pitch (players, the referee, his assistants, a player on the ground) is sized by one rule. His real height at this
  // distance times the shot's boost (cam.boost), never shorter than 1.85 m at the camera's scale (steep cameras) nor than MIN_FIGURE px, and never taller than the shot's
  // limit (cam.cap): someone right by the lens is held at that size and fades out of shot, instead of filling the screen.
  figure(cam, p, x, y) {
    const b = cam.boost ?? 1, head = cam.p(x, y, 1.85), h = Math.max((head ? p[1] - head[1] : Math.max(10, p[2] * 0.6) * 2) * b, 1.85 * p[2] * b, MIN_FIGURE);
    const k = Math.min(1, cam.cap / h);
    return { h: h * k, k, alpha: clamp(1 - (h / cam.cap - 1.25) / 0.75, 0, 1) };
  }
  drawPlayer(cam, it, holder) { const c = this.c; c.save(); try { this.drawPlayerBody(cam, it, holder); } finally { c.restore(); } }
  drawPlayerBody(cam, it, holder) {
    const c = this.c, p = cam.p(it.x, it.y); if (!p) return;
    const fg = this.figure(cam, p, it.x, it.y); if (fg.alpha < 0.02) return;
    c.globalAlpha *= fg.alpha;
    const side = it.i < this.nHome ? 0 : 1;
    let col = side ? this.ac : this.hc;
    if (this.gkIdx.has(it.i)) col = side ? '#a855f7' : '#f5b042';
    const kit = this.kitOf(it); if (kit) col = kit.main;
    const r = Math.max(10, p[2] * 0.6) * fg.k;
    // How tall he is drawn: see figure().
    const top = p[1] - fg.h;
    // Shadow, so he stands on the grass rather than touching it at one point: a dark contact shadow right under the feet, as wide as the body and centred
    // on it, with a softer, wider one cast a little to the side. Lite drawing keeps two plain ellipses (gradients cost too much on a slow phone).
    const sw = Math.max(12, fg.h * 0.42), sy = p[1] - sw * 0.1;
    if (this.lite) {
      c.fillStyle = 'rgba(0,0,0,0.22)'; c.beginPath(); c.ellipse(p[0] + sw * 0.3, sy, sw * 1.3, sw * 0.4, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = 'rgba(0,0,0,0.45)'; c.beginPath(); c.ellipse(p[0], sy, sw * 0.7, sw * 0.24, 0, 0, Math.PI * 2); c.fill();
    } else {
      c.save(); c.translate(p[0], sy); c.scale(1, 0.3);
      const wide = c.createRadialGradient(sw * 0.35, 0, 0, sw * 0.35, 0, sw * 1.7); wide.addColorStop(0, 'rgba(0,0,0,0.30)'); wide.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = wide; c.beginPath(); c.arc(sw * 0.35, 0, sw * 1.7, 0, Math.PI * 2); c.fill();
      const core = c.createRadialGradient(0, 0, 0, 0, 0, sw * 0.95); core.addColorStop(0, 'rgba(0,0,0,0.70)'); core.addColorStop(0.65, 'rgba(0,0,0,0.5)'); core.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = core; c.beginPath(); c.arc(0, 0, sw * 0.95, 0, Math.PI * 2); c.fill(); c.restore();
    }
    // A diving keeper (S-10): the whole figure tips over from his feet towards the way he goes (as it looks from this camera), off the ground, arms out.
    const dv = it.dive;
    let tilt = 0;
    if (dv && dv.k > 0.01) {
      const q = cam.p(it.x + dv.dx, it.y + dv.dy), sdx = q ? q[0] - p[0] : dv.dy, dir = Math.abs(sdx) < 0.5 ? (dv.dy >= 0 ? 1 : -1) : Math.sign(sdx);
      tilt = dir * Math.min(1.45, 0.45 + 0.35 * dv.dist) * dv.k;
      const lift = cam.p(it.x, it.y, dv.lift);
      c.save(); c.translate(p[0], lift ? lift[1] : p[1]); c.rotate(tilt); c.translate(-p[0], -p[1]);
    }
    // body: a short upright capsule, like a player figure seen from the stand
    const bx = p[0], bh = p[1] - top, bw = Math.max(12, bh * 0.42);
    // Which way he faces (the way he runs, or at the ball when he is standing) as this camera sees it: front, back or side on.
    const spd = Math.hypot(it.vx, it.vy), wv = Math.min(1, spd / 1.5), ball = this.ballAt || [52.5, 34, 0];
    let tx = ball[0] - it.x, ty = ball[1] - it.y; const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
    let fx = (spd ? it.vx / spd : 0) * wv + tx * (1 - wv), fy = (spd ? it.vy / spd : 0) * wv + ty * (1 - wv);
    if (Math.hypot(fx, fy) < 0.05) { fx = tx; fy = ty; }
    const theta = cam.turn(it.x, it.y, fx, fy), turn = turnIndex(theta);
    // The shirt as the kit editor draws it (pattern, crest, logo or whole-kit design), turned to the camera, with this player's own print:
    // the small chest number at the front, his surname and big number at the back.
    c.drawImage(this.bodyOf(it, kit, col, turn), bx - bw / 2, top + bh * 0.28, bw, bh * 0.72);   // already cut to shape (bodyOf)
    this.drawHead(bx, top + bh * 0.16, bw * 0.34, TURNS[turn]);
    if (this.hats?.[side ? 'away' : 'home']) this.drawSantaHat(bx, top + bh * 0.16, bw * 0.34, TURNS[turn]);
    if (holder) { c.lineWidth = 3; c.strokeStyle = '#fff'; c.beginPath(); c.ellipse(p[0], p[1], r * 1.5, r * 0.6, 0, 0, Math.PI * 2); c.stroke(); }
    const pl = this.d.players[it.i];
    if (tilt) c.restore();
    if (holder) {
      const name = lastName(pl.name).toUpperCase(), fs = 24;
      // S-44: the boosted captain's tag glows in the boost colours and carries a small C badge
      const tm = this.d.teams?.[side ? 'away' : 'home'], boosted = !!tm?.captain_boost && String(tm.captain) === String(pl.id), B = boosted ? 30 : 0;
      c.font = `900 ${fs}px ${FONT}`; const w = c.measureText(name).width + 28 + B, x0 = bx - w / 2;
      if (boosted) { c.save(); c.shadowColor = 'rgba(144,90,255,.95)'; c.shadowBlur = 18; this.pill(x0, top - 46, w, 36, 'rgba(6,26,56,0.88)', 10); c.restore(); }
      this.pill(x0, top - 46, w, 36, 'rgba(6,26,56,0.88)', 10);
      c.fillStyle = (side ? this.kitArt?.away?.field?.main : this.kitArt?.home?.field?.main) || (side ? this.ac : this.hc); c.fillRect(x0, top - 46, 6, 36);   // the team's colour, not the goalkeeper's own shirt (B-22)
      this.text(name, bx + 3 - B / 2, top - 20, { size: fs, weight: 900, align: 'center' });
      if (boosted) {
        c.save(); c.lineWidth = 2; c.strokeStyle = '#a04dff'; c.beginPath(); c.roundRect(x0, top - 46, w, 36, 10); c.stroke();
        this.boostBadge(x0 + w - 22, top - 28, 12); c.restore();
      }
    }
  }

  // The boosted captain's badge (S-44, S-45): a C on the boost gradient, as on the line-up (css/match-lineup.css .mk-cap.is-boost).
  boostBadge(cx, cy, r) {
    const c = this.c, g = c.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    g.addColorStop(0, '#4080ff'); g.addColorStop(1, '#a04dff');
    c.fillStyle = g; c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fill();
    this.text('C', cx, cy + r * 0.45, { size: Math.round(r * 1.3), weight: 900, align: 'center', colour: '#fff' });
  }

  // A player's body for one turn: the kit sprite plus his print, drawn once and kept (22 players x 24 turns at most), so a frame is just a stamp.
  bodyOf(it, kit, col, turn) {
    const side = it.i < this.nHome ? 0 : 1, pl = this.d.players[it.i], key = `${side}|${this.gkIdx.has(it.i) ? 1 : 0}|${pl.id}|${turn}|${kit ? 'kit' : col}`;
    const cache = (this._bodies ||= new Map());
    let b = cache.get(key);
    if (!b) {
      const src = kitSprite(kit?.design || cleanDesign({ colours: [col, col, col] }), kit?.imgs || {}, 144, TURNS[turn]);
      b = document.createElement('canvas'); b.width = src.width; b.height = src.height;
      const g = b.getContext('2d'); g.drawImage(src, 0, 0);
      drawPrint(g, { name: lastName(pl.name).toUpperCase(), number: this.shirtNo(pl.id), ink: kit?.ink || onColour(kit?.main || col) }, 0, 0, b.width, b.height, TURNS[turn]);
      // The capsule the body is drawn in, cut once here: cutting it for 22 players every frame is slow to paint.
      g.globalCompositeOperation = 'destination-in'; g.beginPath(); g.roundRect(0, 0, b.width, b.height, b.width / 2); g.fill();
      if (cache.size > 900) cache.clear();
      cache.set(key, b);
    }
    return b;
  }

  // The head, turned to the camera: a face (eyes and a mouth) when his front is towards us, hair round the back of it when his back is.
  drawHead(cx, cy, R, theta) {
    const c = this.c, cs = Math.cos(theta), sn = Math.sin(theta);
    c.fillStyle = '#f1c9a5'; c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.fill();
    c.save(); c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.clip();
    c.fillStyle = '#2b2118';
    const back = Math.min(1, Math.max(0, (-cs + 0.15) / 0.75));   // 0 = face to us, 1 = back of the head to us
    c.fillRect(cx - R, cy - R, R * 2, R * 2 * (0.36 + 0.64 * back));   // a hairline across the top, falling to cover the whole head from behind
    if (Math.abs(sn) > 0.45 && cs > -0.3) { c.beginPath(); c.ellipse(cx - sn * R * 0.62, cy + R * 0.05, R * 0.5, R * 0.95, 0, 0, Math.PI * 2); c.fill(); }   // side on: the back of the head
    c.restore();
    if (cs > -0.2) {
      c.fillStyle = '#1b1b1f';
      for (const a of [-0.5, 0.5]) {   // eyes sit either side of his front, on the head's curve
        const k = Math.cos(a + theta); if (k < 0.2) continue;
        c.beginPath(); c.ellipse(cx + R * 0.9 * Math.sin(a + theta), cy + R * 0.12, Math.max(0.8, R * 0.13 * k), Math.max(1.1, R * 0.2), 0, 0, Math.PI * 2); c.fill();
      }
      if (cs > 0.3) { c.strokeStyle = '#7a4a3a'; c.lineWidth = Math.max(1, R * 0.08); c.beginPath(); c.arc(cx + R * 0.9 * sn, cy + R * 0.42, R * 0.28 * cs, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke(); }
    }
  }

  // A Santa hat on the head (S-53, Advent): a red cone sitting on a white fur band, flopping over towards the back of his head, with a
  // white bobble on the tip. Drawn after the head, so the band covers the hairline.
  drawSantaHat(cx, cy, R, theta) {
    const c = this.c, sn = Math.sin(theta), cs = Math.cos(theta);
    const flop = (Math.abs(sn) > 0.2 ? -Math.sign(sn) : 1) * (0.5 + 0.5 * Math.abs(sn)) * (cs < -0.3 ? 0.6 : 1);   // the tip hangs away from where he faces
    const by = cy - R * 0.45, tipX = cx + flop * R * 1.25, tipY = by - R * 0.95;
    c.fillStyle = '#d42a2a';
    c.beginPath(); c.moveTo(cx - R * 0.95, by);
    c.quadraticCurveTo(cx - R * 0.55, by - R * 1.35, tipX, tipY);
    c.quadraticCurveTo(cx + R * 0.35, by - R * 0.75, cx + R * 0.95, by); c.closePath(); c.fill();
    c.fillStyle = 'rgba(0,0,0,0.18)';   // a little shade down the far side of the cone
    c.beginPath(); c.moveTo(cx + R * 0.2, by); c.quadraticCurveTo(cx + R * 0.35, by - R * 0.75, tipX, tipY); c.quadraticCurveTo(cx + R * 0.55, by - R * 0.5, cx + R * 0.95, by); c.closePath(); c.fill();
    c.fillStyle = '#ffffff';
    c.beginPath(); c.roundRect(cx - R * 1.08, by - R * 0.22, R * 2.16, R * 0.5, R * 0.25); c.fill();
    c.beginPath(); c.arc(tipX, tipY, Math.max(1.5, R * 0.3), 0, Math.PI * 2); c.fill();
  }

  drawBall(cam, st) {
    const c = this.c, [x, y, z] = st.ball, alpha = st.ballAlpha ?? (st.inPlay ? 1 : 0.4);
    if (alpha < 0.02) return;
    const g = cam.p(x, y, 0), b = cam.p(x, y, z + 0.11); if (!g || !b) return;
    c.save(); c.globalAlpha = alpha;
    if (this.trail.length > 2 && st.inPlay) {
      c.beginPath(); c.moveTo(this.trail[0][0], this.trail[0][1]);
      for (const q of this.trail) c.lineTo(q[0], q[1]);
      const tg = c.createLinearGradient(this.trail[0][0], this.trail[0][1], b[0], b[1]); tg.addColorStop(0, 'rgba(255,255,255,0)'); tg.addColorStop(1, 'rgba(255,255,255,0.45)');
      c.strokeStyle = tg; c.lineWidth = Math.max(2, b[2] * 0.18); c.lineCap = 'round'; c.stroke();
    }
    const r = Math.max(4.5, b[2] * 0.22);
    c.fillStyle = 'rgba(0,0,0,0.4)'; c.beginPath(); c.ellipse(g[0], g[1], r * 1.1, r * 0.5, 0, 0, Math.PI * 2); c.fill();
    const bg = c.createRadialGradient(b[0] - r / 3, b[1] - r / 3, 1, b[0], b[1], r);
    bg.addColorStop(0, '#ffffff'); bg.addColorStop(1, '#c9ced6');
    c.fillStyle = bg; c.beginPath(); c.arc(b[0], b[1] - r * 0.2, r, 0, Math.PI * 2); c.fill();
    c.strokeStyle = 'rgba(0,0,0,.5)'; c.lineWidth = 1; c.beginPath(); c.arc(b[0], b[1] - r * 0.2, r, 0, Math.PI * 2); c.stroke();
    c.restore();
  }

  drawClipOverlays(s, local, tSim, plan) {
    const clip = s.clip, ev = clip.e;
    // Opening tag: minute + moment type
    const tagA = seg01(local, 0.3, 0.8) * (1 - seg01(local, 3.2, 3.7));
    if (s.type === 'clip' && tagA > 0) {
      const pen = ev.subtype === 'penalty' && clip.kind !== 'goal' && clip.kind !== 'woodwork';   // S-33: a penalty not scored
      const label = pen ? (ev.outcome === 'saved' ? 'PENALTY SAVED' : 'PENALTY MISSED') : { goal: 'GOAL', chance: 'BIG CHANCE', save: 'GREAT SAVE', woodwork: 'OFF THE WOODWORK', red: 'RED CARD', yellow: 'BOOKING' }[clip.kind];
      const team = ev.team === this.home.code ? this.home : this.away;
      const x = 70 - (1 - easeOut(tagA)) * 60, y = H - 150;
      this.c.save(); this.c.globalAlpha = tagA;
      this.pill(x, y, 110, 54, this.limeGrad(x, y, x + 110, y + 54), 10);
      this.text(`${ev.minute}'`, x + 55, y + 38, { size: 30, weight: 900, align: 'center', colour: '#fff' });
      this.pill(x + 120, y, 360, 54, 'rgba(6,26,56,0.88)', 10);
      this.c.fillStyle = safeColour(team.colour); this.c.fillRect(x + 120, y, 6, 54);
      if (pen) { this.c.fillStyle = '#ef4444'; this.c.beginPath(); this.c.arc(x + 150, y + 27, 10, 0, Math.PI * 2); this.c.fill(); }   // the red ball chip of the lineup and events
      this.text(label, x + (pen ? 170 : 142), y + 37, { size: 26, weight: 900, spacing: 3 });
      this.c.restore();
    }
    if (s.type === 'replay') {
      const a = seg01(local, 0.1, 0.5);
      this.c.save(); this.c.globalAlpha = a;
      this.pill(W - 290, 52, 220, 56, 'rgba(6,26,56,0.88)', 12);
      this.c.fillStyle = LIME; this.c.beginPath(); this.c.arc(W - 258, 80, 9, 0, Math.PI * 2); this.c.fill();
      this.text('REPLAY', W - 236, 91, { size: 30, weight: 900, spacing: 4 });
      this.c.restore();
      this.c.fillStyle = 'rgba(66,165,245,0.9)'; this.c.fillRect(0, 0, W, 5); this.c.fillRect(0, H - 5, W, 5);
    }
    // Goal banner
    if (s.type === 'clip' && clip.kind === 'goal') {
      const since = (tSim - ev.t) / s.speed;
      if (since >= 0) this.goalBanner(ev, since);
    } else if (s.type === 'clip' && (clip.kind === 'yellow' || clip.kind === 'red')) {
      // Caption appears as the referee shows the card.
      const k = plan?.cards.find(x => x.e === ev);
      const since = tSim - (k ? k.t + (k.second ? RED_AT : 0) : clip.t + 2);
      if (since >= 0 && since < 3.4) this.lowerThird(clip, since);
    } else if (s.type === 'clip') {
      const since = (tSim - clip.t) / s.speed;
      if (since >= 0 && since < 3.2) this.lowerThird(clip, since);
    }
  }

  // `hold` = seconds before the banner slides away (the broadcast view keeps it up longer).
  goalBanner(ev, t, hold = 3.6) {
    const c = this.c, team = ev.team === this.home.code ? this.home : this.away, col = safeColour(team.colour);
    const inK = easeOut(t / 0.45), outK = seg01(t, hold, hold + 0.5), a = 1 - outK;
    if (a <= 0) return;
    const y = H - 330, h = 190;
    c.save(); c.globalAlpha = a;
    c.translate(-(1 - inK) * W, 0);
    c.save(); c.beginPath(); c.moveTo(0, y); c.lineTo(W * 0.78, y); c.lineTo(W * 0.72, y + h); c.lineTo(0, y + h); c.closePath(); c.clip();
    const g = c.createLinearGradient(0, 0, W * 0.8, 0); g.addColorStop(0, col); g.addColorStop(1, shade(col, 0.45));
    c.fillStyle = g; c.fillRect(0, y, W, h);
    this.stripes(t * 3, 0.7);
    c.restore();
    c.fillStyle = this.limeGrad(0, y + h, W * 0.72, y + h + 12);
    c.beginPath(); c.moveTo(0, y + h); c.lineTo(W * 0.72, y + h); c.lineTo(W * 0.715, y + h + 12); c.lineTo(0, y + h + 12); c.fill();
    this.pill(90, y + 28, 134, 134, 'rgba(255,255,255,0.95)', 67);
    this.logoAt(team, 157, y + 95, 108);
    const tc = onColour(col);
    const pop = 1 + 0.12 * Math.max(0, 1 - t / 0.35);
    c.save(); c.translate(270, y + 128); c.scale(pop, pop);
    this.text('GOAL!', 0, 0, { size: 128, weight: 900, italic: true, colour: tc, shadow: 16 });
    c.restore();
    const sc = this.scoreAt(ev.t + 0.01, false);   // the new score, even while VAR checks it
    const name = this.names[ev.scorer] || '';
    this.text(`${name.toUpperCase()}${ev.own_goal ? '  (OG)' : ''}`, 740, y + 88, { size: 50, weight: 900, colour: tc, italic: true });
    this.text(`${ev.minute}'${ev.assist ? `   ·   ASSIST ${lastName(this.names[ev.assist]).toUpperCase()}` : ''}   ·   ${this.home.code} ${sc[0]}-${sc[1]} ${this.away.code}`,
      742, y + 140, { size: 30, weight: 800, colour: tc, alpha: 0.9 });
    c.restore();
    if (this.festive?.[team === this.home ? 'home' : 'away'] && t < FESTIVE_HOLD) this.festiveGoal(ev, team, t);
  }

  // The festive goal graphic (S-53, Advent): for a club that has it, the first moments of its goal are a full-screen winter night
  // with snow falling, the club's crest on a white disc and a big snow-capped GOAL!, then it fades to the usual banner underneath.
  festiveGoal(ev, team, t) {
    const c = this.c, col = safeColour(team.colour);
    const a = easeOut(t / 0.3) * (1 - seg01(t, FESTIVE_HOLD - 0.5, FESTIVE_HOLD));
    if (a <= 0) return;
    c.save(); c.globalAlpha = a;
    const sky = c.createRadialGradient(W / 2, H * 0.42, 60, W / 2, H * 0.5, W * 0.7);
    sky.addColorStop(0, shade(col, 0.55)); sky.addColorStop(0.55, '#0b1d3a'); sky.addColorStop(1, '#040a17');
    c.fillStyle = sky; c.fillRect(0, 0, W, H);
    // Snow: three layers, far ones small and slow, near ones big and quick, each flake swaying; placed by its index so it never jumps.
    for (let i = 0; i < 260; i++) {
      const r1 = flake(i, 1), r2 = flake(i, 2), r3 = flake(i, 3), near = i % 3, size = [2.5, 4.5, 8][near] * (0.7 + 0.6 * r3), speed = [70, 120, 210][near];
      const x = (r1 * (W + 120) - 60 + Math.sin(t * (0.8 + r2) + i) * 24 * (near + 1)) % (W + 60), yy = ((r2 * (H + 80)) + t * speed) % (H + 80) - 40;
      c.globalAlpha = a * (0.45 + 0.2 * near); c.fillStyle = '#ffffff'; c.beginPath(); c.arc(x, yy, size, 0, Math.PI * 2); c.fill();
    }
    c.globalAlpha = a;
    // The crest on a white disc, with a ring of the club's colour; it drops in with a little bounce.
    const drop = 1 - easeOut(Math.min(1, t / 0.55)), cy = H * 0.36 - drop * 120, R = 150;
    c.fillStyle = col; c.beginPath(); c.arc(W / 2, cy, R + 14, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#ffffff'; c.beginPath(); c.arc(W / 2, cy, R, 0, Math.PI * 2); c.fill();
    this.logoAt(team, W / 2, cy, R * 1.45);
    // GOAL! with snow settled along the top of the letters.
    const pop = 1 + 0.18 * Math.max(0, 1 - (t - 0.2) / 0.35), gy = H * 0.74;
    c.save(); c.translate(W / 2, gy); c.scale(pop, pop);
    c.font = `italic 900 230px ${FONT}`; const gw = c.measureText('GOAL!').width;
    this.text('GOAL!', 0, 0, { size: 230, weight: 900, italic: true, align: 'center', colour: '#ffffff', shadow: 28 });
    c.fillStyle = '#ffffff';
    for (let k = 0; k < 14; k++) { const px = -gw / 2 + 50 + k * (gw - 40) / 13, w = 26 + flake(k, 7) * 30; c.beginPath(); c.ellipse(px, -160 + flake(k, 8) * 8, w, 13 + flake(k, 9) * 6, 0, 0, Math.PI * 2); c.fill(); }
    c.restore();
    const name = this.names[ev.scorer] || '';
    this.text(`${name.toUpperCase()}${ev.own_goal ? '  (OG)' : ''}  ·  ${ev.minute}'`, W / 2, gy + 90, { size: 48, weight: 900, italic: true, align: 'center', colour: '#ffffff', shadow: 12 });
    c.restore();
  }

  lowerThird(clip, t) {
    const c = this.c, ev = clip.e;
    const a = easeOut(t / 0.3) * (1 - seg01(t, 2.7, 3.2));
    const text = clip.kind === 'save' ? `SAVE!  ·  ${this.keeperName(ev)}` : clip.kind === 'woodwork' ? `OFF THE ${ev.end_z > 2.2 ? 'BAR' : 'POST'}!  ·  ${lastName(this.names[ev.player])}`
      : clip.kind === 'red' ? `${ev.card === 'second_yellow' ? 'SECOND YELLOW' : 'RED CARD'}  ·  ${this.names[ev.player]}` : clip.kind === 'yellow' ? `YELLOW CARD  ·  ${this.names[ev.player]}`
      : `SO CLOSE!  ·  ${lastName(this.names[ev.player])}  ·  xG ${ev.xg?.toFixed(2)}`;
    const cardCol = clip.kind === 'red' ? '#ef4444' : clip.kind === 'yellow' ? '#facc15' : null;
    const second = clip.kind === 'red' && ev.card === 'second_yellow';   // yellow and red together
    c.save(); c.globalAlpha = a;
    c.font = `900 38px ${FONT}`; const w = c.measureText(text).width + 70 + (cardCol ? 50 : 0) + (second ? 20 : 0);
    const x = W / 2 - w / 2, y = H - 240;
    this.pill(x, y, w, 76, 'rgba(6,26,56,0.9)', 14);
    c.fillStyle = this.limeGrad(x, y, x + w, y); c.fillRect(x, y + 70, w * easeOut(t / 0.6), 6);
    if (cardCol) {
      if (second) { c.fillStyle = '#facc15'; c.beginPath(); c.roundRect(x + 44, y + 20, 34, 48, 5); c.fill(); c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = 2; c.stroke(); }
      c.fillStyle = cardCol; c.beginPath(); c.roundRect(x + 30, y + 14, 34, 48, 5); c.fill();
      if (second) { c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = 2; c.stroke(); }
    }
    this.text(text, W / 2 + (cardCol ? 25 : 0) + (second ? 10 : 0), y + 51, { size: 38, weight: 900, align: 'center' });
    c.restore();
  }
  keeperName(ev) {
    const save = this.d.events.find(e => e.type === 'save' && e.t >= ev.t && e.t - ev.t < 3);
    return save ? lastName(this.names[save.player]).toUpperCase() : 'KEEPER';
  }

  // ------------------------------------------------ persistent overlays


  // The round's look (0.36): its design (Classic, Finals, Grand Final, Christmas, Derby, or any look added as data), its accent,
  // banner and ornament, and the round's own name for the plate above the score bug ("Opening Week").
  look() {
    if (this._look) return this._look;
    const S = this.season || {}, fx = this.fx || {}, row = S.looks?.[fx.look], r = S.rounds?.[fx.week] || {};
    const stage = stageName(fx);
    const big = stage || r.name || r.label || (fx.week != null ? `Week ${fx.week}` : '');
    const small = stage ? (r.name || r.label || '') : (r.name && r.numbered && r.no ? `Round ${r.no}` : '');
    const rl = resolveLook(fx.look, row);
    const cup = !stage && fx.cup ? cupLabel(fx, S)?.toUpperCase() : null;   // a Summer Cup group match names its group: "ROUND 7 · SUMMER CUP · GROUP A" (S-51)
    return (this._look = { key: rl.key, accent: rl.accent, banner: stage ? '' : cup || rl.banner || '', ornament: rl.ornament || '', theme: rl.theme, big, small });   // a stage names itself: "SEMI-FINAL", not "SEMI-FINAL · FINALS"
  }

  // The score bug in the round's design: a plate with the round's name above, then the board. Both the highlights and the
  // broadcast view draw it, so a Grand Final looks like a Grand Final in either.
  scoreBoard(x, y, sc, clock) {
    const c = this.c, L = this.look(), w = 560, h = 64, key = L.key, acc = L.accent, th = L.theme;
    const plateText = [L.ornament, L.big.toUpperCase(), L.banner && !L.big.toLowerCase().includes(L.banner.toLowerCase()) ? `· ${L.banner}` : ''].filter(Boolean).join(' ');   // "MOVEMBER ROUND", not "MOVEMBER ROUND · MOVEMBER"
    const pre = !!(this.fx?.preseason || this.season?.rounds?.[this.fx?.week]?.preseason), PRE = '#8522f0';
    const star = key === 'grand_final' ? '★ ' : '';
    const label = `${star}${plateText}${star ? ' ★' : ''}`.trim();
    c.save(); c.font = `900 22px ${FONT}`; const pw = Math.min(w, Math.max(180, c.measureText(label).width + label.length * 2 + 64)); c.restore();   // the width counts the letter spacing, so a long name isn't clipped
    const ph = 36, py = y - ph + 2;
    // What falls past the board: most of it behind the board (here), one piece in four in front (after the contents, below).
    const spill = pre ? null : spillOf(L), spillInk = th ? (spill === 'moustaches' ? [th.plate[1]] : spill === 'embers' ? [th.glow, th.plate[0], th.plate[1]] : [th.score[0], th.score[1], th.glow, th.ink]) : ['#ff7043', '#ffb199', '#ffd0a0'];
    if (spill) drawLookSpill(c, x, y, w, h, spill, spillInk, this._T || 0);
    const gold = (a, b) => { const g = c.createLinearGradient(x, py, x, py + ph); g.addColorStop(0, a); g.addColorStop(1, b); return g; };
    // plate
    let plateFill = 'rgba(21,101,192,.95)', plateInk = '#fff';
    if (key === 'finals') { plateFill = gold('#ffe08a', '#f5c542'); plateInk = '#2a1d00'; }
    else if (key === 'grand_final') { plateFill = gold('#fff3b0', '#d4a900'); plateInk = '#2a1d00'; }
    else if (key === 'christmas') { plateFill = '#c62828'; }
    else if (key === 'derby') { plateFill = gold('#ff8a50', '#ff7043'); plateInk = '#1b0a00'; }
    else if (th) { const g = c.createLinearGradient(x, 0, x + pw, 0); g.addColorStop(0, th.plate[0]); g.addColorStop(1, th.plate[1]); plateFill = g; plateInk = th.plateInk; }
    else if (key !== 'classic' && acc) { plateFill = acc; plateInk = onColour(acc); }
    if (pre) { plateFill = PRE; plateInk = '#fff'; }
    c.save(); c.shadowColor = 'rgba(0,0,0,.4)'; c.shadowBlur = 16;
    c.beginPath(); c.moveTo(x, py + ph + 6); c.lineTo(x, py + 12); c.quadraticCurveTo(x, py, x + 12, py); c.lineTo(x + pw - 14, py); c.lineTo(x + pw + 4, py + ph + 6); c.closePath(); c.fillStyle = plateFill; c.fill(); c.restore();
    if (key === 'christmas') { c.save(); c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.moveTo(x + 3, py + ph + 4); c.lineTo(x + 3, py + 12); c.quadraticCurveTo(x + 3, py + 3, x + 12, py + 3); c.lineTo(x + pw - 16, py + 3); c.lineTo(x + pw - 3, py + ph + 4); c.stroke(); c.restore(); }
    this.text(label, x + pw / 2 - 2, py + 27, { size: 22, weight: 900, align: 'center', colour: plateInk, spacing: 2 });
    // board
    c.save(); c.shadowColor = key === 'grand_final' ? 'rgba(255,215,0,.55)' : 'rgba(0,0,0,.4)'; c.shadowBlur = key === 'grand_final' ? 30 : 20;
    const down = (a, b) => { const g = c.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, a); g.addColorStop(1, b); return g; };
    let fill = down('#0d2a52', '#061430');
    if (key === 'finals') fill = down('#2c2410', '#141007');
    else if (key === 'christmas') fill = 'rgba(15,38,26,0.95)';
    else if (key === 'grand_final') fill = down('#2a2308', '#0b101a');
    else if (th) { const g = c.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, th.bg[0]); g.addColorStop(1, th.bg[1]); fill = g; }
    else if (key === 'derby') { const g = c.createLinearGradient(x, 0, x + w, 0); g.addColorStop(0, mixHex(this.hc, '#0b0f17', 0.42)); g.addColorStop(0.44, '#0b0f17'); g.addColorStop(0.56, '#0b0f17'); g.addColorStop(1, mixHex(this.ac, '#0b0f17', 0.42)); fill = g; }
    this.pill(x, y, w, h, fill, [0, 14, 14, 14]);
    c.restore();
    // trim
    c.save(); c.lineWidth = 3;
    if (key === 'finals') { c.strokeStyle = '#f5c542'; c.beginPath(); c.roundRect(x, y, w, h, [0, 14, 14, 14]); c.stroke(); }
    else if (key === 'grand_final') { c.strokeStyle = '#ffd700'; c.lineWidth = 4; c.beginPath(); c.roundRect(x, y, w, h, [0, 14, 14, 14]); c.stroke(); c.lineWidth = 1.5; c.strokeStyle = 'rgba(255,215,0,.6)'; c.beginPath(); c.roundRect(x + 5, y + 5, w - 10, h - 10, 10); c.stroke(); }
    else if (key === 'christmas') {
      c.beginPath(); c.roundRect(x, y, w, h, [0, 14, 14, 14]); c.clip();
      c.lineWidth = 7; const cols = ['#c62828', '#ffffff', '#2e7d32'];
      for (let i = -h, k = 0; i < w + h; i += 16, k++) { c.strokeStyle = cols[k % 3]; c.beginPath(); c.moveTo(x + i, y + h + 4); c.lineTo(x + i + h + 8, y - 4); c.stroke(); }
      c.fillStyle = 'rgba(15,38,26,.97)'; c.beginPath(); c.roundRect(x + 5, y + 5, w - 10, h - 10, 10); c.fill();
    } else if (key === 'derby') { c.beginPath(); c.roundRect(x, y, w, h, [0, 14, 14, 14]); c.clip(); c.fillStyle = '#ff7043'; c.fillRect(x, y + h - 5, w, 5); }
    else if (th) { c.strokeStyle = th.edge; c.lineWidth = 2; c.beginPath(); c.roundRect(x, y, w, h, [0, 14, 14, 14]); c.stroke(); }
    else if (key !== 'classic' && acc) { c.strokeStyle = acc; c.beginPath(); c.roundRect(x, y, w, h, [0, 14, 14, 14]); c.stroke(); }
    if (pre) { c.strokeStyle = PRE; c.lineWidth = 4; c.beginPath(); c.roundRect(x, y, w, h, [0, 14, 14, 14]); c.stroke(); }
    c.restore();
    // The artwork, then the look's effects over it. Chalk and beams take the look's colour; the older gold looks are gold.
    drawLookArt(c, x, y, w, h, artOf(L), artInk(L), this._T || 0, x + 246);
    if (th && !pre) drawLookFx(c, x, y, w, h, th, this._T || 0);
    else if (key === 'grand_final' && !pre) drawLookFx(c, x, y, w, h, { fx: ['shine', 'sparkle'], score: ['#ffe566', '#ffd700'] }, this._T || 0);
    const slant = (bx, by, bw, bh, s) => { c.beginPath(); c.moveTo(bx + s, by); c.lineTo(bx + bw, by); c.lineTo(bx + bw - s, by + bh); c.lineTo(bx, by + bh); c.closePath(); };
    const clubBar = (bx, colour) => { c.save(); c.shadowColor = colour; c.shadowBlur = 12; slant(bx, y + 10, 10, 44, 4); c.fillStyle = colour; c.fill(); c.shadowBlur = 0; c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 1.5; c.stroke(); c.restore(); };   // the outline keeps a near-black kit visible on the dark board
    // contents
    if (this.A.league) this.leagueFit((x + 12) + (44) / 2, (y + 10) + (44) / 2, 44, 44);
    clubBar(x + 68, this.hc);
    this.text(this.home.code, x + 88, y + 44, { size: 32, weight: 900 });
    // The score: a white block leaning with the stripes, underlined in the two clubs' colours.
    c.save(); c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = 10; c.shadowOffsetY = 2; slant(x + 182, y + 9, 128, 46, 10);
    const paper = c.createLinearGradient(0, y + 9, 0, y + 55); paper.addColorStop(0, '#ffffff'); paper.addColorStop(1, '#dfe6f0'); c.fillStyle = paper; c.fill(); c.restore();
    c.save(); slant(x + 182, y + 9, 128, 46, 10); c.clip(); c.fillStyle = this.hc; c.fillRect(x + 182, y + 51, 64, 4); c.fillStyle = this.ac; c.fillRect(x + 246, y + 51, 64, 4); c.fillStyle = 'rgba(11,31,63,.35)'; c.fillRect(x + 182, y + 50, 128, 1); c.restore();   // the hairline keeps a white kit visible on the white block
    if (th?.fx.includes('moustache')) {   // Movember: a moustache for the dash
      this.text(`${sc[0]}`, x + 246 - 26, y + 44, { size: 32, weight: 900, align: 'right', colour: DARK });
      this.text(`${sc[1]}`, x + 246 + 26, y + 44, { size: 32, weight: 900, align: 'left', colour: DARK });
      drawMoustache(c, x + 246, y + 31, 34, th.plate[0]);
    } else this.text(`${sc[0]} - ${sc[1]}`, x + 246, y + 44, { size: 32, weight: 900, align: 'center', colour: DARK });
    this.text(this.away.code, x + 322, y + 44, { size: 32, weight: 900 });
    clubBar(x + 404, this.ac);
    const clockFill = pre ? PRE : th ? th.clock : key === 'finals' || key === 'grand_final' ? gold('#ffe08a', '#d4a900') : key === 'christmas' ? '#c62828' : key === 'derby' ? '#ff7043' : this.limeGrad(x + 428, y, x + 548, y);
    c.save(); c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = 8; slant(x + 424, y + 12, 126, 40, 9); c.fillStyle = clockFill; c.fill(); c.restore();
    c.save(); slant(x + 424, y + 12, 126, 40, 9); c.clip(); c.fillStyle = 'rgba(255,255,255,.14)'; c.fillRect(x + 424, y + 12, 126, 18); c.restore();
    this.text(clock, x + 488, y + 42, { size: 26, weight: 900, align: 'center', colour: th && !pre ? th.clockInk : !pre && (key === 'finals' || key === 'grand_final' || key === 'derby') ? '#1b1400' : '#fff' });
    if (spill) drawLookSpill(c, x, y, w, h, spill, spillInk, this._T || 0, true);
    // A test match (made-up players) says so on screen, in the broadcast and the highlights.
    if (this.fx?.test) {
      const tw = 330, tx = W / 2 - tw / 2, ty = 22;
      c.save(); c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = 16; this.pill(tx, ty, tw, 50, '#ffd43b', 12); c.restore();
      c.fillStyle = '#1b1400'; for (let i = 0; i < 7; i++) c.fillRect(tx + 14 + i * 12, ty + 40, 7, 4);
      this.text('TEST MATCH', W / 2, ty + 36, { size: 34, weight: 900, align: 'center', colour: '#1b1400', spacing: 5 });
    }
  }

  drawBug() {
    const T = this._T, s = this.segAt(T);
    if (!['clip', 'replay'].includes(s.type)) return;
    const c = this.c, tSim = s.t0 + (T - s.start) * s.speed;
    const sc = this.scoreAt(tSim);
    const x = 60, y = 86;
    this.scoreBoard(x, y, sc, this.clockAt(tSim));
    this.addedBoard(x, y, tSim);
    // Corner watermark
    if (this.A.league) { c.globalAlpha = 0.75; this.leagueFit((W - 110) + (60) / 2, (H - 110) + (60) / 2, 60, 60); c.globalAlpha = 1; }
  }

  drawTransition(T) {
    // Branded wipe across every cut between segments.
    const c = this.c, len = 0.4;
    for (let i = 1; i < this.segs.length; i++) {
      const b = this.segs[i].start, d = T - b;
      if (d < -len || d > len) continue;
      const k = (d + len) / (2 * len);             // 0..1 across the cut
      const x = lerp(W * 1.25, -W * 0.6, easeInOut(k));
      c.save();
      c.translate(x, 0); c.transform(1, 0, -0.35, 1, 0, 0);
      c.fillStyle = DARK; c.fillRect(0, 0, W * 0.9, H);
      c.fillStyle = this.limeGrad(0, 0, 140, 0); c.fillRect(-60, 0, 60, H);
      c.fillStyle = 'rgba(66,165,245,0.35)'; c.fillRect(-110, 0, 22, H);
      c.fillStyle = this.limeGrad(W * 0.9, 0, W * 0.9 + 40, 0); c.fillRect(W * 0.9, 0, 40, H);
      c.restore();
      if (this.A.league && Math.abs(d) < len * 0.6) {
        const a = 1 - Math.abs(d) / (len * 0.6);
        c.save(); c.globalAlpha = a; this.leagueFit((W / 2 - 80) + (160) / 2, (H / 2 - 80) + (160) / 2, 160, 160); c.restore();
      }
    }
  }

  frame(T) { this._T = T; this.sceneT = null; this.draw(T); return this.cv; }
}

function shade(hex, k) {
  const c = safeColour(hex).slice(1), n = parseInt(c.length === 3 ? c.split('').map(x => x + x).join('') : c, 16);
  return `rgb(${((n >> 16) & 255) * k | 0},${((n >> 8) & 255) * k | 0},${(n & 255) * k | 0})`;
}

// ---------------------------------------------------------------- assets

// A crest drawn once into a canvas (longest side 512 px, its own shape kept). The score bug and the boards draw these every frame: an SVG was
// rasterised again each time and a PNG could be thrown out of the browser's decoded-image cache and decoded again mid-match (B-36).
function bake(img, side = 512) {
  if (!img) return null;
  const w = img.naturalWidth || img.width || side, h = img.naturalHeight || img.height || side, s = side / Math.max(w, h);
  const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(w * s)); cv.height = Math.max(1, Math.round(h * s));
  try { cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); } catch { return img; }
  cv._src = img;   // kept so rebake() can draw it again (9 Dec 2026)
  return cv;
}
// 9 Dec 2026: draws the baked crests again from their pictures, after a phone may have wiped them while the tab was in the background.
export function rebake(assets) {
  const all = [...Object.values(assets?.logos || {}), ...Object.values(assets?.logosAlt || {}), assets?.league];
  for (const cv of all) {
    if (!cv?._src || !cv.getContext) continue;
    try { const g = cv.getContext('2d'); g.clearRect(0, 0, cv.width, cv.height); g.drawImage(cv._src, 0, 0, cv.width, cv.height); } catch {}
  }
}

export async function loadAssets(teams) {
  const logos = {}, logosAlt = {};
  await Promise.all(teams.map(async t => {
    logos[t.code] = bake(await loadImg(logoPath(t.code)));
    logosAlt[t.code] = bake(await loadImg(logoPath(t.code, true)));
  }));
  const [league, title] = await Promise.all([loadImg('assets/brand/crest.svg').then(i => bake(i)), loadImg('assets/img/stadium-dusk.jpg')]);
  await Promise.all(['500 40px Oswald', '700 40px Oswald', '700 40px Figtree'].map(f => document.fonts.load(f).catch(() => {})));
  return { logos, logosAlt, league, title };
}

export { Frames, makeCam, makeCamAt, RIG, lerpCam, shade, clamp, lerp, easeOut, easeInOut, seg01, lastName, LIME, LIME2, YEL, DARK, FONT };
