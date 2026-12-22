// Sound effects for the match video (S-57), made on the spot with Web Audio: no files to load.
//   soundOn() / setSound(on)     the speaker button's choice, remembered on this device (localStorage vl-match-sound); on unless switched off
//   cues(data)                   { kicks, calls }: what makes a sound in a match file, in time order: [{ t, name, gain }]
//   heard(name, rate)            is this sound played at this speed? Passes stop above 4x (they'd run together), whistles above 8x; goals always
//   new MatchSound(data)         .unlock() from a tap; .tick(sceneT, matchT, rate) after each frame; .reset() after a jump; .hold(on) pause; .destroy()
//   voice(ac, out, name, gain, at)   plays one sound into any audio context
// Two clocks: kicks follow the moment on screen (sceneT), so a replay has its kick again, slower or not. Whistles and the crowd follow the match (matchT).
// Browsers only allow sound after a tap. Until then nothing is queued, so it can't all come out at once later.
const KEY = 'vl-match-sound';
export const soundOn = () => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } };
export const setSound = on => { try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* this visit only */ } };

const CALLS = new Set(['whistle', 'fulltime', 'goal', 'gasp']);
export const heard = (name, rate) => (name === 'goal' ? true : CALLS.has(name) ? rate <= 8 : rate <= 4);

export function cues(data) {
  const kicks = [], calls = [], ends = (data.events || []).filter(e => e.type === 'period_end'), last = ends.at(-1);
  const kick = (e, name, gain) => kicks.push({ t: e.t, name, gain }), call = (e, name, gain = 1) => calls.push({ t: e.t, name, gain });
  for (const e of data.events || []) {
    const len = e.end_x != null && e.x != null ? Math.hypot(e.end_x - e.x, e.end_y - e.y) : 12;
    if (e.type === 'pass' || e.type === 'clearance') {
      if (e.subtype === 'throw_in') continue;   // thrown, not kicked
      if (e.header || e.subtype === 'header') kick(e, 'header', 0.5);
      else if (e.type === 'clearance' || e.height === 'high' || len > 28) kick(e, 'long', 0.75);
      else kick(e, 'pass', Math.min(0.55, 0.25 + len / 90));
    } else if (e.type === 'shot') kick(e, e.body === 'head' ? 'header' : 'shot', e.body === 'head' ? 0.8 : 1);
    else if (e.type === 'save') { kick(e, 'save', 0.8); call(e, 'gasp', 0.6); }
    else if (e.type === 'woodwork') { kick(e, 'post', 0.9); call(e, 'gasp', 1); }
    else if (e.type === 'goal') call(e, 'goal');
    else if (e.type === 'period_start' || e.type === 'foul' || e.type === 'offside') call(e, 'whistle', e.type === 'period_start' ? 1 : 0.8);
    else if (e.type === 'period_end') call(e, e === last ? 'fulltime' : 'whistle');
  }
  const byT = (a, b) => a.t - b.t;
  return { kicks: kicks.sort(byT), calls: calls.sort(byT) };
}

const noiseOf = new WeakMap();
function noiseBuf(ac) {
  let b = noiseOf.get(ac);
  if (!b) {
    b = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    noiseOf.set(ac, b);
  }
  return b;
}
export function voice(ac, out, name, gain = 1, at = ac.currentTime) {
  const env = (peak, attack, hold, decay, t) => {
    const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * gain), t + attack);
    g.gain.setValueAtTime(Math.max(0.0002, peak * gain), t + attack + hold); g.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + decay); g.connect(out); return g;
  };
  const tone = (type, f0, f1, dur, peak, t = at) => {
    const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    o.connect(env(peak, 0.003, 0, dur, t)); o.start(t); o.stop(t + dur + 0.05);
  };
  const noise = (type, f0, q, peak, attack, hold, decay, t = at) => {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(); s.buffer = noiseBuf(ac); s.loop = true; f.type = type; f.Q.value = q; f.frequency.value = f0;
    s.connect(f); f.connect(env(peak, attack, hold, decay, t)); s.start(t, Math.random()); s.stop(t + attack + hold + decay + 0.05);
  };
  // The referee's whistle: a high note with a fast warble (the pea).
  const blow = (t, dur) => {
    const o = ac.createOscillator(), w = ac.createOscillator(), d = ac.createGain();
    o.type = 'triangle'; o.frequency.value = 2850; w.type = 'square'; w.frequency.value = 38; d.gain.value = 130; w.connect(d); d.connect(o.frequency);
    o.connect(env(0.3, 0.015, dur, 0.06, t)); for (const x of [o, w]) { x.start(t); x.stop(t + dur + 0.15); }
  };
  const crowd = (peak, attack, hold, decay) => { noise('bandpass', 520, 0.7, peak, attack, hold, decay); noise('bandpass', 1150, 0.9, peak * 0.55, attack * 1.3, hold, decay * 0.8); };
  switch (name) {
    case 'pass':     tone('sine', 190, 85, 0.07, 0.55); noise('lowpass', 1500, 0.7, 0.18, 0.002, 0, 0.035); break;
    case 'long':     tone('sine', 170, 62, 0.11, 0.75); noise('lowpass', 1900, 0.7, 0.28, 0.002, 0, 0.05); break;
    case 'shot':     tone('sine', 185, 52, 0.15, 0.95); noise('lowpass', 2600, 0.7, 0.45, 0.002, 0, 0.06); break;
    case 'header':   tone('sine', 260, 130, 0.06, 0.5); break;
    case 'save':     tone('sine', 140, 70, 0.08, 0.5); noise('bandpass', 1700, 0.8, 0.5, 0.002, 0, 0.07); break;
    case 'post':     for (const [f, p] of [[620, 0.3], [1370, 0.16], [2210, 0.08]]) tone('sine', f, f * 0.99, 0.55, p); break;
    case 'whistle':  blow(at, 0.28); break;
    case 'fulltime': blow(at, 0.22); blow(at + 0.4, 0.22); blow(at + 0.8, 0.75); break;
    case 'gasp':     crowd(0.42, 0.12, 0.2, 0.9); break;
    case 'goal':     crowd(1.1, 0.25, 1.9, 2.8); break;
  }
}

const AGAIN = 25000;   // ms before the same goal, whistle or gasp can sound again: the highlights show a goal several times over
export class MatchSound {
  constructor(data) { this.c = cues(data); this.was = { kicks: null, calls: null }; this.said = new Map(); this.lastKick = 0; }
  // Starts the sound engine: only works from inside a tap, a click or a key press.
  unlock() {
    if (!soundOn()) return;
    if (!this.ac) {
      const A = globalThis.AudioContext || globalThis.webkitAudioContext; if (!A) return;
      try { this.ac = new A(); } catch { return; }
      this.out = this.ac.createGain(); this.out.gain.value = 0.6;
      const comp = this.ac.createDynamicsCompressor(); this.out.connect(comp); comp.connect(this.ac.destination);
    }
    if (this.ac.state !== 'running') this.ac.resume().catch(() => {});
  }
  reset() { this.was = { kicks: null, calls: null }; this.said.clear(); }
  hold(on) { if (this.ac && this.ac.state !== 'closed') (on ? this.ac.suspend() : this.ac.resume()).catch(() => {}); }
  destroy() { if (this.ac && this.ac.state !== 'closed') this.ac.close().catch(() => {}); this.ac = null; }
  // The cues passed since the last frame. A jump (a seek, a cut to a replay, a tab left in the background) plays nothing and carries on from there.
  passed(key, t, rate) {
    const a = this.was[key]; this.was[key] = t;
    if (t == null || a == null || t <= a || t - a > Math.max(0.6, rate * 0.4)) return [];
    return this.c[key].filter(x => x.t > a && x.t <= t && heard(x.name, rate));
  }
  tick(sceneT, matchT, rate = 1, now = performance.now()) {
    const kicks = this.passed('kicks', sceneT, rate), calls = this.passed('calls', matchT, rate);
    if (!soundOn() || this.ac?.state !== 'running') return;
    const k = kicks.at(-1);
    if (k && now - this.lastKick > 70) { this.lastKick = now; voice(this.ac, this.out, k.name, k.gain); }
    for (const x of calls) {
      if (now - (this.said.get(x) ?? -Infinity) < AGAIN) continue;
      this.said.set(x, now); voice(this.ac, this.out, x.name, x.gain);
    }
  }
}
