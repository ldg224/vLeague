// Draws a live match as it arrives: a 2D pitch from above that runs about a second behind the host, so uneven messages still play smoothly.
//   const view = new LivePitch(canvas, { colours: [home, away], number: id => shirt number, name: id => surname, onTime(t) })
//   view.tv = the broadcast view (js/viewer/live-broadcast.js) to draw that on its own canvas instead of the pitch, or null. Both run on this clock.
//   view.add(rows) · view.set(state) · view.start() · view.stop() · view.t = the match second on show
// clockText(periods, t) -> "23:41", "45+2"    (pure, tested)
import { onColour } from './club-colour.js';

const LAG = 1.2;   // real seconds behind the newest frame

export function clockText(periods, t) {
  const p = [...(periods || [])].reverse().find(x => t >= x.start_t);
  if (!p) return '0:00';
  const base = p.period === 1 ? 0 : 45, el = Math.max(0, Math.min(t, p.end_t ?? Infinity) - p.start_t);
  if (el >= 2700) return `${base + 45}+${Math.floor((el - 2700) / 60) + 1}`;
  return `${base + Math.floor(el / 60)}:${String(Math.floor(el % 60)).padStart(2, '0')}`;
}

export class LivePitch {
  constructor(canvas, { colours, number, name, onTime }) {
    Object.assign(this, { cv: canvas, g: canvas.getContext('2d'), colours, number, name, onTime, rows: [], t: 0, speed: 2, moving: false, who: new Map() });
    this.ro = new ResizeObserver(() => this.size()); this.ro.observe(canvas); this.size();
  }
  size() {
    const w = this.cv.clientWidth || 360, dpr = Math.min(devicePixelRatio || 1, 2);
    this.w = w; this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(w * 74 / 111 * dpr); this.k = w / 111; this.dpr = dpr; this.draw();
  }
  set(state) {
    this.speed = state.speed || 2; this.moving = state.status === 'play' && !state.paused;
    this.who = new Map(state.sides.flatMap((s, side) => s.players.map(p => [p.i, { ...p, side }])));
    this.draw();
  }
  add(rows) {
    this.rows.push(...rows);
    if (this.rows.length > 1200) this.rows.splice(0, this.rows.length - 800);
    if (this.t === 0 && this.rows.length) this.t = this.rows[0][0] / 10;
  }
  get newest() { return this.rows.length ? this.rows[this.rows.length - 1][0] / 10 : 0; }
  start() { const loop = ts => { this.raf = requestAnimationFrame(loop); if (this.tv && ts - this.last < 13) return; this.tv?.timed(ts - (this.last || ts), this.tv.cv.clientWidth * Math.min(devicePixelRatio || 1, 2)); this.step(Math.min(1, (ts - (this.last || ts)) / 1000)); this.last = ts; }; this.raf = requestAnimationFrame(loop); }
  stop() { cancelAnimationFrame(this.raf); this.ro.disconnect(); }
  step(dt) {
    if (!this.rows.length) return;
    const aim = this.moving ? this.newest - LAG * this.speed : this.newest, off = aim - this.t;
    // A long way out (just joined, or the tab was asleep): jump. Otherwise run at match speed and lean gently towards the aim.
    if (Math.abs(off) > 6 * this.speed) this.t = Math.max(aim, this.rows[0][0] / 10);
    else this.t = Math.min(this.newest, Math.max(this.t, this.t + dt * (this.speed + off * 0.6)));
    this.draw(); this.onTime?.(this.t);
  }
  draw() {
    if (this.tv) { this.tv.frame(this.t); return; }
    const { g, k, dpr } = this;
    g.setTransform(k * dpr, 0, 0, k * dpr, 3 * k * dpr, 3 * k * dpr);
    g.fillStyle = '#14522d'; g.fillRect(-3, -3, 111, 74);
    g.fillStyle = 'rgba(255,255,255,.035)'; for (let i = 0; i < 12; i += 2) g.fillRect(i * 8.75, 0, 8.75, 68);
    g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = Math.max(.2, 1 / k);
    g.strokeRect(0, 0, 105, 68); g.beginPath(); g.moveTo(52.5, 0); g.lineTo(52.5, 68); g.moveTo(61.65, 34); g.arc(52.5, 34, 9.15, 0, 7); g.stroke();
    for (const s of [0, 1]) { const x = (d, w) => (s ? 105 - d - w : d); g.strokeRect(x(0, 16.5), 13.84, 16.5, 40.32); g.strokeRect(x(0, 5.5), 24.84, 5.5, 18.32); g.strokeRect(x(-2, 2), 30.34, 2, 7.32); }
    const d = this.rows; if (!d.length) return;
    let lo = 0, hi = d.length - 1; const ds = this.t * 10;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (d[mid][0] <= ds) lo = mid; else hi = mid - 1; }
    const a = d[lo], b = d[Math.min(lo + 1, d.length - 1)], f = b[0] > a[0] ? Math.max(0, Math.min(1, (ds - a[0]) / (b[0] - a[0]))) : 0;
    // Between two frames; a jump (the teams taking up their places for a kick-off) isn't smoothed.
    const at = (i, far) => { const x = a[i], y = a[i + 1], X = b[i] ?? x, Y = b[i + 1] ?? y; return Math.hypot(X - x, Y - y) > far ? [x / 10, y / 10] : [(x + (X - x) * f) / 10, (y + (Y - y) * f) / 10]; };
    // Words are drawn in screen pixels: a font of 1 or 2 units, scaled up, comes out with its figures spread apart.
    const text = (words, x, y, px, fill, halo) => {
      g.save(); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.font = `700 ${px}px Archivo, system-ui`;
      if (halo) { g.lineWidth = px * .28; g.lineJoin = 'round'; g.strokeStyle = halo; g.strokeText(words, (x + 3) * k, (y + 3) * k); }
      g.fillStyle = fill; g.fillText(words, (x + 3) * k, (y + 3) * k); g.restore();
    };
    const r = Math.max(1.25, 6 / k);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    let held = null;
    for (const [i, p] of this.who) {
      if (!p.on || a[6 + 2 * i] === undefined) continue;
      const [x, y] = at(6 + 2 * i, 60), col = this.colours[p.side];
      if (a[4] === i) held = [x, y, p];
      g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = col; g.fill();
      g.lineWidth = a[4] === i ? r * .34 : r * .16; g.strokeStyle = a[4] === i ? '#fff' : p.gk ? '#ffd54f' : 'rgba(0,0,0,.55)'; g.stroke();
      text(this.number(p.id) ?? '', x, y + r * .07, r * k * 1.15, onColour(col));
    }
    const [bx, by] = at(1, 250), z = (a[3] + ((b[3] ?? a[3]) - a[3]) * f) / 10, br = Math.max(.6, 3 / k);
    g.fillStyle = 'rgba(0,0,0,.4)'; g.beginPath(); g.arc(bx + z * .3, by + z * .3, br, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.strokeStyle = '#111'; g.lineWidth = br * .3; g.beginPath(); g.arc(bx, by - z * .3, br * (1 + Math.min(z, 6) * .08), 0, 7); g.fill(); g.stroke();
    if (held) {
      const [x, y, p] = held, size = Math.max(2.2, 11 / k), ty = y < 8 ? y + r + size : y - r - size * .8;
      text(this.name(p.id), Math.max(8, Math.min(97, x)), ty, size * k, '#fff', 'rgba(0,0,0,.75)');
    }
  }
}
