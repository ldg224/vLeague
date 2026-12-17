// The Stakes tab (MU-1): a fake-money over/under game on key players' match stats. Logged-in managers only; Coins have no value outside the league.
// The database does the money (supabase/migrations/0061_stakes.sql: wallet, lines, picks, settling); this file draws the tab and handles its clicks.
//
//   mountStakes(root, { crest(code, px) -> html, name(code) -> text, club(code) -> { colour, colour2 } }) -> { unmount() }   (the portraits are loaded here)
//   stakesView(state, o) / helpers below are plain string builders so the tests can run them without a browser.
// One state object, one click handler on the root (data-st="side|stake|place|cancel|take|help"). The tab draws itself (it is not redrawn by the league page).
import { icon } from './icons.js';
import { percents } from './percents.js';
import { plink } from './player-link.js';
import { portrait } from './portrait.js';
import { startTour, tourSeen } from './tour.js';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ESC[c]);

// The game's numbers come from the office's settings (stakes_settings, Editor > Stakes). These are what a page shows until they have loaded.
export const DEFAULTS = { result_win_mult: 2.2, result_draw_mult: 3, multiplier: 1.9, min_stake: 10, max_stake: 0, betting_open: true, show_board: true, start_coins: 1000, daily_topup: 200, lock_minutes: 0 };
const STAT = { sv: ['Saves', 'saves'], pas: ['Passes', 'passes'], sot: ['Shots on target', 'shots on target'], tk: ['Tackles won', 'tackles won'], g: ['Goals', 'goals'], sh: ['Shots', 'shots'] };
const POS = { GK: 'GK', DEF: 'DEF', MID: 'MID', FWD: 'FWD' };
// boost: the round's payout factor (stakes_round_boost, db 0111; 2 = the round pays double). The database settles floor(stake x odds x factor).
export const payout = (stake, mult = DEFAULTS.multiplier, boost = 1) => Math.floor(stake * Number(mult) * Number(boost || 1) + 1e-9);
// A round's payout factor from st.boost (week -> factor); 1 when the round has none.
export const boostOf = (st, week) => Number(st?.boost?.[week]) > 0 ? Number(st.boost[week]) : 1;
// The pill on a boosted round's headings: "Double payout" (or "3× payout").
export const boostPill = f => (f > 1 ? `<span class="st-boost">${icon('coins')}<b>${f === 2 ? 'Double payout' : `${multText(f)} payout`}</b></span>` : '');
// The stake buttons: the smallest stake and 5, 10, 25 and 50 times it (10, 50, 100, 250, 500 by default; S-41), within the biggest stake and what you hold, then
// everything you may stake.
export const STAKE_STEPS = [1, 5, 10, 25, 50];
export function stakeChips(cfg, bal) {
  const lo = cfg.min_stake, cap = cfg.max_stake > 0 ? Math.min(cfg.max_stake, bal) : bal, chips = STAKE_STEPS.map(k => lo * k).filter(c => c <= cap);
  if (cap >= lo && !chips.includes(cap)) chips.push(cap);
  return chips;
}
export const statName = s => (STAT[s] || [s])[0];

const dayFmt = new Intl.DateTimeFormat('en-AU', { weekday: 'short', day: 'numeric', month: 'short' });
const timeFmt = new Intl.DateTimeFormat('en-AU', { hour: 'numeric', minute: '2-digit' });
const kick = iso => `${dayFmt.format(new Date(iso))} · ${timeFmt.format(new Date(iso)).replace(/\s/g, ' ').toLowerCase()}`;
export function closesIn(iso, now = Date.now()) {
  const m = Math.floor((new Date(iso) - now) / 60000);
  if (m < 1) return 'Closing';
  if (m < 60) return `Closes in ${m} min`;
  if (m < 48 * 60) return `Closes in ${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
  return `Closes in ${Math.floor(m / 1440)} days`;
}
// The clock on a card: counts down to the round's lock, then says it is locked.
export const lockLabel = (iso, now = Date.now()) => (new Date(iso) <= now ? 'Locked' : closesIn(iso, now));
const coins = n => Number(n).toLocaleString('en-AU');

// ---------- html ----------
// One card per stake, in the way Stadium Live does it. Every card in a round is the same height and the same shape, so a row always lines up: the card never grows
// (the stake chooser slides over its lower part instead), and the grid picks a number of columns that fills every row (bestCols), so there is never one card left
// alone underneath.
const SIDE_ICON = { under: 'chevron-down', over: 'chevron-up' };
const sideBtn = (l, side, mine, picked, closed) => {
  const on = mine ? mine === side : picked?.line === l.line_id && picked.side === side;
  return `<button type="button" class="st-side ${side}${on ? ' on' : ''}${mine && !on ? ' off' : ''}" data-st="side" data-line="${l.line_id}" data-side="${side}" aria-pressed="${on}"${mine || closed ? ' disabled' : ''}>${icon(SIDE_ICON[side])}<span>${side === 'over' ? 'Over' : 'Under'}</span></button>`;
};
// The starting stake on a card: five times the smallest if you can, else the first button.
export function defaultStakeFor(cfg, bal) { const c = stakeChips(cfg, bal); return c.includes(cfg.min_stake * 5) ? cfg.min_stake * 5 : c[0] ?? cfg.min_stake; }
// How many columns fill every row for n cards, at most `max` across: an exact fit if there is one (8 in 4s, 9 in 3s, 10 in 5s), else the one whose last row is fullest
// (7 in 4+3); nearer to 4 wins a tie. Never one card alone on the last row unless there is only one row.
export function bestCols(n, max = 4) {
  if (n <= 1) return 1;
  let best = 1, bestScore = -1;
  for (let c = Math.min(max, n); c >= 2; c--) {
    const rem = n % c, score = (rem === 0 ? 100 : rem === 1 ? 0 : rem) * 10 - Math.abs(c - 4);
    if (score > bestScore) { best = c; bestScore = score; }
  }
  return best;
}
// What the small line under the expected figure says: where the figure comes from. His own games count, preseason ones too; with under two games' worth of
// minutes it is steadied by his position's average, and with none it is the position's average (or a fixed start) and the card says so.
const POS_PLURAL = { GK: 'Keepers', DEF: 'Defenders', MID: 'Midfielders', FWD: 'Forwards' };
const games = (n, pre) => `${n} match${n === 1 ? '' : 'es'}${pre > 0 ? `, ${pre} in preseason` : ''}`;
export function averageText(l) {
  if (l.usual == null) return '';
  const src = l.usual_src;
  if (src === 'own') return `Based on ${games(l.usual_n, l.usual_pre)}`;
  if (src === 'blend') return `Only ${games(l.usual_n, l.usual_pre)} so far, steadied by the ${(POS_PLURAL[l.pos] || 'position').toLowerCase()} average`;
  if (src === 'position') return `No minutes yet: ${POS_PLURAL[l.pos] || 'players'} average ${Number(l.usual).toFixed(1)} a match`;
  if (src === 'default') return 'No minutes yet: a starting estimate';
  return `Averages ${Number(l.usual).toFixed(1)} a match`;   // an older figure with no source
}
// "Expected 1.4": the player's expected number for the stat on the card, in a full match.
const expectedHtml = (l, pid) => l.usual == null ? '' : `<div class="st-exp"${pid}><span class="st-exp-k">Expected</span><b>${Number(l.usual).toFixed(1)}</b></div><p class="st-basis"${pid}>${esc(averageText(l))}</p>`;
// A round's name for a heading: the league's round code (Round 1, Round P1, SF...), passed in by the league page; the week number only as a last resort.
const roundName = (o, w) => o.round?.(w) || `Round ${w}`;
// A cup match (S-51): o.cup(fixture id) -> { name: 'Summer Cup', short: 'Group A' | 'Semi-final' | 'Final', emblem } or null. Its stakes wear the cup's
// badge, outline and ink (the brief: "cup stakes lines carry the Summer Cup logo, outline and text colour"), at the same size as every other card.
const cupOf = (o, l) => (l.fixture && o.cup?.(l.fixture)) || null;
export const cupBadge = cup => (cup ? `<span class="st-cup" title="${esc(`${cup.name}${cup.short ? ` · ${cup.short}` : ''}`)}"><img src="${esc(cup.emblem)}" alt="" width="16" height="16"><b>${esc(cup.name)}</b>${cup.short ? `<i>${esc(cup.short)}</i>` : ''}</span>` : '');
const colourOf = (o, code) => { const c = o.club?.(code)?.colour; return /^#[0-9a-f]{6}$/i.test(c || '') ? c : '#4a6fa5'; };

function stakeCard(l, st, o) {
  const mine = l.my_side, open = st.picked?.line === l.line_id, locked = l.locks_at ? new Date(l.locks_at) <= Date.now() : false, closed = (st.cfg ? !st.cfg.betting_open : false) || locked;
  const face = o.face?.(l.player_id, l.team, 132) || o.crest(l.team, 96);
  const opp = l.team === l.home ? l.away : l.home;
  const pid = ` data-pid="${esc(l.player_id)}"`;   // a tap on the photo, the name or the numbers opens his player popup (js/player-link.js)
  const label = `${l.player_name}: open player stats`, cup = cupOf(o, l);
  const SETTLED = { won: 'Won', lost: 'Lost', void: 'Refunded' };
  const foot = mine
    ? `<p class="st-pickline"><b class="is-${mine}">${mine === 'over' ? 'Over' : 'Under'} ${l.line}</b> · ${coins(l.my_stake)} Coins · ${SETTLED[l.my_status] ? `<b>${SETTLED[l.my_status]}</b>` : `pays <b>${coins(payout(l.my_stake, l.my_mult, boostOf(st, l.week)))}</b>`}${l.my_status === 'open' && !locked ? ` <button type="button" class="st-link" data-st="take" data-line="${l.line_id}">Take back</button>` : ''}</p>` : '';
  return `<article class="lg-card st-stake${cup ? ' is-cup' : ''}${mine ? ' has-pick' : ''}${open ? ' is-open' : ''}${locked ? ' is-locked' : ''}" data-line-card="${l.line_id}" style="--cc:${colourOf(o, l.team)}">
    <div class="st-top"${pid} role="link" tabindex="0" aria-label="${esc(label)}"><span class="st-pos">${POS[l.pos] || ''}</span><div class="st-photo">${face}</div>
      <em class="st-close" data-closes="${esc(l.locks_at || l.starts_at)}">${lockLabel(l.locks_at || l.starts_at)}</em>${cupBadge(cup)}</div>
    <div class="st-info">
      <h3 class="st-pname">${plink(l.player_id, esc(l.player_name))}</h3>
      <p class="st-vs"${pid}>${o.crest(l.team, 18)}<b>${esc(o.name(l.team))}</b><i>v</i><span>${esc(o.name(opp))}</span></p>
      <p class="st-when"${pid}>${esc(kick(l.starts_at))}</p>
      <div class="st-lineblock"${pid}><span class="st-linek">Line</span><b class="st-linenum">${l.line}</b><span class="st-statname">${esc(statName(l.stat))}</span></div>
      ${expectedHtml(l, pid)}
      ${foot}
    </div>
    <div class="st-sides" role="group" aria-label="${esc(l.player_name)} ${esc(statName(l.stat))}, line ${l.line}">${sideBtn(l, 'under', mine, st.picked, closed)}${sideBtn(l, 'over', mine, st.picked, closed)}</div>
    ${open ? stakePanel(l, st) : ''}
  </article>`;
}

const chipHtml = (chips, cfg, bal, on, attrs) => chips.map(c => `<button type="button" class="st-chip${on === c ? ' on' : ''}" ${attrs} data-n="${c}" aria-pressed="${on === c}">${c === chips.at(-1) && !STAKE_STEPS.some(k => c === cfg.min_stake * k) ? (c === bal ? 'All in · ' : 'Biggest · ') : ''}${coins(c)}</button>`).join('');
const canStake = (cfg, bal, stake) => stake >= cfg.min_stake && (cfg.max_stake <= 0 || stake <= cfg.max_stake) && stake <= bal;

function stakePanel(l, st) {
  const cfg = st.cfg || DEFAULTS, bal = st.wallet?.coins ?? 0, p = st.picked, chips = stakeChips(cfg, bal);
  return `<div class="st-sheet is-${p.side}">
    <p class="st-sheet-title"><b>${p.side === 'over' ? 'Over' : 'Under'} ${l.line}</b> ${esc(STAT[l.stat]?.[1] || l.stat)}</p>
    <div class="st-chips" role="group" aria-label="Stake">${chipHtml(chips, cfg, bal, p.stake, 'data-st="stake"')}</div>
    <p class="st-pays">Wins <b>${coins(payout(p.stake, cfg.multiplier, boostOf(st, l.week)))}</b> Coins back${boostOf(st, l.week) > 1 ? ` <em class="st-boostnote">${boostOf(st, l.week) === 2 ? 'double' : multText(boostOf(st, l.week))} this round</em>` : ''}</p>
    <div class="st-go"><button type="button" class="st-btn primary is-${p.side}" data-st="place"${st.busy || !canStake(cfg, bal, p.stake) ? ' disabled' : ''}>${st.busy ? 'Placing…' : `Stake ${coins(p.stake)}`}</button><button type="button" class="st-btn" data-st="cancel">Cancel</button></div>
  </div>`;
}

// The game predictors (FotMob's Predict and Stadium Live, in vLeague's look): every game of the round is a row with three big choices, Team A win, Draw or Team B win,
// each showing what it pays. Tap one to pick it (it lights up in that club's colour), set the stake with the pill, then Lock in. A placed pick locks the row.
export const RESULTS = ['home', 'draw', 'away'];
// What a result pays: the match's own price (from each side's chance of winning, db 0075), else the league's flat fallback.
const resultMult = (cfg, which, l) => Number(l?.[`mult_${which}`] ?? (which === 'draw' ? cfg.result_draw_mult ?? DEFAULTS.result_draw_mult : cfg.result_win_mult ?? DEFAULTS.result_win_mult));
// The chance is the site's win chance (db 0090, B-41), shown as whole percents that add up to 100 the same way the fixtures page does (js/percents.js).
export const chancePcts = l => (l?.p_home == null ? null : percents({ home: Number(l.p_home), draw: Number(l.p_draw), away: Number(l.p_away) }));
export const chanceText = pct => (pct == null ? '' : `${pct}% chance`);
export const multText = m => `${Number(m).toFixed(Number(m) < 10 ? 2 : 1).replace(/\.?0+$/, '')}×`;
export const resultLabel = (which, home, away) => (which === 'home' ? `${home} win` : which === 'away' ? `${away} win` : 'Draw');
function predictRow(l, st, o) {
  const cfg = st.cfg || DEFAULTS, bal = st.wallet?.coins ?? 0, mine = l.my_status != null && l.my_result != null;
  const rs = st.rs?.[l.line_id] || { pick: null, stake: defaultStakeFor(cfg, bal) };
  const locked = l.locks_at ? new Date(l.locks_at) <= Date.now() : false, closed = (st.cfg ? !st.cfg.betting_open : false) || locked, chosen = mine ? l.my_result : rs.pick;
  const hn = o.name(l.home), an = o.name(l.away), pcts = chancePcts(l), cup = cupOf(o, l);
  const choice = which => {
    const on = chosen === which, mult = (mine ? Number(l.my_mult) : resultMult(cfg, which, l)) * boostOf(st, l.week);
    const crest = which === 'home' ? o.crest(l.home, 40) : which === 'away' ? o.crest(l.away, 40) : `<span class="st-rr-draw" aria-hidden="true">=</span>`;
    return `<button type="button" class="st-rr is-${which}${on ? ' on' : ''}${chosen && !on ? ' off' : ''}" data-st="rpick" data-line="${l.line_id}" data-which="${which}" aria-pressed="${on}"${mine || closed ? ' disabled' : ''}>
      ${crest}<b>${esc(resultLabel(which, hn, an))}</b><span>${mine ? (on ? `pays ${multText(mult)}` : '') : `pays ${multText(mult)}`}</span>${!mine && pcts ? `<em>${chanceText(pcts[RESULTS.indexOf(which)])}</em>` : ''}</button>`;
  };
  const act = mine
    ? `<div class="st-pr-act is-mine"><p><b>Locked in: ${esc(resultLabel(l.my_result, hn, an))}</b> · ${coins(l.my_stake)} Coins<br>Pays <b>${coins(payout(l.my_stake, l.my_mult, boostOf(st, l.week)))}</b> if you are right</p>${locked ? '' : `<button type="button" class="st-link" data-st="take" data-line="${l.line_id}">Take back</button>`}</div>`
    : `<div class="st-pr-act"><button type="button" class="st-pr-stake" data-st="stakecycle" data-line="${l.line_id}" aria-label="Stake ${rs.stake} Coins, tap to change">${icon('coins')}<span>Stake</span><b>${coins(rs.stake)}</b></button>
        <button type="button" class="st-pr-go" data-st="placeresult" data-line="${l.line_id}"${st.busy || closed || !rs.pick || !canStake(cfg, bal, rs.stake) ? ' disabled' : ''}>${st.busy ? 'Placing…' : rs.pick ? `Lock in: ${esc(resultLabel(rs.pick, hn, an))}` : 'Pick a result'}</button></div>`;
  return `<li class="st-pr st-rrow${cup ? ' is-cup' : ''}${mine ? ' has-pick' : ''}" data-line-card="${l.line_id}" style="--cc:${colourOf(o, l.home)};--ca:${colourOf(o, l.away)}">
    <div class="st-pr-when"><b>${esc(kick(l.starts_at))}</b><em class="st-close" data-closes="${esc(l.locks_at || l.starts_at)}">${closesIn(l.locks_at || l.starts_at)}</em>${cupBadge(cup)}</div>
    <div class="st-rr-wrap"><span class="st-pr-hint${chosen ? ' is-set' : ''}">${chosen ? (mine ? 'Your pick' : 'You picked') : 'Tap a result to pick it'}</span>
      <div class="st-rrs" role="group" aria-label="${esc(hn)} v ${esc(an)}, result">${RESULTS.map(choice).join('')}</div></div>
    ${act}
  </li>`;
}
function predictSection(rows, st, o) {
  const weeks = [...rows.reduce((m, l) => m.set(l.week, [...(m.get(l.week) || []), l]), new Map()).entries()];
  const cfg = st.cfg || DEFAULTS;
  return weeks.map(([w, list]) => `<section class="lg-card st-predict" data-tour="lineup"><div class="lg-card-head"><h2>Game predictors</h2>${boostPill(boostOf(st, w))}<span class="st-lucount">${esc(roundName(o, w))} · ${list.length} game${list.length === 1 ? '' : 's'}</span></div>
    <p class="st-predict-lead">Who wins? Call every game. Each result pays by its chance: a favourite pays a little, a long shot pays a lot, and your payout is fixed when you lock in.</p>
    <ul class="st-prs">${list.map(l => predictRow(l, st, o)).join('')}</ul></section>`).join('');
}

// The leaderboard along the top: every club, and every fan who has made a pick (0135, shown as "Luke G." with their initials), richest first.
const initials = n => String(n || '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || 'F';
function boardStrip(b, o) {
  const list = b, fans = b.filter(r => r.fan).length, clubs = b.length - fans;
  const count = `${clubs} club${clubs === 1 ? '' : 's'}${fans ? `, ${fans} fan${fans === 1 ? '' : 's'}` : ''}`;
  return `<section class="lg-card st-boardstrip" data-tour="board"><div class="lg-card-head"><h2>Leaderboard</h2><span class="st-lucount">${count}</span></div>
    ${list.length ? `<ol class="st-bs">${list.map(r => `<li class="${r.mine ? 'me' : ''}${r.fan ? ' fan' : ''}"><i class="st-rank">${r.rank}</i>${r.fan ? `<span class="st-fanav" aria-hidden="true">${esc(initials(r.name))}</span>` : r.club ? o.crest(r.club, 28) : ''}<span class="st-bn"><b>${esc(r.name)}</b>${r.fan || r.settled ? `<em>${[r.fan && 'Fan', r.settled && `${r.won} of ${r.settled} right`].filter(Boolean).join(' · ')}</em>` : ''}</span><b class="st-bc">${coins(r.coins)}</b></li>`).join('')}</ol>`
      : '<p class="st-empty">Nobody is on the board yet.</p>'}</section>`;
}

// A round's stakes: a heading, then the cards in a grid whose columns fill every row.
function roundSection(rows, st, o) {
  const n = rows.length, vars = `--c-lg:${bestCols(n, 5)};--c-md:${bestCols(n, 3)};--c-sm:${bestCols(n, 2)}`;
  const lk = rows[0].locks_at, locked = lk ? new Date(lk) <= Date.now() : false;
  return `<section class="st-round"><div class="st-roundhead"><h2>${esc(roundName(o, rows[0].week))} stakes</h2>${boostPill(boostOf(st, rows[0].week))}<span>${n} stake${n === 1 ? '' : 's'}</span></div>
    ${boostOf(st, rows[0].week) > 1 ? `<p class="st-roundnote st-boostline">Every winning pick in ${esc(roundName(o, rows[0].week))} pays ${boostOf(st, rows[0].week) === 2 ? 'double' : `${multText(boostOf(st, rows[0].week))}`}: the amounts shown already include it.</p>` : ''}
    ${lk ? `<p class="st-roundnote">${locked ? 'Picks are locked: the round has started. Stakes settle as each game finishes.' : `Picks lock when the round’s first game starts: ${esc(kick(lk))}.`}</p>` : ''}
    <div class="st-grid" style="${vars}">${rows.map(l => stakeCard(l, st, o)).join('')}</div></section>`;
}

const RESULT = { won: 'Won', lost: 'Lost', void: 'Refunded', open: 'Open' };
function historyCard(h, o) {
  if (!h.length) return '';
  return `<section class="lg-card st-card" data-tour="history"><div class="lg-card-head"><h2>Your picks</h2></div>
    <ul class="st-list">${h.slice(0, 10).map(p => {
      const net = p.status === 'won' ? p.payout - p.stake : p.status === 'lost' ? -p.stake : 0;
      const title = p.kind === 'result' ? `${o.name(p.home)} v ${o.name(p.away)}` : p.kind === 'score' ? 'Score prediction' : p.player_name, what = p.kind === 'result' ? `${resultLabel(p.result, o.name(p.home), o.name(p.away))}${p.act_home != null ? ` · it finished ${p.act_home}–${p.act_away}` : ''}` : p.kind === 'score' ? `${p.pred_home}–${p.pred_away}${p.act_home != null ? ` · it finished ${p.act_home}–${p.act_away}` : ''}` : `${p.side === 'over' ? 'Over' : 'Under'} ${p.line} ${STAT[p.stat]?.[1] || p.stat}${p.actual != null ? ` · got ${Number(p.actual)}` : ''}`;
      return `<li><div class="st-hl"><b>${p.kind === 'player' ? plink(p.player_id, esc(title)) : esc(title)}</b><span>${esc(what)}</span></div>
        <div class="st-hr ${p.status}"><b>${RESULT[p.status]}</b><span>${p.status === 'open' ? `${coins(p.stake)} riding` : p.status === 'void' ? 'Stake back' : `${net > 0 ? '+' : net < 0 ? '−' : ''}${coins(Math.abs(net))}`}</span></div></li>`;
    }).join('')}</ul></section>`;
}

export function stakesView(st, o) {
  if (st.error && !st.wallet) return `<section class="lg-card st-card"><div class="lg-card-head"><h2>Stakes</h2></div><p class="st-empty">${esc(st.error)}</p></section>`;
  if (!st.wallet) return '<section class="lg-card st-card"><div class="lg-card-head"><h2>Stakes</h2></div><p class="st-empty">Opening your wallet…</p></section>';
  const open = st.slate.filter(l => l.my_status === 'open'), riding = open.reduce((s, l) => s + l.my_stake, 0);
  // One round at a time (B-52): lines open a week ahead, and with two rounds a week that let the next two rounds show at once. Show the round that is under
  // way or comes next (the one with the earliest game still on the slate); the following round appears once its games are all done.
  const cur = st.slate.reduce((a, l) => (!a || new Date(l.starts_at) < new Date(a.starts_at) ? l : a), null)?.week;
  const slate = st.slate.filter(l => l.week === cur);
  const cards = slate.filter(l => l.kind === 'player' || l.kind == null);
  const rounds = [...cards.reduce((m, l) => m.set(l.week, [...(m.get(l.week) || []), l]), new Map()).values()];
  const everyGame = slate.filter(l => l.kind === 'result');
  const closedNote = st.cfg && !st.cfg.betting_open ? '<p class="st-note" role="status">Stakes is closed for now. You can look, but picks are paused until the league opens it again.</p>' : '';
  const note = closedNote + (st.msg ? `<p class="st-note${st.msg.bad ? ' bad' : ''}" role="status">${esc(st.msg.text)}</p>` : '');
  return `<div class="st">
    <section class="lg-card st-wallet" data-tour="wallet">
      <div class="st-wl"><span class="st-eyebrow">${icon('coins')} Your Coins</span><b class="st-coins">${coins(st.wallet.coins)}</b>
        ${open.length ? `<span class="st-sub">${open.length} pick${open.length === 1 ? '' : 's'} riding · ${coins(riding)} Coins</span>` : ''}</div>
      <button type="button" class="st-btn" data-st="help">${icon('circle-help')}<span>How it works</span></button>
    </section>
    ${note}
    ${st.cfg && !st.cfg.show_board ? '' : boardStrip(st.board, o)}
    ${rounds.length ? rounds.map(g => roundSection(g, st, o)).join('')
      : `<section class="lg-card st-card"><div class="lg-card-head"><h2>Stakes</h2></div><p class="st-empty">${st.loading ? 'Loading the stakes…' : 'No stakes open yet. A round’s stakes appear once clubs have submitted their team sheets.'}</p></section>`}
    ${everyGame.length ? predictSection(everyGame, st, o) : ''}
    <div class="st-bottom">${historyCard(st.history, o)}</div>
  </div>`;
}

// ---------- the tour ----------
export const stepsFor = (cfg, hasScore = false) => [
  { target: '[data-tour="wallet"]', title: 'Your Coins', text: `You start with ${Number(cfg.start_coins).toLocaleString('en-AU')} Coins${cfg.daily_topup > 0 ? ` and get ${Number(cfg.daily_topup).toLocaleString('en-AU')} more each day` : ''}.` },
  { target: '.st-stake', title: 'A stake', text: 'Each card is one player in one match, and the big number is the league’s line for his stat: a keeper’s saves, a midfielder’s passes, a defender’s tackles, or a forward’s goals, shots or shots on target. Under it is his expected figure, worked out from every match he has played, preseason too. Tap his photo or name to see his stats.' },
  { target: '.st-stake .st-sides', title: 'Over or under', text: 'Think he’ll do more than the line? Tap blue OVER. Fewer? Tap red UNDER. Lines end in .5, so there is always a winner.', pick: true },
  ...(hasScore ? [{ target: '.st-predict', title: 'Game predictors', text: `Below the cards, every game has a predictor: who wins? Tap Team A win, Draw or Team B win, tap the Stake pill to change your stake, then Lock in. Each result shows its chance and what it pays: a strong favourite pays little, a long shot pays a lot.` }] : []),
  { target: '.st-sheet', title: 'Stake some Coins', text: `Choose how many Coins to put on it. Get it right and you get ${Number(cfg.multiplier)} times your stake back; get it wrong and the stake is gone. You can take a pick back until the round’s first game starts${cfg.lock_minutes > 0 ? ` (${cfg.lock_minutes} minutes before kick-off)` : ''}. Stakes appear a week before the round, and if a player does not play, your Coins come back.` },
  { target: '[data-tour="board"]', title: 'The leaderboard', text: 'Picks settle by themselves once the match is played. The richest clubs and fans sit at the top.' },
];
export const STEPS = stepsFor(DEFAULTS);

// ---------- the intro ----------
// A short moment when the tab opens: a coin drops in and spins, STAKES rises letter by letter, then the page's cards slide up. It fills the visible
// screen (not the whole page, which may be taller) while the numbers load behind it, so it never delays them. A tap, a key or Escape skips it; nothing plays for
// anyone who asked for reduced motion.
export const WORD = 'STAKES';
export const introHtml = () => `<div class="st-intro" aria-hidden="true"><div class="st-introin">
  <svg class="st-coin" viewBox="0 0 64 64"><defs><linearGradient id="st-cg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--blue-300)"/><stop offset="1" stop-color="var(--blue-700)"/></linearGradient></defs>
    <circle cx="32" cy="32" r="29" fill="url(#st-cg)"/><circle cx="32" cy="32" r="22.5" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="2" stroke-dasharray="3 3"/><text x="32" y="42" text-anchor="middle" class="st-coinmark">S</text><path class="st-glint" d="M10 52L52 8" /></svg>
  <div class="st-word">${[...WORD].map((ch, i) => `<span style="--i:${i}">${ch}</span>`).join('')}</div></div></div>`;
const reducedMotion = () => document.documentElement.classList.contains('lite');   // lite mode (B-33): no reveal animations
// Plays the intro over `root`; resolves when it is gone. `app` then gets the staggered rise of its cards for a moment.
function playIntro(root, app) {
  if (reducedMotion()) return Promise.resolve();
  return new Promise(done => {
    document.documentElement.classList.add('st-intro-open');   // the page waits behind, un-scrollable, for the two seconds
    root.insertAdjacentHTML('beforeend', introHtml());
    const el = root.querySelector('.st-intro');
    let over = false;
    const end = () => {
      if (over) return; over = true;
      removeEventListener('keydown', end, true);
      el.classList.add('is-out');
      app.querySelectorAll('.lg-card').forEach((c, i) => c.style.setProperty('--k', Math.min(i, 8)));
      app.classList.add('st-reveal');
      setTimeout(() => { el.remove(); document.documentElement.classList.remove('st-intro-open'); done(); }, 420);
      setTimeout(() => app.classList.remove('st-reveal'), 1700);
    };
    el.addEventListener('pointerdown', end);
    addEventListener('keydown', end, true);
    setTimeout(end, 2100);
  });
}

// ---------- the page ----------
export function mountStakes(root, o0) {
  const o = { ...o0 }, faces = new Map();
  // The players' portraits (js/portrait.js), read once; the cards show the club's crest until they are in.
  o.face = (id, code, px) => { const p = faces.get(String(id)); return p ? portrait(p, { code, ...(o0.club?.(code) || {}) }, px, true) : ''; };
  const st = { cfg: null, boost: {}, rs: {}, wallet: null, slate: [], board: [], history: [], picked: null, busy: false, msg: null, loading: true, error: '' };
  let gone = false, timer = 0, tick = 0, toured = false;
  root.innerHTML = '<div class="st-app"></div>';
  const app = root.querySelector('.st-app');
  const intro = playIntro(root, app);
  const draw = () => {
    if (gone) return;
    const y = scrollY, a = document.activeElement, was = a?.closest?.('.st') ? a.dataset : null;
    app.innerHTML = stakesView(st, o);
    if (was?.st) app.querySelector(`[data-st="${was.st}"]${was.line ? `[data-line="${was.line}"]` : ''}${was.side ? `[data-side="${was.side}"]` : ''}${was.n ? `[data-n="${was.n}"]` : ''}`)?.focus({ preventScroll: true });
    scrollTo(0, y);
  };
  const defaultStake = () => defaultStakeFor(st.cfg || DEFAULTS, st.wallet?.coins ?? 0);
  const resultOf = id => (st.rs[id] ||= { pick: null, stake: defaultStake() });
  const rpc = async (name, args) => { const { db } = await import('./auth.js');   // loaded when first used, so the pure builders above run in node
    const { data, error } = await (await db()).rpc(name, args); if (error) throw error; return data; };
  const say = (text, bad = false) => { st.msg = { text, bad }; };
  // The rounds that pay extra (db 0111); a failed read just shows the usual amounts.
  const loadBoosts = async () => { try { const { db } = await import('./auth.js'); const { data } = await (await db()).from('stakes_round_boost').select('week, factor');
    return Object.fromEntries((data || []).map(r => [r.week, Number(r.factor)])); } catch { return {}; } };
  const load = async (first = false) => {
    try {
      st.cfg = await rpc('stakes_config');   // the office's settings (Editor > Stakes)
      const w = (await rpc('stakes_wallet'))?.[0];
      const [slate, board, history] = await Promise.all([rpc('stakes_slate'), rpc('stakes_board'), rpc('stakes_history', { p_limit: 20 })]);
      st.boost = await loadBoosts();
      st.wallet = w; st.slate = slate || []; st.board = board || []; st.history = history || []; st.error = '';
      if (first && w?.bonus > 0) say(st.cfg && w.bonus === st.cfg.daily_topup ? `Daily top-up: +${w.bonus} Coins.` : `Topped up to ${coins(st.wallet.coins)} Coins so you can keep playing.`);
    } catch (e) { st.error = /not open yet/.test(e?.message || '') ? 'Stakes isn’t open yet. The league will switch it on soon.' : 'Stakes could not load. Check your connection and refresh.'; }
    st.loading = false; draw();
    if (first && !faces.size) import('./players-data.js').then(m => m.loadPlayers()).then(list => { list.forEach(p => faces.set(String(p.id), p)); draw(); }).catch(() => {});
    if (first && !toured && st.wallet && !tourSeen('stakes')) { toured = true; intro.then(() => setTimeout(() => !gone && tour(), 600)); }
  };
  const tour = () => startTour(stepsFor(st.cfg || DEFAULTS, st.slate.some(x => x.kind === 'result')), {
    key: 'stakes',
    before: step => { if (step.pick) { const l = st.slate.find(x => !x.my_side); if (l) { st.picked = { line: l.line_id, side: 'over', stake: defaultStake() }; draw(); } } else if (!step.target.includes('st-sheet') && !step.target.includes('sides')) { if (st.picked) { st.picked = null; draw(); } } },
  });

  root.addEventListener('click', async e => {
    const b = e.target.closest('[data-st]');
    if (!b || b.disabled) return;
    const act = b.dataset.st, line = Number(b.dataset.line);
    st.msg = null;
    if (act === 'stakecycle') { const rs = resultOf(line), chips = stakeChips(st.cfg || DEFAULTS, st.wallet?.coins ?? 0); if (chips.length) rs.stake = chips[(chips.indexOf(rs.stake) + 1) % chips.length]; draw(); return; }
    if (act === 'rpick') { const rs = resultOf(line); rs.pick = rs.pick === b.dataset.which ? null : b.dataset.which; draw(); return; }
    if (act === 'placeresult') {
      const rs = resultOf(line); if (!rs.pick) return; st.busy = true; draw();
      try { await rpc('stakes_place_result', { p_line: line, p_result: rs.pick, p_stake: rs.stake }); delete st.rs[line]; say(`Staked ${coins(rs.stake)} Coins.`); }
      catch (err) { say(err.message || 'That stake did not go through.', true); }
      st.busy = false; await load(); return;
    }
    if (act === 'side') {
      const same = st.picked?.line === line && st.picked.side === b.dataset.side;
      st.picked = same ? null : { line, side: b.dataset.side, stake: defaultStake() };
      draw(); return;
    }
    if (act === 'stake') { st.picked.stake = Number(b.dataset.n); draw(); return; }
    if (act === 'cancel') { st.picked = null; draw(); return; }
    if (act === 'place' && st.picked) {
      st.busy = true; draw();
      try {
        const { line: id, side, stake } = st.picked;
        await rpc('stakes_place', { p_line: id, p_side: side, p_stake: stake });
        st.picked = null; say(`Staked ${coins(stake)} Coins.`);
      } catch (err) { say(err.message || 'That stake did not go through.', true); }
      st.busy = false; await load(); return;
    }
    if (act === 'take') {
      try { await rpc('stakes_cancel', { p_line: line }); say('Pick taken back. Your Coins are returned.'); } catch (err) { say(err.message || 'That pick could not be taken back.', true); }
      await load();
    }
  });

  const refresh = () => { if (!document.hidden && !st.picked && !st.busy) load(); };
  timer = setInterval(refresh, 60000);
  tick = setInterval(() => root.querySelectorAll('[data-closes]').forEach(el => { el.textContent = lockLabel(el.dataset.closes); }), 30000);
  draw(); load(true);
  return { unmount() { gone = true; clearInterval(timer); clearInterval(tick); document.querySelector('.tour')?.remove(); document.documentElement.classList.remove('st-intro-open'); root.innerHTML = ''; } };
}
