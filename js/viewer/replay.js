// 2D top-down match replay drawn from a vLeague match file (see the simulator's OUTPUT_FORMAT.md).
// In live mode playback is locked to real time, so viewers can't skip ahead of the "broadcast".

import { safeColour } from './ui.js';
import { restartSpots } from './restarts.js';

const PAD = 30, SC = 10;   // canvas pixels: margin, per metre
// True scale on the 105 x 68 m pitch: a player is 0.5 m across the shoulders (R 0.25 m). The ball is really 0.22 m; it is drawn 0.5 m (R 2.5 px) because a
// true 1 px dot can't be followed. (Used to be players 2.4 m and the ball 1.1 m across, so the pitch looked tiny.)
const PLAYER_R = 0.25 * SC, BALL_R = 2.5;

export class Replay {
  constructor(canvas, data, { onFrame, kitArt = null } = {}) {
    this.kitArt = kitArt;
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.d = data; this.spots = restartSpots(data);
    this.onFrame = onFrame;
    const fr = data.frames.data;
    this.t0 = fr[0][0] / 10;
    this.t1 = fr[fr.length - 1][0] / 10;
    this.t = this.t0;
    this.speed = 4;
    this.playing = false;
    this.maxT = null;          // function returning the latest viewable time (live mode)
    this.nHome = data.teams.home.lineup.length;
    const idxOf = new Map(data.players.map(p => [p.id, p.idx]));
    this.onAt = new Map((data.events || []).filter(e => e.type === 'substitution').map(e => [idxOf.get(e.player), e.t]));   // a substitute appears when he comes on
    this.cols = [safeColour(data.teams.home.colour), safeColour(data.teams.away.colour)];
    this.half2 = data.periods[1]?.start_t ?? Infinity;
    this._last = 0;
    this._raf = requestAnimationFrame(ts => this._loop(ts));
    this.draw();
  }

  destroy() { cancelAnimationFrame(this._raf); }
  limit() { return this.maxT ? Math.min(this.t1, this.maxT()) : this.t1; }
  seek(t) { this.t = Math.max(this.t0, Math.min(t, this.limit())); this.draw(); }
  play() { this.playing = true; }
  pause() { this.playing = false; }

  _loop(ts) {
    if (this.playing) {
      this.t += (ts - this._last) / 1000 * this.speed;
      const lim = this.limit();
      if (this.t >= lim) { this.t = lim; if (!this.maxT || lim >= this.t1) this.playing = false; }
      this.draw();
    }
    this._last = ts;
    this._raf = requestAnimationFrame(t => this._loop(t));
  }

  _index(t) {
    const d = this.d.frames.data, ds = t * 10;
    let lo = 0, hi = d.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (d[mid][0] <= ds) lo = mid; else hi = mid - 1; }
    return lo;
  }

  _pitch() {
    const c = this.ctx;
    c.fillStyle = '#0d2817'; c.fillRect(0, 0, this.cv.width, this.cv.height);
    for (let i = 0; i < 12; i++) if (i % 2) { c.fillStyle = 'rgba(255,255,255,0.025)'; c.fillRect(PAD + i * 87.5, PAD, 87.5, 680); }
    c.save(); c.translate(PAD, PAD);
    c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 2;
    c.strokeRect(0, 0, 1050, 680);
    c.beginPath(); c.moveTo(525, 0); c.lineTo(525, 680); c.stroke();
    c.beginPath(); c.arc(525, 340, 91.5, 0, Math.PI * 2); c.stroke();
    [[0, 0], [1050, 0], [1050, 680], [0, 680]].forEach(([x, y], q) => { c.beginPath(); c.arc(x, y, 10, q * Math.PI / 2, (q + 1) * Math.PI / 2); c.stroke(); });   // S-49: the corner arcs
    c.fillStyle = 'rgba(255,255,255,.55)';
    c.beginPath(); c.arc(525, 340, 5, 0, Math.PI * 2); c.fill();
    for (const right of [false, true]) {
      const x0 = right ? 1050 : 0, s = right ? -1 : 1;
      c.strokeRect(right ? 885 : 0, 138.4, 165, 403.2);
      c.strokeRect(right ? 995 : 0, 248.4, 55, 183.2);
      c.beginPath(); c.arc(x0 + s * 110, 340, 5, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.arc(x0 + s * 110, 340, 91.5, right ? Math.PI - 0.93 : -0.93, right ? Math.PI + 0.93 : 0.93); c.stroke();
      c.fillStyle = 'rgba(255,255,255,.18)'; c.fillRect(right ? 1050 : -16, 303.4, 16, 73.2);
      c.strokeRect(right ? 1050 : -16, 303.4, 16, 73.2); c.fillStyle = 'rgba(255,255,255,.55)';
    }
    c.restore();
  }

  draw() {
    const d = this.d.frames.data, sc = this.d.frames.scale, c = this.ctx;
    const i = this._index(this.t), a = d[i], b = d[Math.min(i + 1, d.length - 1)];
    const crossesHalf = a[0] / 10 < this.half2 && b[0] / 10 >= this.half2;
    const f = b[0] > a[0] && !crossesHalf ? Math.min(1, (this.t * 10 - a[0]) / (b[0] - a[0])) : 0;
    const lerp = k => (a[k] + (b[k] - a[k]) * f) / sc;
    this._pitch();
    c.save(); c.translate(PAD, PAD);
    const holder = a[4];
    this.d.players.forEach((p, k) => {
      if (this.t < (this.onAt.get(k) ?? -1)) return;
      const kit = this.kitArt?.[k < this.nHome ? 'home' : 'away']?.[p.slot === 'GK' ? 'gk' : 'field'];
      const x = lerp(6 + 2 * k) * SC, y = lerp(7 + 2 * k) * SC, col = kit?.main || this.cols[k < this.nHome ? 0 : 1];
      c.beginPath(); c.arc(x, y, PLAYER_R, 0, Math.PI * 2);
      c.fillStyle = col; c.fill();
      c.lineWidth = holder === k ? 2 : 1; c.strokeStyle = holder === k ? '#ffffff' : shade(col); c.stroke();
      // Too small to hold a label, so the position is written just below the marker, with a dark halo to read on the grass.
      c.font = '700 8px Figtree, system-ui'; c.textAlign = 'center'; c.textBaseline = 'top';
      c.lineWidth = 2.5; c.strokeStyle = 'rgba(0,0,0,.65)'; c.strokeText(p.slot.slice(0, 3), x, y + PLAYER_R + 1.5);
      c.fillStyle = 'rgba(255,255,255,.9)'; c.fillText(p.slot.slice(0, 3), x, y + PLAYER_R + 1.5);
      if (holder === k) {
        c.font = '700 12px Figtree, system-ui'; c.textBaseline = 'alphabetic'; c.fillStyle = '#fff';
        c.shadowColor = 'rgba(0,0,0,.8)'; c.shadowBlur = 4;
        c.fillText(p.name.split(' ').slice(-1)[0], x, y - PLAYER_R - 5);
        c.shadowBlur = 0;
      }
    });
    const inPlay = a[5] && b[5];
    const spot = this.spots.find(s => this.t >= s.t && this.t <= s.end);   // B-64: on its spot until it is kicked
    const bx = (spot ? spot.x : inPlay ? lerp(1) : a[1] / sc) * SC, by = (spot ? spot.y : inPlay ? lerp(2) : a[2] / sc) * SC, bz = inPlay && !spot ? lerp(3) : 0;
    c.globalAlpha = a[5] ? 1 : 0.3;
    c.fillStyle = 'rgba(0,0,0,.4)'; c.beginPath(); c.ellipse(bx + bz * 3, by + bz * 3, BALL_R, BALL_R * 0.65, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#fff'; c.beginPath(); c.arc(bx, by - bz * 2, BALL_R + bz * 0.5, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#111'; c.lineWidth = 1; c.stroke(); c.globalAlpha = 1;
    c.restore();
    if (this.onFrame) this.onFrame(this.t);
  }
}

function shade(hex) {
  const n = parseInt(hex.slice(1).length === 3 ? hex.slice(1).split('').map(x => x + x).join('') : hex.slice(1), 16);
  const r = (n >> 16 & 255) * 0.35, g = (n >> 8 & 255) * 0.35, b = (n & 255) * 0.35;
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}
