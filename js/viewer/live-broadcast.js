// The broadcast view of a live match (live.html): the match page's own picture (BroadcastRenderer: stands, kits, score bug, goal banners, replays), fed
// a moment at a time while the match is being played. The match page plans its cameras from the finished match file; here nothing after the last
// message is known, so the camera, the referee and the director's shots are worked out as play arrives.
//
//   const tv = await liveBroadcast({ season, players, teams: [home, away], state })     players: Map id -> { name, number, position }
//   tv.add(news) · tv.told(events) · tv.set(state) · tv.frame(t) -> its canvas (tv.cv, which can go straight on the page) · tv.timed(gap, width) · tv.refresh()
//
// Like the match page's director it only cuts away after something has happened, or once a set piece is being taken, never because a chance is coming.
// Close-ups and captions are timed for a 45-minute match (2 match seconds a second). A shorter one runs faster, so they last more match time (pace).
import { BroadcastRenderer } from './broadcast.js';
import { Frames, RIG, clamp, lerp, easeInOut, seg01, loadAssets, rebake, RED_AT, SECOND_EXTRA, W, H, FONT } from './highlights.js';
import { buildEffects } from './effects.js';
import { restartSpots, placedAt } from './restarts.js';
import { buildKitArt, adventLooks } from './player.js';
import { loadKits, matchKits } from '../kits-data.js';
import { clearKitCaches } from '../kit.js';
import { logoUrl } from '../dashboard-data.js';
import { safeColour } from './ui.js';

const CAM_DT = 0.1, REF_DT = 0.1, BANNER = 5.4, WIPE = 0.3;
const WALK_OFF = 25;        // match seconds a player who has been sent off is still drawn
const SHORTEST = 2;         // a replay shorter than this many real seconds isn't worth the cut
const SET_PIECE_PACE = 5;   // the set-piece cameras are left out of matches faster than this (they would be up for under a second)
const FOURTH = [54.4, -2.4];   // where the fourth official stands: beside the halfway line on the far side, clear of the assistant. Substitutes wait at WAIT_X in live.py
const CHANGE_CAM = [57, -1.5, 13, 1.35];   // the touchline camera for a substitution: the board, the player coming on and the one going off
const OVER = { half_time: 'HALF-TIME', full_time: 'FULL-TIME' };
const SIZES = [1, 0.8, 0.64, 0.5, 0.36];   // picture sizes, of 1920 x 1080
const ANGLES = ['goalHigh', 'low18', 'reverse'];

// The frames so far. A stoppage's restart spot and earliest time come with it (stops), so the ball is put back without knowing when play resumes.
export class LiveFrames extends Frames {
  constructor(d) { super(d); this.dead = []; this.stops = []; }   // dead: the base class's plan of the stoppages, not used here
  push(row) {
    const f = this.f, was = f[f.length - 1];
    if (was && was[0] === row[0]) f[f.length - 1] = row; else f.push(row);
    const t = row[0] / 10, last = this.stops[this.stops.length - 1];
    if (!row[5]) {
      if (!last || last.e !== Infinity) {
        this.stops.push({ s: t, e: Infinity, p0: [row[1] / this.sc, row[2] / this.sc], z0: row[3] / this.sc, z1: 0, to: null });
        if (this.early) this.place(this.early);
      }
    } else if (last?.e === Infinity) { last.e = t; last.z1 = row[3] / this.sc; }
  }
  // stop: { t, at, kind, x, y }. Matched to the stretch of dead frames it began, whose first frame may only come with the next message.
  place(stop) {
    const dd = this.stops.findLast(x => Math.abs(x.s - stop.t) < 0.35);
    this.early = dd ? null : stop;
    if (dd) dd.to = { ...placedAt({ type: stop.kind, x: stop.x, y: stop.y }), at: stop.at };
  }
  ballState(t) {
    const dd = this.stops.findLast(x => x.s <= t);
    if (!dd || t >= dd.e) return super.ballState(t);
    const { s, p0, z0, to } = dd, z = z0 * (1 - seg01(t, s, s + 0.5));
    if (!to) return { x: p0[0], y: p0[1], z, alpha: 1, dead: true };
    const len = to.at - s, g0 = s + Math.min(1.4, 0.35 * len), g1 = to.at - Math.min(1.1, 0.3 * len);   // the same moves as Frames.ballState
    if (t < g0) return { x: p0[0], y: p0[1], z, alpha: 1 - 0.65 * seg01(t, (s + g0) / 2, g0), dead: true };
    if (t < g1) { const u = easeInOut((t - g0) / Math.max(0.01, g1 - g0)); return { x: lerp(p0[0], to.x, u), y: lerp(p0[1], to.y, u), z: 0, alpha: 0, dead: true }; }
    return { x: to.x, y: to.y, z: dd.z1, alpha: seg01(t, g1, to.at), dead: true };
  }
}

const seat = side => [525 + (side ? 40 : -40), -15];

// Which column of the picture each player has: everyone in the home squad, then everyone in the away squad, whether he plays or not, because the
// renderer tells the sides apart by position in the list. The engine numbers the 22 and then adds substitutes as they come on.
export class Columns {
  constructor(state) {
    this.ids = state.sides.map(s => [...s.players.map(p => p.id), ...s.bench]);
    this.nHome = this.ids[0].length;
    this.at = new Map(this.ids.flat().map((id, i) => [id, i]));
    this.engine = new Map(state.sides.flatMap(s => s.players.map(p => [p.i, this.at.get(p.id)])));
  }
  came(id) { id = String(id); const k = this.at.get(id); if (k != null && ![...this.engine.values()].includes(k)) this.engine.set(Math.max(...this.engine.keys()) + 1, k); }
  row(raw) {
    const out = raw.slice(0, 6);
    for (let k = 0; k < this.at.size; k++) out.push(...seat(k >= this.nHome));
    out[4] = raw[4] < 0 ? -1 : this.engine.get(raw[4]) ?? -1;
    for (const [i, k] of this.engine) if (raw[7 + 2 * i] !== undefined) { out[6 + 2 * k] = raw[6 + 2 * i]; out[7 + 2 * k] = raw[7 + 2 * i]; }
    return out;
  }
}

class LiveBroadcast extends BroadcastRenderer {
  constructor(opts, state) {
    const blank = [0, 525, 340, 0, -1, 0], home = { ...opts.teams[0], lineup: [] }, away = { ...opts.teams[1], lineup: [] };
    super({ teams: { home, away }, players: [], events: [], periods: [{ period: 1, start_t: 0, home_attacks: 'right' }], frames: { scale: 10, data: [blank] }, result: {}, stats: {} }, opts);
    this.people = opts.players;
    this.fxClock = () => performance.now() / 1000;
    Object.assign(this.look(), { big: 'Live match', small: '' });
    this.started = false; this.speed = 2; this.vars = []; this.goals = []; this.cards = []; this.falls = []; this.shots = []; this.kickoffs = []; this.dives = []; this.waiting = []; this.chances = []; this.boards = [];
    this.on = new Map(); this.off = new Map(); this.counted = new Set(); this.replays = 0;
    this.efx = { diveAt: (i, t) => { for (const x of this.dives) { const v = x.diveAt(i, t); if (v) return v; } return null; } };
    this.set(state);
  }
  // The plans the match page makes from the whole file have nothing to work from here.
  buildReferee() { this.falls = []; this.cards = []; this.vars = []; }
  buildCamera() {}
  buildDirector() { this.shots = []; this.kickoffs = []; }
  buildPossession() {}
  get pace() { return Math.max(1, this.speed / 2); }

  // ------------------------------------------------ what the match tells us
  set(state) {
    this.state = state; this.speed = state.speed || 2;
    if (!this.started) this.squads(state);
    this.keepers();
  }
  squads(state) {   // until the first frame of play the line-ups can still change
    const cols = this.cols = new Columns(state), start = new Set(state.sides.flatMap(s => s.players.map(p => p.id)));
    this.nHome = cols.nHome;
    this.d.players = cols.ids.flat().map((id, idx) => { const p = this.people.get(id); return { idx, id, name: p?.name || '', team: (idx < cols.nHome ? this.home : this.away).code, position: p?.position, slot: p?.position === 'GK' ? 'GK' : '' }; });
    this.names = Object.fromEntries(this.d.players.map(p => [p.id, p.name]));
    this.idxOf = cols.at; this._bodies?.clear();
    this.on = new Map(this.d.players.filter(p => start.has(p.id)).map(p => [p.idx, 0]));
    this.off = new Map(state.sides.flatMap(s => s.players.filter(p => !p.on).map(p => [cols.at.get(p.id), -Infinity])));   // came off before this person joined
  }
  // Everyone in goalkeeper's kit, the two on the pitch first (the assistants find the ends by them).
  keepers() {
    const now = new Set(this.state.sides.flatMap(s => s.players.filter(p => p.gk && p.on).map(p => p.id)));
    this.gkIdx = new Set(this.d.players.filter(p => now.has(p.id) || p.position === 'GK').sort((a, b) => now.has(b.id) - now.has(a.id)).map(p => p.idx));
  }
  add({ frames = [], play = [], stops = [], periods = [] }) {
    if (!frames.length && !this.started) return;
    if (periods.length) {
      this.d.periods = periods.map(p => ({ ...p, added_minutes: p.added_minutes ?? this.d.periods.find(q => q.period === p.period)?.added_minutes }));
      this.t0 = periods[0].start_t; this.half2 = periods[1]?.start_t ?? Infinity;
    }
    if (!this.started) {
      this.started = true;
      this.d.frames.data.length = 0; this.fr = new LiveFrames({ ...this.d, events: [] });
      const [x, y] = [frames[0][1] / 10, frames[0][2] / 10];
      this.referee = { t: frames[0][0] / 10, x: clamp(x + (x > 52.5 ? -11 : 11), 0, 105), y: clamp(y + (y < 34 ? 10 : -10), 0, 68), vx: 0, vy: 0 };
      this.refFrom = this.referee.t; this.refPath = [[this.referee.x, this.referee.y]];
      this.arEvents = { offside: [], fouls: [], restarts: [], near: (e, y) => Math.abs(e.y - y) < 14 };
    }
    this.fr.half2 = this.half2;
    for (const e of play) if (e.type === 'substitution') this.cols.came(e.player);
    for (const r of frames) this.fr.push(this.cols.row(r));
    for (const s of stops) this.stopped(s);
    for (const e of play) this.happened(e);
    this.fr.spots = restartSpots(this.d);
    this.moveReferee(this.newest);
    this.planReplays();
  }
  get newest() { const f = this.fr.f; return f[f.length - 1][0] / 10; }

  // The page's own list of events: goals and red cards from before this person joined, and how each shot ended.
  told(events) {
    for (const e of events) {
      const had = this.d.events.find(x => x.id === e.id);
      if (had) { if (e.type === 'shot') { had.outcome = e.outcome; this.chance(had); } continue; }
      if (this.counted.has(e.id)) continue;
      this.counted.add(e.id);
      if (e.type === 'goal') { this.goals.push(e); this.goals.sort((a, b) => a.t - b.t); }
      else if (e.type === 'card' && !this.cards.some(k => k.e.id === e.id)) this.cards.push({ t: e.t, until: e.t, colour: e.card === 'yellow' ? 'yellow' : 'red', player: e.player, e, old: true });
    }
    if (this.started) this.planReplays();
  }
  stopped(s) {
    this.fr.place(s);
    this.stop = s;
    if (['throw_in', 'goal_kick', 'corner'].includes(s.kind)) this.arEvents.restarts.push({ r: { type: s.kind, x: s.x, y: s.y, team: s.team, t: s.at }, from: s.t + 0.4, to: 1e9, idx: s.kind === 'goal_kick' || s.y >= 34 ? 1 : 0 });
  }
  happened(e) {
    this.d.events.push(e);
    const ar = this.arEvents, idx = id => this.idxOf.get(String(id));
    switch (e.type) {
      case 'goal': if (!this.counted.has(e.id)) { this.counted.add(e.id); this.goals.push(e); } this.goal(e); this.dive(e); break;
      case 'save': case 'woodwork': this.dive(e); break;
      case 'substitution': this.on.set(idx(e.player), e.t); this.substitution(e, idx(e.off)); break;
      case 'offside': ar.offside.push(e); break;
      case 'period_start': this.kickoffs.push(e); break;
      case 'added_time': { const p = this.d.periods.find(x => x.period === e.period); if (p) p.added_minutes = e.minutes; this.boards.push({ t: e.t, to: e.t + 6 * this.pace, minutes: e.minutes }); break; }
      case 'foul': {
        if (e.penalty) ar.fouls.push(e);
        const i = idx(e.on); if (i == null) break;
        const [x, y] = this.fr.at(e.t).players[i], [px, py] = this.fr.at(e.t - 0.3).players[i];
        this.falls.push({ idx: i, t: e.t, until: e.t + 3.2, x, y, ang: Math.atan2(y - py, x - px) || 0 });
        break;
      }
      case 'card': {
        const foul = this.d.events.findLast(f => f.type === 'foul' && f.player === e.player && e.t - f.t < 3);
        if (foul && !ar.fouls.includes(foul)) ar.fouls.push(foul);
        this.waiting.push({ e, foul, stop: this.stop });
        if (e.card !== 'yellow') this.off.set(idx(e.player), e.t + 5 + WALK_OFF);
        break;
      }
      case 'throw_in': case 'goal_kick': { const r = ar.restarts.at(-1); if (r) r.to = e.t + 0.6; break; }
      case 'corner': { const r = ar.restarts.at(-1); if (r) r.to = e.t + 0.6; this.setPiece(e, 'goalHigh', e.x > 52.5 ? 105 : 0); break; }
      case 'penalty': case 'free_kick': {
        const p = this.d.periods.findLast(q => q.start_t <= e.t) || this.d.periods[0], gx = (e.team === this.home.code) === (p.home_attacks !== 'left') ? 105 : 0;
        if (e.type === 'penalty' || (Math.hypot(e.x - gx, e.y - 34) <= 32 && Math.abs(e.y - 34) <= 24)) this.setPiece(e, 'kicker', gx);
      }
    }
  }

  // ------------------------------------------------ the director's shots: { kind, prio, from, to }
  setPiece(e, angle, goalX) { if (this.speed <= SET_PIECE_PACE) this.shots.push({ kind: 'setpiece', prio: 1, angle, e, goalX, from: e.t - 0.25, to: e.t + 4.5 }); }
  // The fourth official's board goes up, the player comes off and his replacement goes on (e.until: play can't restart before this).
  substitution(e, out) {
    const half = e.reason === 'half_time', until = e.until ?? e.t + 28, last = this.boards.at(-1), t = half && last?.e?.t === e.t ? last.to : e.t;   // several at half-time: one after another
    this.off.set(out, half ? e.t - 0.01 : until);
    const end = half ? until - 0.5 : lerp(e.t, until, 0.8);   // the cut back: he is on, and runs to his place
    this.boards.push({ t, end, to: half ? until - 1 : lerp(e.t, until, 0.68), until, off: this.shirtNo(e.off), on: this.shirtNo(e.player), e });
    this.shots.push({ kind: 'change', prio: 1.5, from: t + 0.4, to: end });   // under a card's close-up
  }
  // The scorer close up, then the goal again. Both fit before the earliest moment the match can kick off again.
  goal(g) {
    const at = this.stop?.t >= g.t - 0.2 ? this.stop.at : g.t + 35, end = g.t + Math.min(6.6 * this.pace, (at - g.t) * 0.4), i = this.idxOf.get(String(g.scorer));
    g.hold = (end - g.t) / (BANNER + 0.6);   // the banner is gone by the replay
    if (i != null) this.shots.push({ kind: 'celebrate', prio: 3, i, from: g.t + 1.2, to: end });
    this.replay(g, 8, 1.5, end + WIPE * this.pace, at - 1);
    this.chances = [];
  }
  // A chance worth another look waits for the next stoppage, as on TV: penalties, saves, the woodwork and good openings.
  chance(s) { if (s.outcome !== 'goal' && !s.seen && (s.subtype === 'penalty' || ['saved', 'woodwork'].includes(s.outcome) || s.xg >= 0.25)) { s.seen = true; this.chances.push(s); } }
  planReplays() {
    const stop = this.stop;
    if (!stop || !this.chances.length) return;
    const s = this.chances.findLast(x => stop.t >= x.t - 0.2);
    if (!s) return;
    this.chances = [];
    if (stop.t - s.t <= 30) this.replay(s, s.subtype === 'penalty' ? 6 : 3.5, s.subtype === 'penalty' ? 2 : 1.3, stop.t + 0.8, stop.at - 0.8);
  }
  replay(e, before, after, from, latest) {
    const r0 = e.t - before, r1 = e.t + after, long = Math.min(latest - from, (r1 - r0) * this.pace);   // at the speed of a 45-minute match when there is time for it
    if (long / this.speed < SHORTEST || r0 < this.fr.f[0][0] / 10) return;
    this.shots.push({ kind: 'replay', prio: 4, e, r0, r1, from, to: from + long, rate: (r1 - r0) / long, goalX: (e.x ?? 0) > 52.5 ? 105 : 0, angle: ANGLES[this.replays++ % 3] });
  }
  shotAt(t) { return this.shots.filter(s => s.from <= t && t < s.to).sort((a, b) => b.prio - a.prio || b.from - a.from)[0] || null; }

  dive(end) {
    const s = this.d.events.findLast(x => x.type === 'shot' && end.t >= x.t && end.t - x.t <= 3);
    if (!s?.on_target) return;
    const players = this.d.players.map(p => ({ ...p, slot: '' })), keepers = [...this.gkIdx].filter(i => !this.benched(i, s.t) && !this.off.has(i));
    for (const i of keepers) players[i].slot = 'GK';
    this.dives.push(buildEffects({ events: [{ ...s, outcome: end.type === 'save' ? 'saved' : end.type }, end], players, teams: this.d.teams }, this.fr));
  }
  benched(i, t) { const on = this.on.get(i); return on == null || t < on || t > (this.off.get(i) ?? Infinity); }

  // ------------------------------------------------ the referee: 10 to 15 m from play, to the spot of a foul, wide of the box at a penalty
  moveReferee(until) {
    const r = this.referee;
    while (r.t + REF_DT <= until + 1e-6) {
      r.t += REF_DT;
      const b = this.fr.ball(r.t), f = this.d.events.findLast(e => e.type === 'foul' && e.t <= r.t), card = this.waiting[0]?.e.t <= r.t ? this.waiting[0] : null, shown = this.cards.at(-1);
      const busy = card || (shown && !shown.old && r.t < shown.t + 3.8 ? shown : null), who = busy && this.playerAt(busy.e.player, r.t);
      let tx = b[0] + (b[0] > 52.5 ? -11 : 11), ty = b[1] + (b[1] < 34 ? 10 : -10), vmax = 5.5;
      if (who) { tx = who[0] + 1.6; ty = who[1] + (who[1] < 34 ? 1.4 : -1.4); vmax = 7.6; }
      else if (this.stop?.kind === 'penalty' && r.t >= this.stop.t + 3 && r.t < this.stop.at + 6) { tx = this.stop.x > 52.5 ? 92 : 13; ty = r.y < 34 ? 7 : 61; }
      else if (f && r.t < f.t + 6) { tx = f.x + 1.6; ty = f.y + (f.y < 34 ? 1.4 : -1.4); vmax = 7.6; }
      const dx = tx - r.x, dy = ty - r.y, d = Math.hypot(dx, dy), want = Math.min(vmax, Math.sqrt(8 * Math.max(0, d - 0.4)));
      let ax = (d > 1e-6 ? dx / d * want : 0) - r.vx, ay = (d > 1e-6 ? dy / d * want : 0) - r.vy;
      const a = Math.hypot(ax, ay), most = 5 * REF_DT; if (a > most) { ax *= most / a; ay *= most / a; }
      r.vx += ax; r.vy += ay; r.x = clamp(r.x + r.vx * REF_DT, -1, 106); r.y = clamp(r.y + r.vy * REF_DT, -1, 69);
      this.refPath.push([r.x, r.y]);
      if (card && (r.t > card.e.t + 8 || (who && Math.hypot(r.x - who[0], r.y - who[1]) < 3.5))) { this.waiting.shift(); this.showCard(card, r.t + 0.6); }
    }
  }
  showCard({ e, stop }, up) {
    const second = e.card === 'second_yellow', extra = second ? SECOND_EXTRA : 0, clear = stop && stop.at > up ? stop.at - 0.3 : up + 3.2;
    const from = Math.max(e.t, up - 0.8), to = Math.min(up + 3.2 * this.pace + extra, Math.max(clear, up + 3.2 + extra));
    this.cards = this.cards.filter(k => k.e.id !== e.id);
    this.cards.push({ t: up, until: Math.max(to, up + 3.8 + extra), colour: e.card === 'yellow' ? 'yellow' : 'red', second, player: e.player, e });
    if ((to - from) / this.speed >= 1) this.shots.push({ kind: 'refcam', prio: 2, from, to });
  }
  refPos(t) {
    const P = this.refPath, u = clamp((t - this.refFrom) / REF_DT, 0, P.length - 1), a = P[Math.floor(u)], b = P[Math.min(Math.floor(u) + 1, P.length - 1)], k = u % 1;
    return [lerp(a[0], b[0], k), lerp(a[1], b[1], k)];
  }

  // ------------------------------------------------ the fourth official
  fourthOfficial(t) {
    const i = this.boards.findLastIndex(b => b.t <= t), b = this.boards[i], n = this.speed / 2;
    const up = b ? (this.boards[i - 1]?.to >= b.t ? 1 : seg01(t, b.t + 0.2 * n, b.t + 0.7 * n)) * (1 - seg01(t, b.to, b.to + 0.5 * n)) : 0;   // it stays up from one change to the next
    return [{ x: FOURTH[0], y: FOURTH[1], pose: { kind: 'board', k: easeInOut(up), b } }];
  }
  drawRefPose(cam, it, bx, top, bh, bw, K) {
    if (it.pose.kind !== 'board') return super.drawRefPose(cam, it, bx, top, bh, bw, K);
    const c = this.c, { k, b } = it.pose, arm = Math.max(3, bw * 0.24), w = bw * 2.2, h = bw * 1.08, y = lerp(top + bh * 0.5, top - bh * 0.1 - h, k);   // y: the board's top
    if (k > 0.02) {
      c.fillStyle = '#07090d'; c.strokeStyle = '#8b929e'; c.lineWidth = Math.max(1, bw * 0.045);
      c.beginPath(); c.roundRect(bx - w / 2, y, w, h, bw * 0.12); c.fill(); c.stroke();
      const put = (str, x, colour) => this.number(str, x, y + h * 0.53, bw * 0.82, colour);
      if (b.minutes) put(`+${b.minutes}`, bx, '#ff5a4f');
      else {
        put(b.off, bx - w * 0.25, '#ff5a4f'); put(b.on, bx + w * 0.25, '#4ade80');
        c.fillStyle = '#3a404b'; c.fillRect(bx - Math.max(1, bw * 0.02), y + h * 0.16, Math.max(1, bw * 0.04), h * 0.68);
      }
    }
    for (const s of [-1, 1]) {   // both hands on the bottom of the board, or by his sides
      const hand = k > 0.02 ? [bx + s * bw * 0.72, y + h] : [bx + s * bw * 0.5, top + bh * 0.66], elbow = [bx + s * bw * 0.85, lerp(top + bh * 0.52, top + bh * 0.22, k)];
      c.strokeStyle = K.shirt; c.lineWidth = arm; c.lineCap = c.lineJoin = 'round';
      c.beginPath(); c.moveTo(bx + s * bw * 0.36, top + bh * 0.36); if (k > 0.02) c.lineTo(...elbow); c.lineTo(...hand); c.stroke();
      c.fillStyle = '#e8b894'; c.beginPath(); c.arc(...hand, arm * 0.55, 0, Math.PI * 2); c.fill();
    }
  }
  // Who goes off and who comes on, under the picture of it.
  changeCaption({ e, off, on }, a) {
    const c = this.c, rows = [[on, e.player, '#4ade80', 1], [off, e.off, '#ff5a4f', -1]], x0 = 760, w = 470, y = H - 190, h = 128;
    c.font = `900 34px ${FONT}`;
    const wide = Math.max(w, ...rows.map(r => c.measureText(this.names[r[1]] || '').width + 176)), x = Math.min(x0, W / 2 - wide / 2);
    c.save(); c.globalAlpha = a;
    this.pill(x, y, wide, h, 'rgba(6,26,56,0.92)', 14);
    const art = this.kitArt?.[e.team === this.home.code ? 'home' : 'away'];
    c.fillStyle = art?.field?.main || (e.team === this.home.code ? this.hc : this.ac); c.fillRect(x, y + 14, 8, h - 28);
    rows.forEach(([no, id, colour, dir], i) => {
      const cy = y + 36 + i * 56;
      c.fillStyle = colour; c.beginPath(); c.moveTo(x + 30, cy + 9 * dir); c.lineTo(x + 54, cy + 9 * dir); c.lineTo(x + 42, cy - 11 * dir); c.closePath(); c.fill();
      this.text(no, x + 98, cy + 12, { size: 34, weight: 900, align: 'center', colour });
      this.text(this.names[id] || '', x + 138, cy + 12, { size: 34, weight: 900 });
    });
    c.restore();
  }

  // ------------------------------------------------ the main camera
  // The same steps as BroadcastRenderer.buildCamera, one sample at a time: ease towards the ball, hold it well inside the picture, ease twice more, then a
  // last tighter hold. All of them only ever use the ball now and before.
  stepCamera(t) {
    let c = this.camNow;
    if (!c || t < c.t - 1 || t - c.t > 15 || (c.t < this.half2 && t >= this.half2)) {
      const aim = this.camTarget(t);
      c = this.camNow = { t, a: [...aim], b: [...aim], c: [...aim], was: aim, out: aim };
    }
    const ease = (from, to, taus) => from.map((v, i) => lerp(v, to[i], 1 - Math.exp(-CAM_DT / taus[i])));
    const hold = (v, ...box) => { const X = [v[0]], Y = [v[1]], D = [v[2]]; if (!this.fr.ballState(c.t).dead) this.keepBall(X, Y, D, 0, c.t, ...box); return [X[0], Y[0], D[0]]; };
    while (c.t < t) {
      c.t += CAM_DT;
      c.a = ease(c.a, this.camTarget(c.t), [0.6, 0.9, 1.4]);
      c.b = ease(c.b, hold(c.a, 460, 400, 340, 0, 0), [0.3, 0.3, 0.4]);
      c.c = ease(c.c, c.b, [0.15, 0.15, 0.2]);
      c.was = c.out; c.out = hold(c.c, 70, 70, 70, 680, 240);   // KEEP IN STEP with KEEP_PX and BUG_* in broadcast.js
    }
    const k = clamp(1 - (c.t - t) / CAM_DT, 0, 1);
    return RIG.gantry(...c.was.map((v, i) => lerp(v, c.out[i], k)));
  }

  // ------------------------------------------------ the picture at match time t
  frame(t) {
    const c = this.c;
    c.setTransform(this.scale, 0, 0, this.scale, 0, 0); c.clearRect(0, 0, W, H);
    if (!this.started) {   // before kick-off: the empty ground
      const cam = RIG.gantry(52.5, 34, 60);
      this.drawPitch(cam); this.drawGoal(cam, 0); this.drawGoal(cam, 105);
      for (const f of this.cornerFlags(cam)) this.drawCornerFlag(cam, f, t);
      this.momentPanel(OVER[this.state.status] || 'LIVE MATCH', this.scoreAt(Infinity), 1, false);
      return this.cv;
    }
    const main = this.stepCamera(t), sh = this.shotAt(t);
    let cam = main, ts = t;
    if (sh?.kind === 'replay') {
      ts = sh.r0 + (t - sh.from) * sh.rate;
      sh.path ||= this.smoothPath(sh.r0 - 1, sh.r1 + 1, x => this.fr.ball(x));
      cam = this.replayCam(sh, ...this.pathAt(sh.path, ts));
    } else if (sh?.kind === 'celebrate') {
      const p = this.fr.at(t).players[sh.i], k = 1 - Math.exp(-Math.max(0, t - (sh.t ?? t)) / 0.5);
      sh.xy = sh.xy ? [lerp(sh.xy[0], p[0], k), lerp(sh.xy[1], p[1], k)] : p; sh.t = t;
      cam = RIG.pitchside(clamp(sh.xy[0], 4, 101), clamp(sh.xy[1], 6, 62), 18);
    } else if (sh?.kind === 'refcam') {
      cam = RIG.pitchside(...this.refPos(t), lerp(11, 8.5, easeInOut(seg01(t, sh.from, sh.to))), 1.5);
    } else if (sh?.kind === 'change') {
      cam = RIG.pitchside(...CHANGE_CAM);
    } else if (sh?.kind === 'setpiece') {
      const b = this.fr.ballState(t), q = (cam = this.setPieceCam(sh, t)).p(b.x, b.y, b.z);
      if (t > sh.e.t + 0.4 && (!q || q[0] < 60 || q[0] > W - 60 || q[1] < 60 || q[1] > H - 60)) { sh.to = t; cam = main; }   // the ball has left this camera's picture
    }
    this.drawScene(cam, ts);
    if (sh?.kind === 'refcam') this.drawRefCamOverlay(t - sh.from);
    this.overlays(t, sh);
    return this.cv;
  }
  overlays(t, sh) {
    const n = this.pace, over = OVER[this.state.status], w = WIPE * n;
    if (sh?.kind === 'replay') this.replayTag((t - sh.from) / n, sh);
    this.t1 = this.state.status === 'full_time' ? this.newest : Infinity;
    if (over && t >= this.newest - 0.05) this.momentPanel(over, this.scoreAt(t), 1, this.state.status === 'full_time');
    else {
      for (const g of this.goals) { const s = (t - g.t) / (g.hold || n); if (g.hold && s >= 0 && s < BANNER + 0.6) this.goalBanner(g, s, BANNER); }
      for (const k of this.cards) { const s = (t - k.t - (k.second ? RED_AT : 0)) / n; if (!k.old && s >= 0 && s < 3.4) this.lowerThird({ kind: k.colour, e: k.e }, s); }
      const b = sh && sh.kind !== 'change' ? null : this.boards.findLast(x => x.t <= t);
      if (b?.e && t < b.end) this.changeCaption(b, seg01(t, b.t + 0.5 * n, b.t + 0.8 * n) * (1 - seg01(t, b.end - 0.3 * n, b.end)));
      else for (const p of this.kickoffs) { const s = (t - p.t) / n; if (s >= 0 && s < 4.5) this.kickoffTag(p, s); }
    }
    this.bug(t);
    for (const s of this.shots) if (s.kind === 'replay') for (const b of [s.from, s.to]) if (Math.abs(t - b) < w) this.wipe((t - b + w) / (2 * w));
  }

  // The picture's size: what the page shows (width: its pixels across), and a step smaller, plainer each time frames come slowly (gap: ms since the last).
  // A step that doesn't help means the drawing wasn't the problem (a 30 Hz screen, a battery saver), so it is taken back and left alone.
  timed(gap, width) {
    const need = Math.max(0, SIZES.findLastIndex(s => s * W >= width));
    this.step ??= 0;
    this.setScale(SIZES[Math.min(SIZES.length - 1, need + this.step)]);
    if (this.steady || document.hidden || gap > 250) return;
    const g = (this.gaps ||= []); g.push(gap);
    if (g.length < 60) return;
    const mid = g.sort((a, b) => a - b)[40]; this.gaps = [];
    if (this.tried && mid > this.tried * 0.92) { this.step--; this.steady = true; this.setLite(this.plain); return; }
    this.tried = 0;
    if (mid > 25 && need + this.step < SIZES.length - 1) { this.tried = mid; this.plain = !!this.lite; this.step++; this.setLite(true); }
  }

  // Back from another tab or app: a phone may have wiped the shirts and crests drawn once and kept (as MatchPlayer.redrawArt).
  refresh() { clearKitCaches(); this.dropCanvasCaches?.(); try { rebake(this.A); } catch { /* the next one draws them */ } }
}

export async function liveBroadcast({ season, players, teams, state }) {
  const [H1, A1] = teams.map(t => t.code), colours = Object.fromEntries(teams.map(t => [t.code, safeColour(t.colour)]));
  const [assets, kits, looks] = await Promise.all([loadAssets(teams), loadKits(), adventLooks({ home: H1, away: A1 })]);
  for (const code of [H1, A1]) if (logoUrl(code).startsWith('data:')) delete assets.logos[code];   // no crest: the club's code on its colour
  const kitArt = await buildKitArt(matchKits(kits, H1, A1, colours), { home: logoUrl(H1), away: logoUrl(A1) });
  const tv = new LiveBroadcast({ season: { ...season, players: [...players.values()] }, fixture: { home: H1, away: A1 }, assets, kitArt, hats: looks?.hats, festive: looks?.festive, scale: 0.64, players, teams }, state);
  tv.setLite(document.documentElement.classList.contains('lite'));
  return tv;
}
