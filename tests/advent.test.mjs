// Run with:  node --test "tests/*.test.mjs"
// The Advent tab (S-53): the Melbourne calendar day, door states, the layout and the view.
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.location ??= { hostname: '', search: '', href: 'http://localhost/' };
const { adventDay, adventShows, untilMidnight, doorState, myItems, LAYOUT, ITEMS, adventView, previewState, countdown } = await import('../js/advent.js');

test('the calendar day is Melbourne time', () => {
  assert.equal(adventDay(new Date('2026-11-30T12:59:00Z')), 0);   // 11:59 pm 30 Nov in Melbourne (UTC+11)
  assert.equal(adventDay(new Date('2026-11-30T13:00:00Z')), 1);   // midnight, 1 Dec
  assert.equal(adventDay(new Date('2026-12-24T12:00:00Z')), 24);
  assert.equal(adventDay(new Date('2026-12-25T12:59:00Z')), 25);
  assert.equal(adventDay(new Date('2026-12-25T13:00:00Z')), 26);  // Boxing Day: gone
});

test('the tab shows 1 to 25 December, and early for the office (and for everyone on 29 and 30 November)', () => {
  assert.equal(adventShows(new Date('2026-11-27T00:00:00Z'), false), false);
  assert.equal(adventShows(new Date('2026-11-27T00:00:00Z'), true), true);
  assert.equal(adventShows(new Date('2026-12-10T00:00:00Z'), false), true);
  assert.equal(adventShows(new Date('2026-12-26T00:00:00Z'), true), false);
});

test('the countdown runs to Melbourne midnight', () => {
  assert.equal(untilMidnight(new Date('2026-12-05T12:00:00Z')), 60 * 60 * 1000);   // 11 pm in Melbourne
});

test('door states: open, ready today, missed for good, locked', () => {
  assert.equal(doorState({ day: 3, opened_at: 'x' }, 7), 'open');
  assert.equal(doorState({ day: 7 }, 7), 'ready');
  assert.equal(doorState({ day: 3 }, 7), 'missed');
  assert.equal(doorState({ day: 9 }, 7), 'locked');
});

test('the layout has every door once, with 24 last', () => {
  assert.deepEqual([...LAYOUT].sort((a, b) => a - b), Array.from({ length: 24 }, (_, i) => i + 1));
  assert.equal(LAYOUT.at(-1), 24);
});

test('my items are grouped, coins left out, used ones counted', () => {
  const g = myItems([{ item: 'sports_drink' }, { item: 'sports_drink', used_week: 7 }, { item: 'coins' }, { item: 'golden_captain' }, { item: 'unknown' }]);
  assert.deepEqual(g, [{ item: 'sports_drink', count: 2, used: 1 }, { item: 'golden_captain', count: 1, used: 0 }]);
});

test('the view: 24 doors, only today’s can be opened, unopened doors keep their secret', () => {
  const p = previewState(7), st = { today: 7, doors: p.doors, items: p.items, loading: false };
  const html = adventView(st, new Date('2026-12-07T01:00:00Z'));
  assert.equal((html.match(/class="ad-door /g) || []).length, 24);
  assert.equal((html.match(/data-ad="open"/g) || []).length, 1);
  assert.match(html, /data-ad="open" data-day="7"/);
  assert.match(html, /Door 3, missed/);
  // A locked door says nothing about what's behind it, even when the state knows (the office sees every item).
  const locked = html.match(/<button[^>]*Door 24, opens[^>]*>[\s\S]*?<\/button>/)[0];
  assert.doesNotMatch(locked, /Golden Captain/);
  assert.match(html, /Door 7 is ready/);
});

test('every item has a name and says what it does', () => {
  for (const [k, v] of Object.entries(ITEMS)) { assert.ok(v.name, k); assert.ok(v.does, k); assert.ok(['sheet', 'now', 'look'].includes(v.kind), k); }
});

test('the head pill', () => {
  assert.equal(countdown({ today: 0, doors: [] }).text, 'Opens Tuesday 1 December');
  assert.equal(countdown({ today: 25, doors: [] }).text, 'Merry Christmas');
  assert.equal(countdown({ today: 5, doors: [{ day: 5 }] }).text, 'Door 5 is ready');
  assert.match(countdown({ today: 5, doors: [{ day: 5, opened_at: 'x' }] }, new Date('2026-12-05T12:00:00Z')).text, /^Next door in 1 h 0 m$/);
});

test('the teaser runs on 29 and 30 November, Melbourne time, and the tab shows for everyone then', async () => {
  const { teaserDay, adventShows: shows } = await import('../js/advent.js');
  assert.equal(teaserDay(new Date('2026-11-28T12:59:00Z')), 0);   // 11:59 pm Sat 28 Nov in Melbourne
  assert.equal(teaserDay(new Date('2026-11-28T13:00:00Z')), 29);  // midnight Sun 29 Nov
  assert.equal(teaserDay(new Date('2026-11-30T12:59:00Z')), 30);  // 11:59 pm Mon 30 Nov
  assert.equal(teaserDay(new Date('2026-11-30T13:00:00Z')), 0);   // Tue 1 Dec: the calendar itself
  assert.equal(shows(new Date('2026-11-29T09:00:00Z'), false), true);
  assert.equal(shows(new Date('2026-11-27T09:00:00Z'), false), false);
});
