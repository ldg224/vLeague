// S-57: which sounds a match makes and when (js/viewer/match-sound.js). The sounds themselves need a browser.
import test from 'node:test';
import assert from 'node:assert/strict';
const { cues, heard, MatchSound } = await import('../js/viewer/match-sound.js');

const ev = (t, type, more = {}) => ({ t, type, x: 50, y: 30, ...more });
const data = { events: [ev(0, 'period_start'), ev(1, 'pass', { end_x: 55, end_y: 30 }), ev(2, 'pass', { end_x: 90, end_y: 30 }), ev(3, 'pass', { subtype: 'throw_in', end_x: 55, end_y: 30 }),
  ev(4, 'shot', { body: 'head' }), ev(5, 'shot', { body: 'foot' }), ev(5.5, 'goal'), ev(8, 'foul'), ev(50, 'period_end'), ev(60, 'period_start'), ev(99, 'period_end')] };

test('each touch and call has its own sound; throw-ins are silent; only the last whistle is full time', () => {
  const c = cues(data);
  assert.deepEqual(c.kicks.map(k => [k.t, k.name]), [[1, 'pass'], [2, 'long'], [4, 'header'], [5, 'shot']]);
  assert.deepEqual(c.calls.map(k => [k.t, k.name]), [[0, 'whistle'], [5.5, 'goal'], [8, 'whistle'], [50, 'whistle'], [60, 'whistle'], [99, 'fulltime']]);
});

test('passes stop above 4x and whistles above 8x, goals never do', () => {
  assert.deepEqual([4, 8, 16, 40].map(r => ['pass', 'whistle', 'goal'].filter(n => heard(n, r)).join()), ['pass,whistle,goal', 'whistle,goal', 'goal', 'goal']);
});

test('a jump plays nothing, normal running plays each cue once', () => {
  const s = new MatchSound(data), run = (...ts) => ts.flatMap(t => s.passed('kicks', t, 1).map(x => x.name));
  assert.deepEqual(run(0.9, 1.0, 1.1), ['pass']);
  assert.deepEqual(run(6, 6.1), []);                  // sought past the shots
  assert.deepEqual(run(4.8, 4.95, 5.05), ['shot']);   // back for the replay: the kick sounds again
  assert.deepEqual(run(null, 5.1), []);
  s.reset(); assert.deepEqual(run(5.05), []);
});
