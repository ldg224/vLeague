// Run with:  node --test "tests/*.test.mjs"
// Where a match is played (S-55, js/ground.js): Summer Cup knockouts are at a neutral ground, everything else at the home club's.
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.location ??= { hostname: '', search: '', href: 'http://localhost/' };
const { groundOf, NEUTRAL_GROUND } = await import('../js/ground.js');
const { venueCard } = await import('../js/match-side.js');
const { rowHtml } = await import('../js/league-fixtures.js');

const at = code => ({ AAA: 'Alpha Park' })[code];
const ctx = { club: code => ({ name: code, stadium: at(code) }), team: code => ({ name: code }) };
const semi = { home: 'AAA', away: 'BBB', cup: 'summer_2026', stage: 'SF' };

test('cup knockouts are neutral, even before the clubs are known', () => {
  assert.equal(groundOf(semi, at), NEUTRAL_GROUND);
  assert.equal(groundOf({ ...semi, home: null, stage: 'GF' }, at), NEUTRAL_GROUND);
});
test('cup group matches, league finals and league matches stay at the home ground', () => {
  for (const fx of [{ ...semi, stage: undefined }, { ...semi, cup: undefined }, { home: 'AAA' }]) assert.equal(groundOf(fx, at), 'Alpha Park');
  assert.equal(groundOf({ home: 'BBB' }, at), '');
});
test('the Venue card says neutral ground', () => {
  assert.match(venueCard(semi, ctx), /vLeague Stadium<\/b><span>Neutral ground/);
  assert.match(venueCard({ home: 'AAA' }, ctx), /Alpha Park<\/b><span>Home ground of AAA/);
});
test('the fixtures row shows the neutral ground with no clubs in yet', () => {
  const fx = { id: 's1', week: 20, home: null, away: null, home_label: 'Winner Group A', away_label: 'Best Runner-Up', cup: 'summer_2026', stage: 'SF', date: '2027-01-12', time: '12:00' };
  const html = rowHtml(fx, { teams: [], fixtures: [fx], rounds: [], cups: [] }, { ...ctx, crest: () => '', now: new Date('2026-12-26'), time: () => '12 pm', venue: at });
  assert.match(html, /<span class="fx-venue">vLeague Stadium<\/span>/);
});
