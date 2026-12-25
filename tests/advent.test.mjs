// Run with:  node --test "tests/*.test.mjs"
// The items won in the Advent calendar (S-53), and that the calendar and the live match page are off the site.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
globalThis.location ??= { hostname: '', search: '', href: 'http://localhost/' };
const { myItems, itemsCardHtml, ITEMS } = await import('../js/advent.js');
const { TABS } = await import('../js/frame.js');

test('my items are grouped, coins left out, used ones counted', () => {
  const g = myItems([{ item: 'sports_drink' }, { item: 'sports_drink', used_week: 7 }, { item: 'coins' }, { item: 'golden_captain' }, { item: 'unknown' }]);
  assert.deepEqual(g, [{ item: 'sports_drink', count: 2, used: 1 }, { item: 'golden_captain', count: 1, used: 0 }]);
});

test('every item has a name and says what it does', () => {
  for (const [k, v] of Object.entries(ITEMS)) { assert.ok(v.name, k); assert.ok(v.does, k); assert.ok(['sheet', 'now', 'look'].includes(v.kind), k); }
});

test('the Items card lists what a club has, with no link to the calendar', () => {
  const html = itemsCardHtml([{ item: 'sports_drink' }, { item: 'sports_drink', used_week: 7 }]);
  assert.match(html, /Sports drink/);
  assert.match(html, /1 to use/);
  assert.doesNotMatch(html, /calendar|#advent/i);
});

test('no Advent tab, and nothing leads to a live match', () => {
  assert.ok(!TABS.some(t => t.id === 'advent'));
  assert.match(readFileSync(new URL('../live.html', import.meta.url), 'utf8'), /location\.replace\('league\.html#overview'\)/);
  assert.doesNotMatch(readFileSync(new URL('../js/league.js', import.meta.url), 'utf8'), /live\.html|liveBanner|mountAdvent/);
});
