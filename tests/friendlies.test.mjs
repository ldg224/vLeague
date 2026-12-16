import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { daysLeft, FIRST, LAST, OPEN } from '../js/friendlies.js';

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
  assert.ok(src.includes(`OPEN: boolean = ${OPEN};`));   // and is open or closed together with the page
});

// ---- the friendlies themselves (0129): a round Type 'friendly', outside the season
const { suspensions } = await import('../js/simulate.js');
const { roundLabels } = await import('../js/roster.js');
globalThis.location ??= { hostname: '', search: '', href: 'http://localhost/' };   // dashboard-data.js reads location when it loads
const { rounds, byRound, roundWidget } = await import('../js/league-fixtures.js');
import { tableOf, inStats } from '../js/scope.js';
import { windowText, windowReason, waitsFor, waitsBecause } from '../js/office-model.js';

const g = (id, week, date, home, away, more = {}) => ({ id, week, date, time: '12:00', starts_at: `${date}T01:00:00Z`, home, away, ...more });
const F = { friendly: true, exhibition: true };

test('a ban is not served in a friendly, and waits for the next league match', () => {
  const s = suspensions({ players: [{ id: 7, team: 'AAA' }], fixtures: [
    g('r11', 15, '2026-12-19', 'AAA', 'BBB', { result: { cards: [{ card: 'red', player: 7, team: 'AAA' }] } }),
    g('f1', 40, '2026-12-25', 'AAA', 'CCC', F), g('r12', 16, '2027-01-01', 'AAA', 'BBB')] });
  assert.equal(s.get('f1'), undefined); assert.deepEqual(s.get('r12').map(x => x.player), ['7']);
});
test('a red card in a friendly bans nobody', () => {
  const s = suspensions({ players: [{ id: 7, team: 'AAA' }], fixtures: [
    g('f1', 40, '2026-12-25', 'AAA', 'CCC', { ...F, result: { cards: [{ card: 'red', player: 7, team: 'AAA' }] } }),
    g('f2', 41, '2026-12-27', 'AAA', 'BBB', F), g('r12', 16, '2027-01-01', 'AAA', 'BBB')] });
  assert.equal(s.size, 0);
});
test('a friendly is in no table and no stats', () => {
  assert.equal(tableOf(g('f1', 40, '2026-12-25', 'AAA', 'CCC', F)), null);
  assert.equal(inStats(g('f1', 40, '2026-12-25', 'AAA', 'CCC', F)), false);
});
test('friendlies have a name, no number, and do not move the season’s numbers', () => {
  const m = roundLabels([15, 16, 40], [{ week: 15 }, { week: 16 }, { week: 40, kind: 'friendly', name: 'Christmas Day friendly' }]);
  assert.equal(m.get(16).short, '2'); assert.equal(m.get(40).label, 'Christmas Day friendly'); assert.equal(m.get(40).numbered, false);
});
test('the friendlies are one round, where their dates fall', () => {
  const season = { fixtures: [g('a', 15, '2026-12-19', 'A', 'B', { result: { home: 1, away: 0, cards: [] } }), g('b', 16, '2027-01-01', 'A', 'B'), g('c', 41, '2026-12-23', 'A', 'B', F), g('d', 40, '2026-12-25', 'A', 'B', F)] };
  assert.deepEqual(rounds(season).map(r => r.weeks), [[15], [41, 40], [16]]);
  assert.equal(rounds(season)[1].code, 'friendlies'); assert.equal(rounds(season)[1].label, 'Season Break Friendlies');
  const ctx = { club: c => ({ name: c, short_name: c, colour: '#336699' }), crest: () => '', hidden: new Set(), now: new Date('2026-12-24T12:00:00'), time: () => '12:00 pm' };
  const games = html => (html.match(/<li class="fx-row/g) || []).length, s = { ...season, teams: [], live_minutes: 60 };
  for (const arg of ['friendlies', 'w40', null]) { const h = byRound(s, ctx, arg); assert.equal(games(h), 2, String(arg)); assert.match(h, /round\/w15/); assert.match(h, /round\/w16/); }
  assert.equal(games(roundWidget(s, ctx)), 2); assert.equal(games(roundWidget(s, ctx, 16)), 1);   // the Overview's widget too
});
test('the window says it is only this club’s friendly', () => {
  const w = { status: 'round', friendly: true };
  assert.equal(windowText(w), 'Window paused for you during your friendly'); assert.match(windowReason(w), /your friendly/);
  assert.equal(waitsFor('round', true), 'the friendly ends'); assert.equal(waitsFor('round'), 'the round ends');
  assert.equal(waitsBecause('round', true), 'A friendly is being played'); assert.match(waitsBecause('closed'), /isn’t open/);
});
