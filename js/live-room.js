// A live match room (trial, 21 Dec 2026). The host's browser plays the match (js/live-worker.js) and sends it to everyone over a Supabase Realtime
// broadcast channel; managers send back what they want changed. Nothing touches the league; js/live-record.js keeps how the trial went.
//
//   connect(room, { local, onMessage }) -> { send(type, body), close() }     local: a BroadcastChannel between tabs of one browser, for tests
//   class Host   opens the match, answers people who join, passes commands on, and says who runs each side. kind: 'bot' (v Claude FC, no network),
//                'room' (away is whoever joins first, then open(club) starts it) or 'office' (both clubs picked)
//
// Messages, host to all: sync { room, state, events, near } (someone joined or missed something) · state { state } · news { frames, events, play, stops, periods, count } · answer { ref, message } · refused { id, message }
//           to the host: hello { id, name, club } (on joining, then every 10 s) · command { id, club, cmd, ref }
// This is a friendly trial: a command is taken from whoever says he is that club's manager. A real version has to check that on the server.
import { db } from './auth.js';
import { toLeague } from './simulate.js';
import { Recorder } from './live-record.js';

// The play in the attacking parts of the pitch so far, as short rows, so the Momentum chart is whole for someone who joins late.
const NEAR = new Set(['pass', 'control', 'take_on', 'corner', 'free_kick', 'throw_in', 'miscontrol']);
export const packPlay = (play, home) => play.filter(e => NEAR.has(e.type) && e.x != null && (e.x < 42 || e.x > 63)).map(e => [e.id, e.t, e.period, e.team === home ? 0 : 1, e.type, e.x, e.y, e.subtype || 0, e.poss ?? 0]);
export const unpackPlay = (rows, home, away) => (rows || []).map(([id, t, period, side, type, x, y, subtype, poss]) => ({ id, t, period, team: side ? away : home, type, x, y, ...(subtype ? { subtype } : {}), poss }));

const NOBODY = { send() {}, close() {} };

export const newRoom = () => [...crypto.getRandomValues(new Uint8Array(6))].map(n => 'abcdefghjkmnpqrstuvwxyz23456789'[n % 31]).join('');

export async function connect(room, { local = false, onMessage, onStatus = () => {} }) {
  if (local) {
    const ch = new BroadcastChannel(`live-${room}`);
    ch.onmessage = e => onMessage(e.data.type, e.data.body);
    queueMicrotask(() => onStatus(true));
    return { send: (type, body) => ch.postMessage({ type, body }), close: () => ch.close() };
  }
  const c = await db();
  const ch = c.channel(`live-${room}`, { config: { broadcast: { self: false } } })
    .on('broadcast', { event: 'm' }, ({ payload }) => onMessage(payload.type, payload.body))
    .subscribe(s => onStatus(s === 'SUBSCRIBED'));
  return { send: (type, body) => { ch.send({ type: 'broadcast', event: 'm', payload: { type, body } })?.catch?.(() => {}); }, close: () => c.removeChannel(ch) };
}

const GONE = 60000;   // a manager not heard from for this long hands his side to the computer until he is back

export class Host {
  // onMessage(type, body): the host's own page gets the same messages as everyone else. own: the side (0 or 1) the host runs himself, or null.
  constructor({ kind, season, home, away = null, minutes, room, club, local, demo, onMessage, onFail, onJoin }) {
    Object.assign(this, { kind, season, club, demo, room, onMessage, onFail, onJoin, net: NOBODY, own: null, events: [], near: [], seen: [null, null], auto: [true, true], state: null, refs: new Map(), refNo: 0 });
    this.info = { home, away, minutes, room, kind, trial: crypto.randomUUID() };
    this.worker = new Worker(new URL('./live-worker.js', import.meta.url));   // starts loading the engine at once, while a room waits
    this.connected = kind === 'bot' ? Promise.resolve() : connect(room, { local, onMessage: (t, b) => this.heard(t, b), onStatus: ok => { if (ok) this.sync(); } }).then(n => { this.net = n; });
  }

  // Sets the match up and waits for the engine. Throws in plain words when a squad can't play.
  async open(away = this.info.away) {
    const { home, minutes } = this.info, league = JSON.stringify(toLeague(this.season, [home, away]));
    this.info.away = away;
    this.rec = new Recorder({ kind: this.kind, info: this.info, club: this.club, demo: this.demo });
    await this.connected;
    await new Promise((resolve, reject) => {
      this.worker.onmessage = e => {
        if (e.data.type === 'ready') return;
        if (e.data.type === 'failed') { reject(new Error(e.data.message)); this.rec.failed(e.data.message); this.onFail?.(e.data.message); }
        else { this.told(e.data); if (this.state) resolve(); }   // ready once the first state is in
      };
      this.worker.onerror = () => reject(new Error('The match engine didn’t start.'));
      this.worker.postMessage({ type: 'open', league, home, away, seed: Math.floor(Math.random() * 2 ** 31), minutes });
    });
    this.watch = setInterval(() => this.whoIsHere(), 5000);
  }

  close() { clearInterval(this.watch); this.rec?.close(); this.worker.terminate(); this.net.close(); }

  told(m) {
    if (m.type === 'state') { this.state = { ...m.state, managers: this.seen.map(s => s?.name || null), own: this.own }; this.rec.state(this.state); this.all('state', { state: this.state }); if (!this.synced) { this.synced = true; this.sync(); } }
    else if (m.type === 'news') { this.rec.beat(m.beat); this.events.push(...m.news.events); this.near.push(...packPlay(m.news.play, this.info.home)); this.all('news', { ...m.news, count: this.events.length }); }
    else if (m.type === 'answer') { const r = this.refs.get(m.ref); this.refs.delete(m.ref); if (!r) return; this.rec.command(r.side, r.cmd, m.message); if (r.ref) this.all('answer', { ref: r.ref, message: m.message }); }
    else if (m.type === 'file') { this.file?.(m.payload); this.file = null; }
  }

  all(type, body) { this.net.send(type, body); this.onMessage(type, body); }
  sync() { if (this.state) this.all('sync', { room: this.info, state: this.state, events: this.events, near: this.near }); }

  heard(type, body) {
    if (type === 'hello') {
      if (!this.info.away) {   // a private room: the first manager of another club takes the away side
        if (body.club === this.info.home) this.net.send('refused', { id: body.id, message: 'This is your own club’s room. Another club’s manager has to join it.' });
        else if (body.club && this.season.teams.some(t => t.code === body.club && !t.withdrawn)) this.onJoin?.(body);
        return;
      }
      const side = body.club ? [this.info.home, this.info.away].indexOf(body.club) : -1;
      const known = this.seen[side]?.id === body.id;
      if (side >= 0) { this.seen[side] = { id: body.id, name: body.name, at: Date.now() }; if (!known) { this.rec?.note('joined', body.club); this.whoIsHere(); } }
      if (body.fresh) this.sync();
    } else if (type === 'command') {
      const side = [this.info.home, this.info.away].indexOf(body.club);
      if (side >= 0) this.command(side, body.cmd, body.ref);
    }
  }

  whoIsHere() {
    const before = JSON.stringify([this.auto, this.state?.managers, this.state?.own]);
    for (const side of [0, 1]) if (this.seen[side] && Date.now() - this.seen[side].at > GONE) { this.seen[side] = null; this.rec.note('dropped out', [this.info.home, this.info.away][side]); }
    this.auto = [0, 1].map(side => !this.seen[side] && this.own !== side);
    if (JSON.stringify([this.auto, this.seen.map(s => s?.name || null), this.own]) === before) return;
    for (const side of [0, 1]) this.worker.postMessage({ type: 'auto', side, on: this.auto[side] });
  }

  command(side, cmd, ref) { const no = ++this.refNo; this.refs.set(no, { ref, side, cmd }); this.worker.postMessage({ type: 'command', side, cmd, ref: no }); }
  run(side) { this.own = side; this.whoIsHere(); }
  start() { this.worker.postMessage({ type: 'start' }); }
  pace(minutes) { this.rec.note('speed', minutes); this.worker.postMessage({ type: 'pace', minutes }); }
  pause(on) { this.rec.note(on ? 'paused' : 'resumed'); this.worker.postMessage({ type: 'pause', on }); }
  download() { return new Promise(res => { this.file = res; this.worker.postMessage({ type: 'file' }); }); }
}
