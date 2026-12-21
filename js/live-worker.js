// Plays a live match (trial, 21 Dec 2026) with the match engine in Pyodide, a moment at a time: js/sim/hcl_sim/live.py. Started by js/live-room.js
// in the host's browser only. The match clock runs in here because a browser slows the timers of a page that is out of sight, but not a worker's.
//
//   in:  { type: 'open', league, home, away, seed, minutes }   minutes = real minutes for the 90
//        { type: 'start' } (kick-off, second half) · { type: 'pause', on } · { type: 'pace', minutes }
//        { type: 'command', side, cmd, ref } · { type: 'auto', side, on } · { type: 'file' }
//   out: { type: 'ready' } · { type: 'state', state } · { type: 'news', news } · { type: 'answer', ref, message } · { type: 'file', payload } · { type: 'failed', message }

importScripts('https://cdn.jsdelivr.net/pyodide/v0.27.7/full/pyodide.js');

const ENGINE_FILES = ['__init__', 'config', 'geometry', 'physics', 'models', 'ratings', 'rating', 'items', 'tactics',
  'decisions', 'engine', 'output', 'validate', 'teams', 'run', 'live'];
const BEAT = 500, STATE_EVERY = 6;   // news twice a second; the whole state every 3 seconds, and at once after a change

const BRIDGE = `
import sys, json
sys.path.insert(0, '/home/pyodide')
from hcl_sim import output
from hcl_sim.live import build_live
M = None
dump = lambda x: json.dumps(x, separators=(',', ':'))
def open_match(league, home, away, seed, fps):
    global M
    M = build_live(json.loads(league), home, away, int(seed), int(fps))
def advance(until):
    M.advance(until)
    return dump(M.news())
def state(): return dump(M.state())
def status(): return M.status
def now(): return M.t
def start(): M.kick_off()
def pace(speed): M.speed = float(speed)
def command(side, cmd): return M.command(int(side), json.loads(cmd))
def auto(side, on): M.auto[int(side)] = bool(on)
def match_file(): return dump(output.build(M))
`;

let py, timer = null, speed = 2, paused = false, last = 0, beats = 0, file = null;
const fn = name => py.globals.get(name);
const lastLine = err => String(err && err.message || err).trim().split('\n').pop();
const pushState = () => postMessage({ type: 'state', state: { ...JSON.parse(fn('state')()), paused, speed } });

const ready = (async () => {
  py = await loadPyodide();
  py.FS.mkdirTree('/home/pyodide/hcl_sim');
  await Promise.all(ENGINE_FILES.map(async f => {
    const res = await fetch(`sim/hcl_sim/${f}.py`, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`Couldn't load engine file ${f}.py`);
    py.FS.writeFile(`/home/pyodide/hcl_sim/${f}.py`, await res.text());
  }));
  py.runPython(BRIDGE);
})();
ready.catch(err => postMessage({ type: 'failed', message: lastLine(err) }));

function beat() {
  try {
    const t = performance.now(), since = t - last, gone = Math.min(3000, since) / 1000;   // a computer that slept picks up where it was, it doesn't rush to catch up
    last = t;
    if (paused || fn('status')() !== 'play') return;
    const news = JSON.parse(fn('advance')(fn('now')() + gone * speed));
    postMessage({ type: 'news', news, beat: { ms: Math.round(performance.now() - t), gone: Math.round(since) } });
    if (fn('status')() !== 'play' || ++beats % STATE_EVERY === 0) pushState();
    if (fn('status')() === 'full_time') { clearInterval(timer); timer = null; }
  } catch (err) {
    clearInterval(timer); timer = null;
    postMessage({ type: 'failed', message: lastLine(err) });
  }
}

onmessage = async e => {
  const m = e.data;
  try {
    await ready;
    if (m.type === 'open') {
      speed = 90 / m.minutes;
      fn('open_match')(m.league, m.home, m.away, m.seed, 5);   // 5 frames a second: even steps on the engine's 0.1 s clock, so runs look smooth
      fn('pace')(speed);
      postMessage({ type: 'ready' });
    } else if (m.type === 'start') {
      fn('start')(); paused = false; last = performance.now();
      timer ||= setInterval(beat, BEAT);
    } else if (m.type === 'pause') { paused = m.on; last = performance.now();
    } else if (m.type === 'pace') { speed = 90 / m.minutes; fn('pace')(speed);
    } else if (m.type === 'auto') { fn('auto')(m.side, m.on);
    } else if (m.type === 'command') { postMessage({ type: 'answer', ref: m.ref, message: fn('command')(m.side, JSON.stringify(m.cmd)) });
    } else if (m.type === 'file') { file ||= fn('match_file')(); postMessage({ type: 'file', payload: file }); return; }
    pushState();
  } catch (err) { postMessage({ type: 'failed', message: lastLine(err) }); }
};
