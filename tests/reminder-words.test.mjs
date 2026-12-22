// The reminder emails call a round what the site calls it, and say which match a club has still to pick for.
import test from 'node:test';
import assert from 'node:assert/strict';
import { officeDigest, relWhen, roundLabel } from '../supabase/functions/send-reminders/words.js';
import { roundLabels } from '../js/roster.js';

const rounds = [
  { week: 2, name: '[PRE] Series 1', kind: 'preseason' }, { week: 3, name: null, kind: 'preseason' },
  { week: 5, name: 'Opening Week', kind: 'regular', numbered: true }, { week: 6, name: null, kind: 'regular' },
  { week: 7, name: null, kind: 'regular', numbered: true, number_override: 9 }, { week: 8, name: 'Charity match', kind: 'special', numbered: false },
  { week: 9, name: 'Summer Cup Semi Finals', kind: 'finals' }, { week: 10, name: null, kind: 'regular', numbered: true },
  { week: 29, name: 'Elimination Finals', kind: 'finals' }, { week: 31, name: 'Third Place Final', kind: 'finals' }, { week: 32, name: 'Grand Final', kind: 'finals' },
  { week: 40, name: 'Season Break Friendly', kind: 'friendly' }, { week: 41, name: null, kind: 'friendly' },
];
const season = {
  rounds, teams: [{ code: 'AAA', name: 'Alpha FC' }, { code: 'BBB', name: 'Beta FC' }, { code: 'CCC', name: 'Gamma FC' }],
  fixtures: [
    { week: 6, home: 'AAA', away: 'BBB', starts_at: '2026-12-23T03:00:00Z' }, { week: 40, home: 'CCC', away: 'AAA', starts_at: '2026-12-23T03:00:00Z' },
    { week: 9, home: 'AAA', away: null, away_label: 'Winner Game 1', starts_at: '2027-01-12T01:00:00Z' },
  ],
};

test('every round is called what the site calls it', () => {
  const site = roundLabels(rounds.map(r => r.week), rounds);
  for (const r of rounds) assert.equal(roundLabel([...rounds].reverse(), r.week), site.get(r.week).label, `week ${r.week}`);
  assert.equal(roundLabel(null, 5), 'your next match');
});

test('today, tomorrow and later, by the date in Melbourne', () => {
  const now = Date.parse('2026-12-22T02:00:00Z');
  assert.equal(relWhen('2026-12-23T02:00:00Z', now), 'tomorrow 1:00 pm');
  assert.equal(relWhen('2026-12-22T05:00:00Z', now), 'today 4:00 pm');
  assert.equal(relWhen('2026-12-22T14:00:00Z', now), 'tomorrow 1:00 am');
  assert.equal(relWhen('2026-12-25T00:00:00Z', now), 'Fri 11:00 am');
  assert.equal(relWhen('2026-12-31T23:00:00Z', Date.parse('2026-12-31T02:00:00Z')), 'tomorrow 10:00 am');
});

test('the office email names the club, its match and the lock time', () => {
  const now = Date.parse('2026-12-22T02:00:00Z');
  const one = officeDigest({ week: 40, locks_at: '2026-12-23T02:00:00Z', clubs: ['Gamma FC'], friendly: true }, season, now);
  assert.equal(one.subject, 'Gamma FC haven’t picked a team: locks tomorrow 1:00 pm');
  assert.equal(one.heading, 'Season Break Friendly: line-ups lock tomorrow 1:00 pm');
  assert.deepEqual(one.rows, ['Gamma FC (v Alpha FC, Wed 2:00 pm)']);
  const two = officeDigest({ week: 6, locks_at: '2026-12-23T02:00:00Z', clubs: ['Alpha FC', 'Beta FC'] }, season, now);
  assert.equal(two.subject, '2 clubs haven’t picked a team for Round 2: locks tomorrow 1:00 pm');
  assert.deepEqual(two.rows, ['Alpha FC (v Beta FC, Wed 2:00 pm)', 'Beta FC (v Alpha FC, Wed 2:00 pm)']);
  assert.deepEqual(officeDigest({ week: 9, locks_at: '2027-01-11T22:00:00Z', clubs: ['Alpha FC'] }, season, now).rows, ['Alpha FC (v Winner Game 1, Tue 12:00 pm)']);
});
