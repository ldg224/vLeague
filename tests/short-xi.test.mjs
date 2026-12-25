// B-67: a line-up is only filled automatically when fewer than 7 players are picked. From 7 up the club plays with the players it picked.
import assert from 'node:assert/strict';
import { test } from 'node:test';
globalThis.location = new URL('http://localhost/');
const { FORMATIONS, leftEmpty, formationFromSlots } = await import('../js/pitch.js');
const { toLeague } = await import('../js/simulate.js');
const { startingXI, squadRatings } = await import('../js/match-model.js');

const POS = ['GK', 'GK', ...Array(6).fill('DEF'), ...Array(6).fill('MID'), ...Array(5).fill('FWD')];
const squad = team => POS.map((position, i) => ({ id: `${team}${i}`, name: `${team} ${i}`, team, position, offense: 6, defense: 6 }));
const season = { teams: ['A', 'B'].map(code => ({ code, name: code })), players: [...squad('A'), ...squad('B')], fixtures: [] };
const slots = Object.keys(FORMATIONS['4-3-3']);
const full = Object.fromEntries(slots.map((s, k) => { const want = FORMATIONS['4-3-3'][s].want, nth = slots.slice(0, k).filter(x => FORMATIONS['4-3-3'][x].want === want).length; return [s, `A${POS.indexOf(want) + nth}`]; }));
const without = (...gone) => ({ formation: '4-3-3', lineup: Object.fromEntries(Object.entries(full).map(([s, id]) => [s, gone.includes(s) ? null : id])) });
const emptyOf = (sheet, out) => toLeague(season, ['A', 'B'], new Set(out), { A: sheet }).tactics.A.empty;

test('a full XI, or none, has nothing left empty', () => {
  assert.equal(emptyOf(without()), undefined);
  assert.equal(emptyOf({}), undefined);
  assert.equal(emptyOf({ formation: '4-3-3', lineup: {} }), undefined);
});
test('7 to 10 picked: the empty spots stay empty', () => {
  assert.deepEqual(emptyOf(without('ST')), ['ST']);
  assert.deepEqual(emptyOf(without('ST', 'LW', 'RW', 'LB')).sort(), ['LB', 'LW', 'RW', 'ST']);
});
test('6 picked: everything is filled', () => {
  assert.equal(emptyOf(without('ST', 'LW', 'RW', 'LB', 'RB')), undefined);
});
test('the keeper\'s spot is always filled', () => {
  assert.deepEqual(emptyOf(without('GK', 'ST')), ['ST']);
  assert.equal(emptyOf(without('GK')), undefined);
});
test('a suspended player\'s spot is still filled: the manager did pick someone for it', () => {
  assert.equal(emptyOf(without(), [full.ST]), undefined);
  assert.deepEqual(emptyOf(without('LW'), [full.ST]), ['LW']);
});
test('the win chance counts the players who will play, and playing short costs something', () => {
  const ten = startingXI('A', season.players, without('ST')), keeperless = startingXI('A', season.players, without('GK', 'ST'));
  assert.equal(ten.xi.length, 10); assert.ok(ten.fromSheet);
  assert.equal(keeperless.xi.length, 10); assert.equal(keeperless.xi[0].position, 'GK');
  assert.equal(startingXI('A', season.players, without('ST', 'LW', 'RW', 'LB', 'RB')).fromSheet, false);
  assert.ok(squadRatings('A', season.players, without('ST')).att < squadRatings('A', season.players, without()).att);
});
test('a side that played short keeps its formation on the played line-up', () => {
  const ten = slots.filter(s => s !== 'ST');
  assert.equal(formationFromSlots(ten, '4-3-3'), '4-3-3');
  assert.ok(formationFromSlots(ten));
  assert.equal(formationFromSlots(slots), '4-3-3');
  assert.equal(formationFromSlots([]), null);
});
test('leftEmpty reads an unknown formation as nothing empty', () => assert.deepEqual(leftEmpty('9-9-9', { ST: 'x' }), []));
