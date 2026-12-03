// Run with:  node --test "tests/*.test.mjs"
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.location ??= { hostname: '', search: '', href: 'http://localhost/' };   // dashboard-data.js reads location when it loads
const { suggest, draftOf, changes, placesOf, single } = await import('../js/history-edit.js');

const comps = [
  { id: 4, name: 'Regular Season', source: 'final', sort: 1 },
  { id: 7, name: 'Summer Cup', source: 'cup', sort: 2 },
  { id: 5, name: 'vLeague Shield', source: 'shield', sort: 3 },
  { id: 6, name: 'Wooden Spoon', source: 'spoon', sort: 4 },
  { id: 8, name: 'Christmas Cup', source: null, sort: 5 },
];
const awards = [
  { id: 1, season: 6, competition: 4, place: 'winner', club: 'TUR', past_team: null, art_path: null },
  { id: 2, season: 6, competition: 4, place: 'runner_up', club: null, past_team: 1, art_path: null },
];
const H = { comps, awards };

test('one holder for the Shield and the Spoon', () => {
  assert.ok(single(comps[2])); assert.ok(single(comps[3])); assert.ok(!single(comps[0]));
  assert.deepEqual(placesOf(comps[3]).map(p => p[1]), ['Last place']);
});

test('a saved past season shows only the trophies it had', () => {
  const d = draftOf({ id: 6, name: 'Season 1', league: 1 }, H);
  assert.deepEqual(d.comps, [4]);
  assert.equal(d.picks['4:winner'], 'c:TUR'); assert.equal(d.picks['4:runner_up'], 'p:1');
});

test('a new season starts with the trophies that fill themselves in; cups only when this season has one', () => {
  assert.deepEqual(draftOf(null, H).comps, [4, 5, 6]);
  assert.deepEqual(draftOf(null, H, { season: { cups: [{ key: 's', name: 'Summer Cup' }], fixtures: [] } }).comps, [4, 7, 5, 6]);
});

test('saving writes only what changed: new picks, changed picks, removed trophies', () => {
  const rec = { id: 6 }, d = draftOf(rec, H);
  assert.deepEqual(changes(rec, H, d), { put: [], drop: [] });
  d.picks['4:winner'] = 'c:SKS';
  d.comps.push(8); d.picks['8:winner'] = 'c:LAU';
  const c = changes(rec, H, d);
  assert.deepEqual(c.drop, []);
  assert.deepEqual(c.put, [
    { id: 1, competition: 4, place: 'winner', club: 'SKS', past_team: null, art_path: null },
    { competition: 8, place: 'winner', club: 'LAU', past_team: null, art_path: null },
  ]);
  d.comps = [8];
  assert.deepEqual(changes(rec, H, d).drop, [1, 2]);
});

test('the cup final decides a cup trophy, with a shootout for a draw', () => {
  const season = { cups: [{ key: 'sc', name: 'Summer Cup' }], teams: [], fixtures: [{ id: 'f', cup: 'sc', stage: 'GF', home: 'AAA', away: 'BBB', result: { home: 1, away: 1, pens: { winner: 'BBB' } } }] };
  assert.deepEqual(suggest(comps[1], season), { winner: 'BBB', runner_up: 'AAA', why: 'From the Summer Cup Final' });
  assert.match(suggest(comps[1], { ...season, fixtures: [] }).pending, /not in the fixtures yet/);
  assert.match(suggest(comps[1], { ...season, cups: [] }).pending, /No cup called/);
  assert.equal(suggest(comps[4], season), null);   // by hand
});

test('the league trophy comes from the Grand Final', () => {
  const season = { cups: [], teams: [], fixtures: [{ id: 'g', stage: 'GF', home: 'AAA', away: 'BBB', result: { home: 0, away: 2 } }] };
  assert.deepEqual(suggest(comps[0], season), { winner: 'BBB', runner_up: 'AAA', why: 'From the Grand Final' });
  assert.ok(suggest(comps[0], { ...season, fixtures: [] }).pending);
});
