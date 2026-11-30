import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tally } from '../js/editor-advent.js';

test('tally counts each door\'s openers, earliest first, and leaves out clubs no longer in the league', () => {
  const doors = [{ day: 1, item: 'sports_drink', amount: 1 }, { day: 2, item: 'coins', amount: 250 }];
  const opens = [{ club: 'TUR', day: 1, opened_at: '2026-12-01T09:00:00Z' }, { club: 'SKS', day: 1, opened_at: '2026-12-01T01:00:00Z' }, { club: 'OLD', day: 1, opened_at: '2026-12-01T02:00:00Z' }];
  const out = tally(doors, opens, [{ code: 'TUR' }, { code: 'SKS' }, { code: 'LAU' }]);
  assert.deepEqual(out[0].opened.map(o => o.club), ['SKS', 'TUR']);
  assert.equal(out[1].opened.length, 0);
});
