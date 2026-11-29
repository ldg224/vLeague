import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sheetItem, itemOnPlayer, itemInBar, withOwnBoost } from '../js/match-lineup.js';
import { myItems } from '../js/advent.js';

const lineup = { GK: '10', ST: '9', CM: '8' };

test('a sheet’s item goes on its player: picked, keeper in goal, or the captain', () => {
  assert.deepEqual(sheetItem({ lineup, items: { sports_drink: '8' } }), { item: 'sports_drink', player: '8' });
  assert.deepEqual(sheetItem({ lineup, items: { golden_boots: 9 } }), { item: 'golden_boots', player: '9' });
  assert.deepEqual(sheetItem({ lineup, items: { keeper_gloves: true } }), { item: 'keeper_gloves', player: '10' });
  assert.deepEqual(sheetItem({ lineup, captain: '9', items: { golden_captain: true } }), { item: 'golden_captain', player: '9' });
  assert.deepEqual(sheetItem({ lineup, items: { oranges: true } }), { item: 'oranges', player: null });
  assert.equal(sheetItem({ lineup }), null);
  assert.equal(sheetItem({ lineup, items: { santa_hat_typo: true } }), null);
});

test('after the match, only an item that played is shown', () => {
  const s = { lineup, items: { team_talk: true } };
  assert.equal(sheetItem(s, []), null);
  assert.deepEqual(sheetItem(s, ['team_talk']), { item: 'team_talk', player: null });
});

test('marks: on the player it is on, in the bar for any item', () => {
  const it = sheetItem({ lineup, items: { sports_drink: '8' } });
  assert.match(itemOnPlayer(it, '8'), /class="ml-it"/);
  assert.equal(itemOnPlayer(it, '9'), '');
  assert.equal(itemOnPlayer(sheetItem({ lineup, items: { oranges: true } }), '8'), '');
  assert.match(itemInBar(it), /Item: Sports drink/);
  assert.equal(itemInBar(null), '');
});

test('a club sees its own item before the lock, nobody else does', () => {
  const row = { club: 'TUR', lineup }, own = { club: 'TUR', sheet: { items: { oranges: true } } };
  assert.deepEqual(withOwnBoost(row, own, 'TUR').items, { oranges: true });
  assert.equal(withOwnBoost(row, own, 'SKS').items, undefined);
  assert.equal(withOwnBoost(row, { club: 'TUR', sheet: {} }, 'TUR').items, undefined);
});

test('item counts come from the uses when given', () => {
  const items = [{ item: 'sports_drink' }, { item: 'sports_drink' }, { item: 'oranges' }];
  assert.deepEqual(myItems(items, [{ week: 11, item: 'sports_drink' }, { week: 12, item: 'golden_boots' }]),
    [{ item: 'sports_drink', count: 2, used: 1 }, { item: 'oranges', count: 1, used: 0 }]);
});
