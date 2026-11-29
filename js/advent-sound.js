// Sounds for the Advent locker room and cutscene (S-53), made on the spot with Web Audio: no files to load. Off with the speaker button on the
// calendar (remembered on this device, localStorage vl-advent-sound). Browsers only allow sound after a tap, and every sound here follows one.
//   sound(name, arg)   'latch' | 'creak' | 'thump' (arg: which hop, 0..) | 'riser' (arg: seconds) | 'smash' | 'launch' | 'burst' | 'chime'
//   soundOn() / setSound(on)
const KEY = 'vl-advent-sound';
export const soundOn = () => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } };
export const setSound = on => { try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* this visit only */ } if (on) unlock(); };

let ac = null, master = null, noiseBuf = null;
const ctx = () => {
  if (!ac) {
    const A = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!A) return null;
    ac = new A(); master = ac.createGain(); master.gain.value = 0.55;
    const comp = ac.createDynamicsCompressor(); master.connect(comp); comp.connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ac.state === 'suspended') ac.resume();
  return ac;
};
// Phones (iPhone above all) only start sound inside a tap, and every sound here comes a beat after one (the camera glides first). So the first
// tap anywhere on the page starts the sound engine and plays a silent blip, which unlocks it for the rest of the visit.
// iPhones also mute Web Audio when the ring/silent switch is on: asking for a "playback" audio session (Safari 16.4+) lets it play, like a video.
try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* older browsers */ }
let unlocked = false;
function unlock() {
  if (unlocked || !soundOn()) return;
  const c = ctx(); if (!c) return;
  const b = c.createBufferSource(); b.buffer = c.createBuffer(1, 1, 22050); b.connect(c.destination); b.start(0);
  c.resume?.().then(() => { if (c.state === 'running') { unlocked = true; for (const e of UNLOCK_ON) removeEventListener(e, unlock, true); } }).catch(() => {});
}
const UNLOCK_ON = ['pointerdown', 'touchend', 'click', 'keydown'];
for (const e of UNLOCK_ON) addEventListener(e, unlock, true);
export { unlock };
const env = (g, t, a, peak, dec) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); };
function tone(type, f0, f1, dur, peak, at = 0) {
  const c = ctx(), t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  env(g, t, 0.005, peak, dur); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
}
function noise(dur, peak, { type = 'bandpass', f0 = 1000, f1 = null, q = 1, at = 0, attack = 0.005 } = {}) {
  const c = ctx(), t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  s.buffer = noiseBuf; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  env(g, t, attack, peak, dur); s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + dur + attack + 0.05);
}

export function sound(name, arg) {
  if (!soundOn() || !ctx()) return;
  switch (name) {
    case 'latch': noise(0.06, 0.5, { f0: 2500, q: 4 }); tone('square', 900, 400, 0.05, 0.08, 0.04); break;
    case 'creak': tone('sawtooth', 140, 90, 0.7, 0.05); noise(0.7, 0.12, { f0: 600, f1: 300, q: 8, attack: 0.1 }); break;
    case 'thump': { const i = arg || 0; tone('sine', 90 + i * 6, 40, 0.18, 0.5 + i * 0.03); noise(0.08, 0.25, { type: 'lowpass', f0: 900 }); break; }
    case 'riser': { const d = arg || 2.3; noise(d, 0.25, { f0: 300, f1: 5000, q: 2, attack: d * 0.9 }); tone('sawtooth', 110, 880, d, 0.05); break; }
    case 'smash': noise(0.9, 0.9, { type: 'lowpass', f0: 6000, f1: 300 }); tone('sine', 70, 30, 0.8, 0.9); noise(0.25, 0.5, { f0: 3500, q: 1 }); break;
    case 'launch': tone('sine', 300, 2200, 1.0, 0.18); noise(1.0, 0.18, { f0: 800, f1: 6000, q: 3, attack: 0.3 }); break;
    case 'burst': noise(0.7, 0.6, { type: 'lowpass', f0: 4000, f1: 200 }); [0, .06, .13, .2].forEach((at, i) => tone('triangle', 1800 + i * 400, 1200, 0.25, 0.1, at)); break;
    case 'chime': [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => { tone('triangle', f, 0, 0.9, 0.16, i * 0.09); tone('sine', f * 2, 0, 0.6, 0.05, i * 0.09); }); break;
  }
}
