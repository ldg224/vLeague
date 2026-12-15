import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { daysLeft, FIRST, LAST } from '../js/friendlies.js';

test('every day from 22 to 30 December can be asked for before the break', () => {
  const d = daysLeft(new Date('2026-12-15T03:00:00Z'));
  assert.equal(d.length, 9); assert.equal(d[0], FIRST); assert.equal(d.at(-1), LAST);
});
test('today and earlier are gone, by Melbourne time', () => {
  assert.equal(daysLeft(new Date('2026-12-21T12:59:00Z'))[0], '2026-12-22');   // 11:59 pm on the 21st
  assert.equal(daysLeft(new Date('2026-12-21T13:01:00Z'))[0], '2026-12-23');   // 12:01 am on the 22nd
  assert.deepEqual(daysLeft(new Date('2026-12-30T01:00:00Z')), []);
});
test('the Edge Function allows the same days', () => {
  const src = readFileSync(new URL('../supabase/functions/request-friendly/index.ts', import.meta.url), 'utf8');
  assert.ok(src.includes(`FIRST = '${FIRST}', LAST = '${LAST}'`));
});
