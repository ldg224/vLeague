import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lookSides } from '../js/viewer/advent-looks.js';

test('lookSides marks which side of a match has each Advent look item', () => {
  const rows = [{ item: 'santa_hats', clubs: ['SKS', 'TUR'] }, { item: 'goal_graphic', clubs: ['LAU'] }];
  assert.deepEqual(lookSides(rows, { home: 'TUR', away: 'LAU' }), { hats: { home: true, away: false }, festive: { home: false, away: true } });
  assert.deepEqual(lookSides(rows, { home: 'CFC', away: 'NGY' }), { hats: null, festive: null });
  assert.deepEqual(lookSides([], { home: 'TUR', away: 'LAU' }), { hats: null, festive: null });
});
