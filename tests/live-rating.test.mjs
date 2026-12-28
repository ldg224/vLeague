// Run with:  node --test "tests/*.test.mjs"
// B-48: FotMob-style ratings from the match file's events (js/live-rating.js, same steps as js/sim/hcl_sim/rating.py).
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.location = new URL('http://localhost/');
const { ratingsAt } = await import('../js/live-rating.js');

// A 90-minute match: AAA (home, attacking right all match for simplicity) v BBB, 4-4-2 both sides.
const match = events => ({
  teams: { home: { code: 'AAA', formation: '4-4-2' }, away: { code: 'BBB', formation: '4-4-2' } },
  players: [
    { id: 'st', team: 'AAA', slot: 'LST', position: 'FWD' }, { id: 'cm', team: 'AAA', slot: 'LCM', position: 'MID' },
    { id: 'cb', team: 'BBB', slot: 'LCB', position: 'DEF' }, { id: 'gk', team: 'BBB', slot: 'GK', position: 'GK' },
  ],
  periods: [{ period: 1, start_t: 0, end_t: 2700, home_attacks: 'right' }, { period: 2, start_t: 2700, end_t: 5400, home_attacks: 'right' }],
  events,
});
const goal = (id, t, poss = 5) => [
  { id, t, type: 'shot', team: 'AAA', player: 'st', xg: 0.3, outcome: 'goal', assist_candidate: 'cm', poss },
  { id: id + 1, t, type: 'goal', team: 'AAA', scorer: 'st', assist: 'cm', own_goal: false, shot: id, poss },
];

test('doing nothing sits around 6-7 (lower for a forward), goals lift it a lot and a hat-trick is about 9', () => {
  const quiet = ratingsAt(match([]));
  for (const id of ['cm', 'cb', 'gk']) assert.ok(quiet[id] >= 5.5 && quiet[id] <= 7.5, `${id} ${quiet[id]}`);
  assert.ok(quiet.st < 6.0);   // a forward who does nothing in 90 minutes (the engine's forwards are busy)
  const one = ratingsAt(match(goal(1, 600)));
  assert.ok(one.st - quiet.st >= 1.2, `${quiet.st} -> ${one.st}`);
  assert.ok(one.cm > quiet.cm);   // the assist
  assert.ok(one.gk < quiet.gk && one.cb < quiet.cb);   // conceded, no clean sheet
  // A real hat-trick game: he also passes (25, 21 complete) and has two more shots on target.
  const busy = Array.from({ length: 25 }, (_, i) => ({ id: 100 + i, t: 200 + i * 150, type: 'pass', team: 'AAA', player: 'st', outcome: i < 21 ? 'complete' : 'intercepted', x: 70, poss: 9 }));
  const saved = [1, 2].map(i => ({ id: 200 + i, t: 900 + i * 900, type: 'shot', team: 'AAA', player: 'st', xg: 0.15, outcome: 'saved', poss: 11 }));
  const hat = ratingsAt(match([...goal(1, 600), ...goal(3, 1600), ...goal(5, 3600), ...busy, ...saved].sort((x, y) => x.t - y.t)));
  assert.ok(hat.st >= 8.7 && hat.st <= 9.5, String(hat.st));
});

test('an error in his own half that leads to a goal costs over half a point', () => {
  // BBB's centre-back miscontrols at x 20 (BBB defends the left goal, as AAA attacks right); AAA scores 4 s later.
  const err = { id: 0, t: 596, type: 'miscontrol', team: 'BBB', player: 'cb', x: 80, y: 30, poss: 4 };
  const with_ = ratingsAt(match([err, ...goal(1, 600)])), without = ratingsAt(match([{ ...err, t: 100 }, ...goal(1, 600)]));
  assert.ok(without.cb - with_.cb > 0.55, `${without.cb} v ${with_.cb}`);
});

test('ratings stay between 3.0 and 10.0', () => {
  const many = [];
  for (let i = 0; i < 12; i++) many.push(...goal(10 + 2 * i, 300 + i * 400));
  const r = ratingsAt(match(many));
  assert.equal(r.st, 10.0);
  assert.ok(r.gk >= 3.0);
});

// B-60: an even spread instead of all-or-nothing.
test('each goal adds a bit less than the one before, with no flat spots or jumps', () => {
  const at = n => ratingsAt(match(Array.from({ length: n }, (_, i) => goal(1 + 2 * i, 600 + i * 600)).flat())).st;
  const steps = [1, 2, 3, 4].map(n => at(n) - at(n - 1));
  for (const [i, s] of steps.entries()) {
    assert.ok(s > 0.25 && s < 1.6, `goal ${i + 1}: +${s}`);
    if (i > 1) assert.ok(s <= steps[i - 1] + 0.11, `goal ${i + 1}: +${s} after +${steps[i - 1]}`);   // 0.11: ratings are rounded
  }
});

test('a goal and two assists is a standout game', () => {
  const own = goal(1, 600), set = [goal(3, 1600), goal(5, 3000)].flat()
    .map(e => e.type === 'goal' ? { ...e, scorer: 'cm', assist: 'st' } : { ...e, player: 'cm', assist_candidate: 'st' });
  const r = ratingsAt(match([...own, ...set])).st;
  assert.ok(r >= 7.8 && r <= 9.2, String(r));
});

test('a sent-off player is only held to the minutes he played, and the red still hurts', () => {
  const red = t => ratingsAt(match([{ id: 1, t, type: 'card', team: 'AAA', player: 'cm', card: 'red' }])).cm;
  const quiet = ratingsAt(match([])).cm;
  assert.ok(red(600) < quiet && red(5000) < quiet, `${red(600)} ${red(5000)} v ${quiet}`);
  assert.ok(red(600) > red(5000), `${red(600)} v ${red(5000)}`);
});

test('everyone starts near 6.5 at kick-off', () => {
  const r = ratingsAt(match([]), 60);
  for (const id of ['st', 'cm', 'cb', 'gk']) assert.ok(Math.abs(r[id] - 6.5) <= 0.1, `${id} ${r[id]}`);
});

test('events with missing fields do not break the numbers', () => {
  const r = ratingsAt(match([{ id: 1, t: 10, type: 'shot', team: 'AAA', player: 'st', outcome: 'saved' }, { id: 2, t: 20, type: 'pass', team: 'AAA', player: 'cm', outcome: 'complete' },
    { id: 3, t: 30, type: 'card', team: 'BBB', player: 'cb', card: 'yellow' }]));
  for (const v of Object.values(r)) assert.ok(Number.isFinite(v));
});
