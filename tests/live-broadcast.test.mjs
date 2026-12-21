// Run with:  node --test "tests/*.test.mjs"      The live broadcast view's bookkeeping (js/viewer/live-broadcast.js): no canvas needed.
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.location ??= { search: '', hostname: 'localhost', href: 'http://localhost/', pathname: '/' };
globalThis.localStorage ??= { getItem: () => null, setItem() {} };
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
const { LiveFrames, Columns } = await import('../js/viewer/live-broadcast.js');

const match = () => new LiveFrames({ players: [], events: [], periods: [{ period: 1, start_t: 0 }], frames: { scale: 10, data: [] } });
const row = (t, x, y, on) => [Math.round(t * 10), x * 10, y * 10, 0, -1, on];

test('at a stoppage the ball waits, then is on its spot from the earliest restart until play resumes', () => {
  for (const late of [false, true]) {   // the stop can come before its first frame, at the end of a message
    const f = match(), stop = { t: 10.1, at: 20, kind: 'throw_in', x: 40, y: 0 };
    f.push(row(10, 30, 20, 1));
    if (late) f.place(stop);
    f.push(row(10.2, 31, -1, 0));
    if (!late) f.place(stop);
    assert.deepEqual([f.ballState(10.5).x, f.ballState(10.5).dead], [31, true]);
    assert.deepEqual([f.ballState(20).x, f.ballState(20).y, f.ballState(20).alpha], [40, 0, 1]);
    assert.equal(f.ballState(23).x, 40);   // not taken yet
    f.push(row(24, 40, 0, 1)); f.push(row(24.2, 42, 2, 1));
    assert.equal(f.ballState(24.2).dead, false);
    assert.equal(f.ballState(24.2).x, 42);
  }
});

test('a stoppage whose restart is not known leaves the ball where it stopped', () => {
  const f = match(); f.push(row(5, 30, 20, 1)); f.push(row(5.2, 33, 21, 0));
  assert.deepEqual([f.ballState(9).x, f.ballState(9).y], [33, 21]);
});

test('substitutes, added at the end by the engine, are put with their own side', () => {
  const p = (i, id) => ({ i, id, on: true });
  const c = new Columns({ sides: [{ players: [p(0, 'h1'), p(1, 'h2')], bench: ['h3'] }, { players: [p(2, 'a1'), p(3, 'a2')], bench: ['a3'] }] });
  assert.equal(c.nHome, 3);
  c.came('a3'); c.came('h3'); c.came('h3');   // told twice: the same column
  const out = c.row([100, 0, 0, 0, 4, 1, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6]);
  assert.deepEqual(out.slice(6), [1, 1, 2, 2, 6, 6, 3, 3, 4, 4, 5, 5]);   // h1 h2 h3 a1 a2 a3
  assert.equal(out[4], 5);   // a3 has the ball
});
