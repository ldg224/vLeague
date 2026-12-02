// Run with:  node --test "tests/*.test.mjs"        (no packages needed)
// The Stakes tab's pure parts (MU-1): payout, the closing clock and the page's html for a few states.
import test from 'node:test';
import assert from 'node:assert/strict';
import { payout, closesIn, stakesView, statName, STEPS, stepsFor, stakeChips, DEFAULTS, defaultStakeFor, bestCols, averageText, RESULTS, resultLabel, chancePcts } from '../js/stakes.js';
import { percents } from '../js/percents.js';
import { readSettings } from '../js/editor-stakes.js';

const o = { crest: () => '<i class="c"></i>', name: c => c };
const line = (id, my) => ({ kind: 'player', line_id: id, fixture: 'f1', week: 1, home: 'AAA', away: 'BBB', starts_at: '2026-11-01T08:00:00Z', player_id: 'p' + id, player_name: 'Hudson <Allen>', team: 'AAA', pos: 'GK', stat: 'sv', line: 3.5, my_side: my ? 'over' : null, my_stake: my ? 100 : null, my_status: my ? 'open' : null });
const state = (x = {}) => ({ wallet: { coins: 1000 }, slate: [line(1), line(2, true)], board: [], history: [], picked: null, busy: false, msg: null, ...x });

test('the payout is 1.9 times the stake, rounded down', () => {
  assert.equal(payout(100), 190);
  assert.equal(payout(10), 19);
  assert.equal(payout(55), 104);
});
test('closing clock', () => {
  const t = Date.parse('2026-11-01T08:00:00Z');
  assert.equal(closesIn('2026-11-01T08:00:00Z', t + 1000), 'Closing');
  assert.equal(closesIn('2026-11-01T08:00:00Z', t - 30 * 60000), 'Closes in 30 min');
  assert.equal(closesIn('2026-11-01T08:00:00Z', t - 125 * 60000), 'Closes in 2 h 5 min');
  assert.equal(closesIn('2026-11-01T08:00:00Z', t - 3 * 86400000), 'Closes in 3 days');
});
test('stat names', () => { assert.equal(statName('sv'), 'Saves'); assert.equal(statName('sot'), 'Shots on target'); });
test('the page shows coins, lines and escapes names', () => {
  const html = stakesView(state(), o);
  assert.match(html, /1,000/);
  assert.match(html, /Hudson &lt;Allen&gt;/);
  assert.doesNotMatch(html, /Hudson <Allen>/);
  assert.equal((html.match(/class="lg-card st-stake/g) || []).length, 2);
});
test('a line with a pick is locked and says what it pays; one without offers both sides', () => {
  const html = stakesView(state(), o);
  assert.match(html, /pays <b>190<\/b>/);
  assert.match(html, /Take back/);
  assert.equal((html.match(/disabled/g) || []).length, 2);   // the two side buttons of the picked line
});
test('choosing a side opens the stake picker, and a stake above the balance is not offered', () => {
  const html = stakesView(state({ wallet: { coins: 60 }, picked: { line: 1, side: 'over', stake: 50 } }), o);
  assert.match(html, /data-st="place"/);
  assert.match(html, /Wins <b>95<\/b> Coins back/);
  assert.doesNotMatch(html, /data-n="100"/);
  assert.match(html, /All in · 60/);
});
test('with no lines the page says how they appear; with no wallet it waits', () => {
  assert.match(stakesView(state({ slate: [] }), o), /submitted their team sheets/);
  assert.match(stakesView({ ...state(), wallet: null, slate: [] }, o), /Opening your wallet/);
});
test('the tour has a step for the wallet, a line, the sides, the stake and the board', () => {
  assert.equal(STEPS.length, 5);
  assert.ok(STEPS.every(s => s.title && s.text));
});

test('the stake buttons follow the settings', () => {
  assert.deepEqual(stakeChips(DEFAULTS, 1000), [10, 50, 100, 250, 500, 1000]);           // S-41: 250 and 500 too
  assert.deepEqual(stakeChips(DEFAULTS, 500), [10, 50, 100, 250, 500]);                   // all in is the 500 chip itself
  assert.deepEqual(stakeChips(DEFAULTS, 300), [10, 50, 100, 250, 300]);
  assert.deepEqual(stakeChips({ ...DEFAULTS, max_stake: 100 }, 1000), [10, 50, 100]);
  assert.deepEqual(stakeChips({ ...DEFAULTS, min_stake: 20 }, 150), [20, 100, 150]);
  assert.deepEqual(stakeChips(DEFAULTS, 5), []);
  assert.deepEqual(stakeChips({ ...DEFAULTS, max_stake: 60 }, 1000), [10, 50, 60]);
});
test('a pick pays at the multiplier it was placed at', () => {
  assert.equal(payout(100, 2), 200); assert.equal(payout(100, '1.50'), 150); assert.equal(payout(55), 104);
  const html = stakesView(state({ slate: [{ ...line(2, true), my_mult: 2.5 }] }), o);
  assert.match(html, /pays <b>250<\/b>/);
});
test('the page follows the settings: closed note, hidden leaderboard', () => {
  const open = stakesView(state({ cfg: { ...DEFAULTS } }), o), shut = stakesView(state({ cfg: { ...DEFAULTS, betting_open: false, show_board: false } }), o);
  assert.doesNotMatch(open, /closed for now/); assert.match(open, /Leaderboard/);
  assert.match(shut, /Stakes is closed for now/); assert.doesNotMatch(shut, /Leaderboard/);
  assert.match(shut, /class="st-side under"[^>]*disabled/);
});
test('the tour quotes the real numbers', () => {
  const t = stepsFor({ ...DEFAULTS, start_coins: 500, daily_topup: 0, multiplier: 2, lock_minutes: 15 }).map(s => s.text).join(' ');
  assert.match(t, /500 Coins\./); assert.doesNotMatch(t, /more each day/); assert.match(t, /2 times/); assert.match(t, /15 minutes before kick-off/);
});
test('the Editor form becomes the object the database takes', () => {
  const f = new FormData();
  for (const [k, v] of [['lines_per_week', '6'], ['lines_per_match', '2'], ['start_coins', '500'], ['daily_topup', ''], ['multiplier', '2.5'], ['min_stake', '20'], ['max_stake', ''], ['show_board', 'on'], ['stats', 'sv'], ['stats', 'tk']]) f.append(k, v);
  const o2 = readSettings(f);
  assert.equal(o2.lines_per_week, 6); assert.equal(o2.lines_per_match, 2); assert.equal(o2.start_coins, 500); assert.equal(o2.multiplier, 2.5); assert.equal(o2.min_stake, 20);
  assert.equal(o2.max_stake, 0);                 // blank = no limit
  assert.ok(!('daily_topup' in o2));             // blank is left alone
  assert.equal(o2.show_board, true); assert.deepEqual(o2.stats, ['sv', 'tk']);
  assert.equal(readSettings(new FormData()).show_board, false);   // an unticked box is off
});

test('the starting stake is five times the smallest when you can afford it', () => {
  assert.equal(defaultStakeFor(DEFAULTS, 1000), 50);
  assert.equal(defaultStakeFor(DEFAULTS, 30), 10);
  assert.equal(defaultStakeFor({ ...DEFAULTS, min_stake: 20 }, 1000), 100);
});

test('the grid picks columns that fill every row, never one card alone underneath', () => {
  assert.equal(bestCols(8, 4), 4);    // two full rows
  assert.equal(bestCols(9, 4), 3);    // three full rows
  assert.equal(bestCols(6, 4), 3);
  assert.equal(bestCols(10, 5), 5);   // two full rows
  assert.equal(bestCols(10, 4), 2);   // five rows of two beats 4+4+2
  assert.equal(bestCols(7, 4), 4);    // 4 + 3, the last row nearly full
  assert.equal(bestCols(5, 3), 3);    // 3 + 2, not 4 + 1
  assert.equal(bestCols(1, 4), 1); assert.equal(bestCols(2, 4), 2);
  for (const max of [2, 3, 4, 5]) for (let n = 2; n <= 12; n++) { const c = bestCols(n, max), rem = n % c; assert.ok(c <= max && (rem === 0 || rem >= 2 || n <= c), `${n} cards in ${max}: ${c}`); }
});
test('every round writes its column counts onto its grid, and a card never grows to hold the chooser', () => {
  const slate = Array.from({ length: 8 }, (_, i) => ({ ...line(i + 1), week: 2 }));
  const html = stakesView(state({ slate, picked: { line: 3, side: 'over', stake: 50 } }), o);
  assert.match(html, /class="st-grid" style="--c-lg:4;--c-md:2;--c-sm:2"/);
  assert.equal((html.match(/class="st-sheet is-over"/g) || []).length, 1);   // one chooser open, over its own card
  assert.doesNotMatch(html, /st-stakebox/);
});

test('the leaderboard is along the top, above the cards, and hidden when switched off', () => {
  const board = [1, 2, 3, 4, 5, 6, 7].map(i => ({ rank: i, club: 'AAA', name: 'M' + i, coins: 2000 - i, won: 1, settled: 2, mine: i === 7 }));
  const html = stakesView(state({ board, slate: [line(1)] }), o);
  assert.ok(html.indexOf('st-boardstrip') > -1 && html.indexOf('st-boardstrip') < html.indexOf('Round 1 stakes'));
  assert.equal((html.match(/<li class="[^"]*"><i class="st-rank">/g) || []).length, 7);   // every club
  assert.match(html, /class="me"><i class="st-rank">7/);
  assert.doesNotMatch(stakesView(state({ board, slate: [line(1)], cfg: { ...DEFAULTS, show_board: false } }), o), /st-boardstrip/);
});
test('the Editor can switch the lineup off', () => {
  const f = new FormData(); f.append('score_all', 'on');
  assert.equal(readSettings(f).score_all, true);
  assert.equal(readSettings(new FormData()).score_all, false);
});

// ---- the game predictors ----

test('a card says where the expected figure comes from, preseason included', () => {
  assert.equal(averageText({ usual: 1.69, usual_src: 'own', usual_n: 5, usual_pre: 2, pos: 'FWD' }), 'Based on 5 matches, 2 in preseason');
  assert.equal(averageText({ usual: 1.69, usual_src: 'own', usual_n: 1, usual_pre: 0, pos: 'FWD' }), 'Based on 1 match');
  assert.equal(averageText({ usual: 1.2, usual_src: 'blend', usual_n: 1, usual_pre: 1, pos: 'FWD' }), 'Only 1 match, 1 in preseason so far, steadied by the forwards average');
  assert.equal(averageText({ usual: 3.5, usual_src: 'position', pos: 'GK' }), 'No minutes yet: Keepers average 3.5 a match');
  assert.equal(averageText({ usual: 32.5, usual_src: 'default', pos: 'MID' }), 'No minutes yet: a starting estimate');
  assert.equal(averageText({ usual: null }), '');
  const html = stakesView(state({ slate: [{ ...line(1), stat: 'g', pos: 'FWD', line: 0.5, usual: 0.4, usual_src: 'own', usual_n: 4, usual_pre: 2 }] }), o);
  assert.match(html, /class="st-exp"[^>]*><span class="st-exp-k">Expected<\/span><b>0\.4<\/b>/); assert.match(html, /Based on 4 matches, 2 in preseason/); assert.match(html, />Goals</);
});
test('names, photos and numbers open the player popup; the buttons do not', () => {
  const html = stakesView(state(), o);
  assert.match(html, /<h3 class="st-pname"><span class="plk"[^>]*data-pid="p1"/);
  assert.match(html, /class="st-top" data-pid="p1" role="link"/);
  assert.doesNotMatch(html, /<button[^>]*data-pid/);
});
test('a locked round disables the sides and hides Take back', () => {
  const locked = { ...line(2, true), locks_at: '2020-01-01T00:00:00Z' };
  const html = stakesView(state({ slate: [locked] }), o);
  assert.match(html, /Locked/); assert.match(html, /Picks are locked/); assert.doesNotMatch(html, /Take back/);
  assert.match(html, /class="st-side under on[^>]*disabled|class="st-side under[^>]*disabled/);
});

// ---- the game predictors: Team A win, Draw or Team B win ----
const resultLine = (id, my) => ({ line_id: id, kind: 'result', featured: false, fixture: 'f' + id, week: 1, home: 'AAA', away: 'BBB', starts_at: '2026-11-01T08:00:00Z', locks_at: '2099-01-01T00:00:00Z',
  player_id: null, player_name: null, team: null, pos: null, stat: null, line: null, usual: null, my_side: null, my_result: my || null, my_home: null, my_away: null,
  my_stake: my ? 100 : null, my_status: my ? 'open' : null, my_mult: my ? (my === 'draw' ? 3 : 2.2) : null, my_mult2: null });
const ROW = /<li class="st-pr[\s\S]*?<\/li>/g;

test('every game has its own predictor row with three choices, and none of them is a big card', () => {
  const html = stakesView(state({ slate: [line(1), resultLine(7), { ...resultLine(8), fixture: 'f10' }] }), o);
  assert.match(html, /Game predictors/);
  assert.equal((html.match(ROW) || []).length, 2);
  assert.equal((html.match(/class="lg-card st-stake/g) || []).length, 1);          // only the player stake is a card
  assert.match(html, /Round 1 · 2 games/);
  assert.match(html, /Round 1 stakes/); assert.match(html, /1 stake</);
  const row = html.match(ROW)[0];
  assert.equal((row.match(/data-st="rpick"/g) || []).length, 3);
  assert.deepEqual([...row.matchAll(/data-which="(\w+)"/g)].map(m => m[1]), RESULTS);
  assert.match(row, /AAA win/); assert.match(row, />Draw</); assert.match(row, /BBB win/);
  assert.match(row, /pays 2\.2×/); assert.match(row, /pays 3×/);
  assert.match(row, /Tap a result to pick it/); assert.match(row, /Pick a result/);
});
test('choosing a result lights it up, the others stay, and the button names the pick and follows the stake', () => {
  const row = stakesView(state({ slate: [resultLine(7)], rs: { 7: { pick: 'away', stake: 100 } } }), o).match(ROW)[0];
  assert.match(row, /st-rr is-away on/); assert.match(row, /aria-pressed="true"/); assert.equal((row.match(/aria-pressed="true"/g) || []).length, 1);
  assert.match(row, /st-rr is-home off/); assert.match(row, /You picked/);
  assert.match(row, /Lock in: BBB win/); assert.match(row, /<b>100<\/b>/); assert.doesNotMatch(row, /placeresult"[^>]*disabled/);
  assert.match(row, /data-st="stakecycle"/);
});
test('nothing is locked in until a result is picked', () => {
  const row = stakesView(state({ slate: [resultLine(7)] }), o).match(ROW)[0];
  assert.match(row, /data-st="placeresult"[^>]*disabled/);
});
test('a placed pick is locked, shows its pick and what it pays at the payout it was placed at', () => {
  const row = stakesView(state({ slate: [resultLine(7, 'draw')] }), o).match(ROW)[0];
  assert.match(row, /has-pick/); assert.doesNotMatch(row, /placeresult/);
  assert.match(row, /Locked in: Draw/); assert.match(row, /Pays <b>300<\/b> if you are right/); assert.match(row, /Take back/);
  assert.equal((row.match(/data-st="rpick"[^>]*disabled/g) || []).length, 3);
  assert.match(row, /st-rr is-draw on/);
});
test('resultLabel names the pick', () => {
  assert.equal(resultLabel('home', 'Turtle', 'SKS'), 'Turtle win'); assert.equal(resultLabel('away', 'Turtle', 'SKS'), 'SKS win'); assert.equal(resultLabel('draw', 'Turtle', 'SKS'), 'Draw');
});
test('the tour has a predictor step only when there are predictors', () => {
  assert.ok(!stepsFor(DEFAULTS, false).some(s => /predictor/i.test(s.title)));
  const s = stepsFor(DEFAULTS, true).find(x => /predictor/i.test(x.title));
  assert.match(s.text, /chance/); assert.match(s.text, /Draw/);
});
test('the Editor form carries the margin, the biggest payout and the switch', () => {
  const f = new FormData();
  for (const [k, v] of [['result_margin', '8'], ['result_max_mult', '15'], ['score_all', 'on']]) f.append(k, v);
  const o3 = readSettings(f);
  assert.equal(o3.result_margin, 8); assert.equal(o3.result_max_mult, 15); assert.equal(o3.score_all, true);
  assert.ok(!('score_exact_mult' in o3) && !('score_per_week' in o3) && !('result_noise' in o3));   // the random error is gone (B-41)
});
test('a result button shows the match’s own chance and payout', () => {
  const html = stakesView(state({ slate: [{ ...resultLine(9), mult_home: 6.5, mult_draw: 4, mult_away: 1.25, p_home: 0.14, p_draw: 0.23, p_away: 0.63 }] }), o);
  assert.match(html, /pays 6\.5×/); assert.match(html, /pays 4×/); assert.match(html, /pays 1\.25×/); assert.match(html, /63% chance/); assert.match(html, /14% chance/);
});
test('Stakes shows the same whole percents as the fixtures page (B-41)', () => {
  const l = { p_home: 0.3335, p_draw: 0.3335, p_away: 0.333 };
  assert.deepEqual(chancePcts(l), percents({ home: 0.3335, draw: 0.3335, away: 0.333 }));
  assert.equal(chancePcts(l).reduce((a, b) => a + b, 0), 100);   // rounding each on its own would give 33 + 33 + 33
  assert.equal(chancePcts({ p_home: null }), null);
});
test('history names a result pick and the final score', () => {
  const html = stakesView(state({ history: [{ kind: 'result', home: 'AAA', away: 'BBB', result: 'home', stake: 100, status: 'won', payout: 220, act_home: 2, act_away: 1 }], slate: [line(1)] }), o);
  assert.match(html, /AAA v BBB/); assert.match(html, /AAA win · it finished 2–1/);
});

test('a Summer Cup match wears the cup badge and outline; other matches do not (S-51)', () => {
  const s = state({ slate: [{ ...line(1), fixture: 'cupfx' }, line(2)] });
  const cup = { name: 'Summer Cup', short: 'Group A', emblem: 'assets/summer-cup.svg' };
  const html = stakesView(s, { ...o, cup: id => (id === 'cupfx' ? cup : null) });
  assert.equal((html.match(/st-stake is-cup/g) || []).length, 1);
  assert.equal((html.match(/class="st-cup"/g) || []).length, 1);
  assert.match(html, /summer-cup\.svg/);
  assert.match(html, /<i>Group A<\/i>/);
  assert.doesNotMatch(stakesView(state(), o), /st-cup/);   // no cup lookup at all: no badge
});

test('B-52: only one round shows: the one under way or next, never the round after it too', () => {
  const r1 = { ...line(1), week: 9, starts_at: '2026-11-28T08:00:00Z' }, r2 = { ...line(2), week: 10, starts_at: '2026-12-01T08:00:00Z' };
  const res = { ...line(3), kind: 'result', week: 10, starts_at: '2026-12-01T08:00:00Z', mult_home: 2, mult_draw: 3, mult_away: 2 };
  const html = stakesView(state({ slate: [r2, res, r1] }), { ...o, round: w => `Round ${w}` });
  assert.match(html, /Round 9 stakes/);
  assert.doesNotMatch(html, /Round 10/);
  assert.doesNotMatch(html, /Game predictors/);
  // a pick still riding on the later round is still counted in the wallet
  const mine = stakesView(state({ slate: [r1, { ...r2, my_side: 'over', my_stake: 250, my_status: 'open' }] }), o);
  assert.match(mine, /1 pick riding · 250 Coins/);
});
test('S-41: the stake row offers 250 and 500, and All in only when it is a different amount', () => {
  const html = stakesView(state({ wallet: { coins: 800 }, picked: { line: 1, side: 'over', stake: 50 } }), o);
  for (const n of [10, 50, 100, 250, 500]) assert.match(html, new RegExp(`data-n="${n}"`));
  assert.match(html, /All in · 800/);
});

test('a round that pays double (db 0111) shows doubled amounts and a pill; other rounds do not', () => {
  assert.equal(payout(100, 2.5, 2), 500); assert.equal(payout(50, '1.73', 2), 173); assert.equal(payout(55, undefined, 1), 104);
  const pick = { ...line(2, true), my_mult: 2.5 };
  const doubled = stakesView(state({ slate: [pick], boost: { 1: 2 } }), o);
  assert.match(doubled, /pays <b>500<\/b>/);
  assert.match(doubled, /class="st-boost"[^]*Double payout/);
  assert.match(doubled, /pays double: the amounts shown already include it/);
  const usual = stakesView(state({ slate: [pick], boost: { 2: 2 } }), o);   // a different round is boosted
  assert.match(usual, /pays <b>250<\/b>/);
  assert.doesNotMatch(usual, /st-boost/);
  const r = { ...resultLine(5, 'home') };
  const pr = stakesView(state({ slate: [line(1), r], boost: { 1: 2 } }), o);
  assert.match(pr, /Pays <b>440<\/b> if you are right/);
  assert.match(pr, /pays 4\.4×/);
});
