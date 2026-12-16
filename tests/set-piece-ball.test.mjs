// B-64, S-49, B-65: the ball on its spot at set pieces, and stat bar colours that show on a dark panel.
import test from 'node:test';
import assert from 'node:assert/strict';
import { restartSpots } from '../js/viewer/restarts.js';
import { barPair, contrast } from '../js/club-colour.js';

const ev = (t, type, x, y, player = 'a') => ({ t, type, x, y, player });
test('a penalty waits on the spot and a corner on the quarter circle until it is kicked', () => {
  const spots = restartSpots({ events: [ev(10, 'penalty', 94, 34), ev(10, 'control', 94.3, 34), ev(12, 'shot', 94.3, 34), ev(40, 'corner', 104.7, 67.7), ev(41, 'pass', 104.3, 67.5)] });
  assert.deepEqual(spots.map(s => [s.t, s.end]), [[10, 12], [40, 41]]);
  assert.deepEqual([spots[0].x, spots[0].y], [94, 34]);
  assert.ok(Math.abs(Math.hypot(105 - spots[1].x, 68 - spots[1].y) - 1) < 1e-9);   // on the arc, 1 m from the corner
});
test('a restart the taker runs on with, and a match with no events, hold nothing', () => {
  assert.equal(restartSpots({ events: [ev(10, 'free_kick', 50, 30), ev(11, 'tackle', 50, 30, 'b'), ev(12, 'pass', 52, 30)] }).length, 0);
  assert.equal(restartSpots({}).length, 0);
});
test('stat bars: two black shirts give two colours that read and differ', () => {
  const prf = { shirt: ['#070706', '#9b1c1c', '#38bdf8'], club: '#86d0a2' }, ngy = { shirt: ['#040201', '#ffd966', '#ffd966'], club: '#ffa200' };
  assert.deepEqual(barPair(prf, ngy), ['#86d0a2', '#ffa200']);
  const navy = { shirt: ['#011e44', '#821518', '#011e44'], club: '#011e44' }, cases = [prf, ngy, navy, { club: '#5b0606' }, { shirt: ['#0a0a0a', '#f59e0b'], club: '#ff9900' }, { shirt: ['#ff409f'], club: '#ff409f' }, {}];
  for (const a of cases) for (const b of cases) {
    const [h, w] = barPair(a, b);
    assert.ok(h && w && h !== w, `${h} ${w}`);
    for (const c of [h, w]) assert.ok(contrast(c, '#0b1730') >= 2.2, c);
  }
});
test('a shirt that reads is used as it is', () => assert.deepEqual(barPair({ shirt: ['#38bdf8'], club: '#13f6d0' }, { shirt: ['#d1001c'], club: '#d1001c' }), ['#38bdf8', '#d1001c']));
