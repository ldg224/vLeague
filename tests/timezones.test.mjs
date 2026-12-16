// A match kicks off at the same moment for everyone, and shows in each viewer's own time.
// Run with:  node --test "tests/*.test.mjs"
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.location ??= { hostname: '', search: '', href: 'http://localhost/' };
const { kickoff, status, localParts } = await import('../js/dashboard-data.js');

const AT = '2026-12-18T06:30:00+00:00';   // 5:30 pm in Melbourne (daylight saving), 4:30 pm on the Gold Coast
const ZONES = { 'Australia/Melbourne': ['2026-12-18', '17:30'], 'Australia/Brisbane': ['2026-12-18', '16:30'], 'Australia/Perth': ['2026-12-18', '14:30'],
  'Pacific/Auckland': ['2026-12-18', '19:30'], 'Europe/London': ['2026-12-18', '06:30'], 'America/Los_Angeles': ['2026-12-17', '22:30'] };
const inZone = (tz, fn) => { const was = process.env.TZ; process.env.TZ = tz; try { fn(); } finally { if (was === undefined) delete process.env.TZ; else process.env.TZ = was; } };

for (const [tz, [date, time]] of Object.entries(ZONES)) {
  test(`kick-off in ${tz}`, () => inZone(tz, () => {
    assert.equal(new Date().getTimezoneOffset() === 0 && tz !== 'Europe/London', false, 'the time zone did not switch');
    const parts = localParts(AT), fx = { starts_at: AT, ...parts, result: { home: 1, away: 0 } }, s = { live_minutes: 60 };
    assert.deepEqual(parts, { date, time });
    assert.equal(+kickoff(fx), Date.parse(AT));
    assert.equal(+kickoff(parts), Date.parse(AT));   // date and time alone give the same moment
    assert.equal(status(fx, s, new Date('2026-12-18T06:29:59Z')), 'upcoming');
    assert.equal(status(fx, s, new Date('2026-12-18T06:30:00Z')), 'live');
    assert.equal(status(fx, s, new Date('2026-12-18T07:30:00Z')), 'ft');
  }));
}
