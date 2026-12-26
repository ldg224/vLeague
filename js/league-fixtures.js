// The Fixtures tab (WR-15 to WR-17): every match of the season in one list, three ways to look at it.
// String builders and date sums only (no page code), so the tests can run them without a browser:
//
//   fixturesView(season, ctx, { mode, arg })    the whole tab: the three mode pills, the header and the rows
//     mode 'round' arg = a round (week) number (default view; default: the current round)
//     mode 'date'  arg = a YYYY-MM-DD inside the week to show (default: this week, else the nearest week with matches)
//     mode 'team'  arg = a club code (default: your own club, else the first)
//   fixturesAddress(mode, arg)                  '#fixtures/round/8', '#fixtures/round/P1', '#fixtures/round/SF' (the round code; '#fixtures' for the current round)
//   parseSub(sub)                               'date/2026-10-12' -> { mode: 'date', arg: '2026-10-12' }; '' -> By round
//
// ctx = { club(code) -> { name, short_name, colour }, crest(code, px) -> html, mine?: code, hidden: Set of fixture ids whose score
//         the viewer hasn't opened (spoiler-free), now: Date, time(date) -> '7:30 pm',
//         chance?(fx) -> { h, d, a } win chance in whole percents, venue?(code) -> the club's ground }
// Look (user, 11 Oct 2026, after the first version read as bland and left the wide screen empty): a row is a little match ticket. Each side
// has its club colour as a slim edge, the score sits in a plate with the winner in full strength, a match still to play carries a slim
// win-chance bar, and a wide screen also gets the ground. A row is a link to the match page. Test matches never show. A hidden score shows a dash and nothing is given away
// (no red cards, no result letters, no winner); opening the match reveals it.
import { groundOf } from './ground.js';
import { tag } from './preseason.js';
import { showOrder, groupFriendlies, FRIENDLIES } from './roster.js';
import { status, kickoff, shownScore, liveTag, liveState, byKickoff, matchUrl, activeWeek, sideText, varPending, VAR_CHIP } from './dashboard-data.js';
import { addDays, mondayOf } from './roster.js';
import { accentFor, isHex } from './club-colour.js';
import { cupTag, activeCup, EMBLEM } from './summer-cup.js';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ESC[c]);
const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${d}"/></svg>`;
const PREV = svg('m15 6-6 6 6 6'), NEXT = svg('m9 6 6 6-6 6');

// By round is the default view, so its bare address is just #fixtures.
export const fixturesAddress = (mode, arg) => `#fixtures${mode === 'round' && (arg == null || arg === '') ? '' : `/${mode || 'round'}${arg != null && arg !== '' ? `/${arg}` : ''}`}`;
export function parseSub(sub = '') {
  const [mode, ...rest] = String(sub).split('/');
  return { mode: ['date', 'team', 'test', 'cup'].includes(mode) ? mode : 'round', arg: rest.join('/') || null };
}

// ---------- dates ----------
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const noon = s => new Date(`${s}T12:00:00`);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function dayLabel(date, today) {
  const n = Math.round((noon(date) - noon(today)) / 86400000);
  return { 0: 'Today', 1: 'Tomorrow', [-1]: 'Yesterday' }[n] || noon(date).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' });
}
export function rangeLabel(from, to) {
  const a = noon(from), b = noon(to);
  return a.getMonth() === b.getMonth() ? `${a.getDate()} – ${b.getDate()} ${MONTHS[b.getMonth()]}` : `${a.getDate()} ${MONTHS[a.getMonth()]} – ${b.getDate()} ${MONTHS[b.getMonth()]}`;
}
export const weekOfDate = date => { const from = mondayOf(date); return { from, to: addDays(from, 6) }; };

const shown = season => season.fixtures.filter(f => !f.test).sort(byKickoff);
const dated = list => list.filter(f => f.date);

// The week to open on: this week if it has matches, else the next week with matches, else the last one.
export function defaultDate(season, now) {
  const today = ymd(now), list = dated(shown(season));
  if (!list.length) return today;
  const { from, to } = weekOfDate(today);
  if (list.some(f => f.date >= from && f.date <= to)) return today;
  return (list.find(f => f.date > to) || list[list.length - 1]).date;
}

// ---------- colours ----------
// Each side's club colour in both themes (lifted or deepened so it reads, like the stat cards); the page picks the one for its theme.
const hues = (ctx, fx) => ['home', 'away'].map(side => {
  const c = ctx.club(fx[side])?.colour, ok = isHex(c), k = side === 'home' ? 'h' : 'a';
  return `--${k}l:${ok ? accentFor(c, 'light') : '#8a8a8a'};--${k}d:${ok ? accentFor(c, 'dark') : '#8a8a8a'}`;
}).join(';');

const bar = p => `<i class="ch" style="flex:${Math.max(p.h, 1)}"></i><i class="cd" style="flex:${Math.max(p.d, 1)}"></i><i class="ca" style="flex:${Math.max(p.a, 1)}"></i>`;
const chanceBar = p => (p
  ? `<span class="fx-chance" role="img" aria-label="Win chance: home ${p.h} percent, draw ${p.d} percent, away ${p.a} percent" title="Win chance: ${p.h}% · ${p.d}% · ${p.a}%">${bar(p)}</span><span class="fx-pcts" aria-hidden="true"><b class="ph">${p.h}%</b><b class="pd">${p.d}%</b><b class="pa">${p.a}%</b></span>`
  : '');

// ---------- one match row ----------
const redCount = (fx, code) => (fx.result?.cards || []).filter(c => c.team === code && (c.card === 'red' || c.card === 'second_yellow')).length;
const outcome = (fx, code) => {
  const mine = fx.home === code ? fx.result.home : fx.result.away, theirs = fx.home === code ? fx.result.away : fx.result.home;
  return mine > theirs ? 'W' : mine < theirs ? 'L' : 'D';
};

function team(fx, side, ctx, live, hid, edge, st) {
  const code = fx[side];
  if (!code) {   // not decided yet: the office's words ("Winner Game 1") and a blank badge (1.57.0)
    const words = `<span class="fx-name is-tbc"><b class="fx-full">${esc(sideText(fx, side))}</b><b class="fx-short">${esc(sideText(fx, side))}</b></span>`;
    return side === 'home' ? `<span class="fx-team is-home is-tbc">${words}${TBC_CREST}</span>` : `<span class="fx-team is-away is-tbc">${TBC_CREST}${words}</span>`;
  }
  const club = ctx.club(code);
  const reds = hid ? 0 : live ? live.reds[side] : st === 'ft' ? redCount(fx, code) : 0;   // only a finished match: a match simulated ahead of time must show nothing before kick-off
  const marks = reds ? `<span class="fx-reds" aria-label="${reds === 1 ? 'Sent off' : `${reds} sent off`}">${'<i></i>'.repeat(Math.min(reds, 3))}</span>` : '';
  const name = `<span class="fx-name${ctx.mine === code ? ' is-mine' : ''}"><b class="fx-full">${esc(club?.name || code)}</b><b class="fx-short">${esc(club?.short_name || club?.name || code)}</b></span>`;
  const crest = ctx.crest(code, 40);
  return side === 'home' ? `<span class="fx-team is-home${edge}">${name}${marks}${crest}</span>` : `<span class="fx-team is-away${edge}">${crest}${marks}${name}</span>`;
}

// The club's name in huge hollow capitals behind its half of the row (decoration only; the real name is in the foreground). A phone gets the club's
// code instead, which is short enough to show whole.
// A side with no club yet (1.57.0): the office's words, and a blank dashed badge where the crest goes.
const TBC_CREST = '<span class="crest is-tbc" style="--s:40px" aria-hidden="true"></span>';

const ghost = (code, side, ctx) => {
  if (!code) return `<span class="fx-ghost is-${side}" aria-hidden="true"></span>`;
  const club = ctx.club(code);
  return `<span class="fx-ghost is-${side}" aria-hidden="true"><b class="fx-full">${esc(club?.name || code)}</b><b class="fx-short">${esc(club?.short_name || club?.name || code)}</b><b class="fx-code">${esc(code)}</b></span>`;
};

// opts.forTeam: a club code, to show that club's result letter (W, D, L) at the row's end.
export function rowHtml(fx, season, ctx, opts = {}) {
  const { now } = ctx, st = status(fx, season, now), k = kickoff(fx), hid = ctx.hidden?.has(fx.id) && (st === 'live' || st === 'ft');
  const live = st === 'live' && !hid ? liveState(fx, season, now) : null;
  const tag = st === 'live' ? `<span class="fx-tag is-live">${hid ? 'LIVE' : liveTag(fx, season, now)}</span>`
    : st === 'ft' ? `<span class="fx-tag"${fx.result?.pens && !hid ? ` title="${fx.result.pens.home}-${fx.result.pens.away} on penalties"` : ''}>${hid ? 'FT' : fx.result?.pens ? 'Pens' : fx.result?.extra_time ? 'AET' : 'FT'}</span>`
      : st === 'postponed' ? '<span class="fx-tag is-off" title="Postponed">PPD</span>'
        : st === 'awaiting' ? '<span class="fx-tag">Soon</span>' : '<span class="fx-tag"></span>';
  let mid = '', edge = ['', ''];
  if (st === 'live' || st === 'ft') {
    const sc = hid ? null : shownScore(fx, season, now);
    if (sc) {
      const lead = sc.home > sc.away ? 'home' : sc.home < sc.away ? 'away' : st === 'ft' && fx.result.pens ? (fx.result.pens.winner === fx.home ? 'home' : 'away') : '';   // S-52: level, the shootout winner
      mid = `<strong class="fx-score${st === 'live' ? ' is-live' : ''}"><b${lead === 'home' ? ' class="is-lead"' : ''}>${sc.home}</b><i>–</i><b${lead === 'away' ? ' class="is-lead"' : ''}>${sc.away}</b>${st === 'live' && varPending(fx, season, now) ? VAR_CHIP : ''}</strong>`;
      if (st === 'ft' && lead) edge = lead === 'home' ? [' is-win', ' is-loss'] : [' is-loss', ' is-win'];   // the winner's name stands out, the loser's steps back
    } else {
      mid = '<strong class="fx-score is-hidden" aria-label="Score hidden"><b>–</b><i>·</i><b>–</b></strong>';
    }
  } else {
    mid = `<strong class="fx-ko">${k ? esc(ctx.time(k)) : st === 'postponed' ? '–' : 'TBA'}</strong>${st !== 'postponed' && fx.home && fx.away ? chanceBar(ctx.chance?.(fx)) : ''}`;
  }
  if (opts.forTeam && fx.date) mid = `<span class="fx-date">${esc(noon(fx.date).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' }))}</span>${mid}`;   // by team, rows aren't under a day heading, so each shows its own date
  mid += cupTag(fx, season);   // a Summer Cup match says so under the time or score (S-51)
  if (fx.name) mid += `<span class="fx-mname">${esc(fx.name)}</span>`;   // the office's name for the match ("Game 1", 1.57.0)
  let res = '';
  if (opts.forTeam) {
    res = st === 'ft' && !hid ? `<abbr class="fx-res res-${outcome(fx, opts.forTeam)}" title="${{ W: 'Won', D: 'Drew', L: 'Lost' }[outcome(fx, opts.forTeam)]}">${outcome(fx, opts.forTeam)}</abbr>` : '<span class="fx-res"></span>';
  }
  const home = fx.home ? ctx.club(fx.home)?.name || fx.home : sideText(fx, 'home'), away = fx.away ? ctx.club(fx.away)?.name || fx.away : sideText(fx, 'away');
  const label = `${fx.name ? `${fx.name}: ` : ''}${home} against ${away}`;
  const mine = ctx.mine && (fx.home === ctx.mine || fx.away === ctx.mine);
  const ground = groundOf(fx, code => ctx.venue?.(code));
  return `<li class="fx-row is-${st}${fx.preseason ? ' ps-row' : ''}${fx.cup ? ' is-cup' : ''}${mine ? ' has-mine' : ''}${opts.forTeam ? ' with-res' : ''}" style="${hues(ctx, fx)}"><a href="${esc(matchUrl(fx))}" aria-label="${esc(label)}">${ghost(fx.home, 'home', ctx)}${ghost(fx.away, 'away', ctx)}${tag}${team(fx, 'home', ctx, live, hid, edge[0], st)}<span class="fx-mid">${mid}</span>${team(fx, 'away', ctx, live, hid, edge[1], st)}<span class="fx-venue">${ground ? esc(ground) : ''}</span>${res}</a></li>`;
}

// ---------- groups ----------
const count = n => `${n} ${n === 1 ? 'match' : 'matches'}`;

function dayGroups(list, season, ctx, opts) {
  const today = ymd(ctx.now), out = [];
  for (const date of [...new Set(list.map(f => f.date || ''))]) {
    const rows = list.filter(f => (f.date || '') === date);
    out.push(`<li class="fx-day"><h3>${date ? esc(dayLabel(date, today)) : 'Date to be confirmed'}</h3><span>${count(rows.length)}</span></li>${rows.map(f => rowHtml(f, season, ctx, opts)).join('')}`);
  }
  return out.join('');
}

const arrows = (title, prevHref, nextHref, what) => `<div class="fx-head"><${prevHref ? `a href="${esc(prevHref)}" data-fxgo` : 'span aria-disabled="true"'} class="fx-arrow" aria-label="Previous ${what}">${PREV}</${prevHref ? 'a' : 'span'}>`
  + `<b class="fx-title">${title}</b><${nextHref ? `a href="${esc(nextHref)}" data-fxgo` : 'span aria-disabled="true"'} class="fx-arrow" aria-label="Next ${what}">${NEXT}</${nextHref ? 'a' : 'span'}></div>`;

const none = (head, line) => `<div class="sc-empty"><b>${esc(head)}</b><span>${esc(line)}</span></div>`;

// ---------- the three views ----------
export function byDate(season, ctx, arg) {
  const list = dated(shown(season)), date = /^\d{4}-\d{2}-\d{2}$/.test(arg || '') ? arg : defaultDate(season, ctx.now), { from, to } = weekOfDate(date);
  const here = list.filter(f => f.date >= from && f.date <= to), undated = shown(season).filter(f => !f.date);
  const prev = list.some(f => f.date < from) ? fixturesAddress('date', addDays(from, -7)) : '', next = list.some(f => f.date > to) ? fixturesAddress('date', addDays(from, 7)) : '';
  const lastWeek = list.length ? weekOfDate(list[list.length - 1].date).from : from;
  const rows = [...here, ...(from === lastWeek ? undated : [])];   // matches with no date yet wait at the end of the last week
  const rest = !rows.length ? none('No matches this week', prev || next ? 'Use the arrows to find the nearest week with matches.' : 'Fixtures appear here once the office has set them.') : '';
  const body = dayGroups(rows, season, ctx, {});
  return `${arrows(esc(rangeLabel(from, to)), prev, next, 'week')}${rest}<ul class="fx-list">${body}</ul>`;
}

function weekOrder(season) {
  const list = season.fixtures.filter(f => !f.test && f.week != null), friendly = new Set(list.filter(f => f.friendly).map(f => f.week));
  const first = w => Math.min(...list.filter(f => f.week === w && kickoff(f)).map(f => +kickoff(f)));   // Infinity without a date
  return { friendly, weeks: showOrder([...new Set(list.map(f => f.week))].sort((x, y) => x - y), w => friendly.has(w), first) };
}

// Every round, in order: { week, weeks (all it covers: several for the friendlies, which are one round here), code, label, pre, friendly }
export function rounds(season) {
  const { weeks, friendly } = weekOrder(season);
  // `code` goes in the address (#fixtures/round/P1, /round/1, /round/SF): the round code, or w<week> for a round without one
  // two rounds can share a code (the Summer Cup's semi-finals and the league's are both SF): the league's keeps it, any other goes by w<week>, so every round can be reached
  const raw = w => season.rounds?.[w]?.code, isCup = w => season.fixtures.filter(f => f.week === w && !f.test).every(f => f.cup && f.stage);
  const owner = new Map();
  for (const w of [...weeks.filter(w => !isCup(w)), ...weeks.filter(isCup)]) if (raw(w) && !owner.has(String(raw(w)).toLowerCase())) owner.set(String(raw(w)).toLowerCase(), w);
  const codeOf = w => { const c = raw(w); return c && owner.get(String(c).toLowerCase()) === w ? String(c) : `w${w}`; };
  let groups = 0;
  return groupFriendlies(weeks, w => friendly.has(w)).map(ws => {
    const w = ws[0];
    if (friendly.has(w)) return { week: w, weeks: ws, code: groups++ ? `w${w}` : 'friendlies', label: FRIENDLIES, pre: false, friendly: true };
    return { week: w, weeks: ws, code: codeOf(w), label: season.fixtures.find(f => f.week === w && f.round)?.round || `Round ${w}`, pre: season.fixtures.some(f => f.week === w && f.preseason) };
  });
}
const covers = week => r => r.weeks.includes(week);

export function byRound(season, ctx, arg) {
  const list = rounds(season);
  if (!list.length) return none('No fixtures yet', 'Rounds appear here once the office has set the fixtures.');
  // the address names a round by its code (P1, 7, SF); w<week> for a round without one
  const a = String(arg ?? '').toLowerCase(), byCode = list.find(r => r.code.toLowerCase() === a);
  const want = byCode ? byCode.week : /^w\d+$/.test(a) ? Number(a.slice(1)) : NaN, current = activeWeek(season, ctx.now);
  const i = Math.max(0, list.findIndex(covers(list.some(covers(want)) ? want : current)));
  const r = list[i], fixtures = season.fixtures.filter(f => r.weeks.includes(f.week) && !f.test).sort(byKickoff);
  return `${arrows(esc(r.label) + (r.pre ? tag : ''), i > 0 ? fixturesAddress('round', list[i - 1].code) : '', i < list.length - 1 ? fixturesAddress('round', list[i + 1].code) : '', 'round')}<ul class="fx-list">${dayGroups(fixtures, season, ctx, {})}</ul>`;
}

export function byTeam(season, ctx, arg) {
  const teams = season.teams.filter(t => !t.withdrawn), code = teams.some(t => t.code === arg) ? arg : teams.some(t => t.code === ctx.mine) ? ctx.mine : teams[0]?.code;
  if (!code) return none('No clubs yet', 'Clubs appear here once they have joined.');
  const strip = `<nav class="fx-clubs" aria-label="Club">${teams.map(t => `<a href="${fixturesAddress('team', t.code)}" data-fxgo${t.code === code ? ' aria-current="true"' : ''} title="${esc(t.name)}" aria-label="${esc(t.name)}">${ctx.crest(t.code, 36)}</a>`).join('')}</nav>`;
  const fixtures = shown(season).filter(f => f.home === code || f.away === code);
  const groups = [], labelOf = f => (f.friendly ? FRIENDLIES : f.round || `Round ${f.week}`);
  for (const label of [...new Set(fixtures.map(labelOf))]) {
    const rows = fixtures.filter(f => labelOf(f) === label);
    groups.push(`<li class="fx-day"><h3>${esc(label)}${rows.some(f => f.preseason) ? tag : ''}</h3><span>${count(rows.length)}</span></li>${rows.map(f => rowHtml(f, season, ctx, { forTeam: code })).join('')}`);
  }
  const club = ctx.club(code);
  return `${strip}<div class="fx-head is-team"><b class="fx-title">${esc(club?.name || code)}</b></div>${fixtures.length ? `<ul class="fx-list">${groups.join('')}</ul>` : none('No matches yet', 'This club has no fixtures so far.')}`;
}

// Test matches (the office's practice matches, week 99) never show in the three views above; this one lists them, newest first, behind the yellow
// "Test matches" pill at the right of the view pills. The pill only exists while at least one test match does.
export function byTest(season, ctx) {
  const list = season.fixtures.filter(f => f.test).sort((a, b) => byKickoff(b, a));
  if (!list.length) return none('No test matches', 'Test matches the office plays appear here.');
  return `<div class="fx-head is-team"><b class="fx-title">Test matches</b></div><ul class="fx-list">${dayGroups(list, season, ctx, {})}</ul>`;
}

// The Summer Cup (S-51): every cup match, round by round, behind the "Summer Cup" pill (shown while a cup has groups).
export function byCup(season, ctx) {
  const cup = activeCup(season);
  if (!cup) return none('No cup this season', 'Cup matches appear here once the office sets up a cup.');
  const list = shown(season).filter(f => f.cup === cup.key);
  return `<div class="fx-head is-team is-cup"><b class="fx-title"><img src="${EMBLEM}" alt="" width="22" height="22">${esc(cup.name)}</b></div>${list.length ? `<ul class="fx-list">${dayGroups(list, season, ctx, {})}</ul>` : none('No cup matches yet', 'Cup matches appear here once the office has picked them.')}`;
}

// ---------- the Overview widget (WR-20) ----------
// "This round": the same rows as Fixtures for one round, with arrows that step through the rounds without leaving Overview
// (buttons with data-wround, not links, so the address stays #overview). `week` is a round number; default: the current round.
export function roundWidget(season, ctx, week = null) {
  const list = season ? rounds(season) : [];
  if (!list.length) return `<section class="lg-card fx-card fx-widget" aria-label="This round"><div class="lg-card-head"><h2>This round</h2></div>${none('No fixtures yet', 'Rounds appear here once the office has set the fixtures.')}</section>`;
  const i = Math.max(0, list.findIndex(covers(list.some(covers(week)) ? week : activeWeek(season, ctx.now)))), r = list[i];
  const step = (to, icon, what) => (to ? `<button type="button" class="fx-arrow" data-wround="${to.week}" aria-label="${what} round">${icon}</button>` : `<span class="fx-arrow" aria-disabled="true" aria-label="${what} round">${icon}</span>`);
  const fixtures = season.fixtures.filter(f => r.weeks.includes(f.week) && !f.test).sort(byKickoff);
  return `<section class="lg-card fx-card fx-widget" aria-label="This round"><div class="fx-head">${step(list[i - 1], PREV, 'Previous')}<b class="fx-title">${esc(r.label)}${r.pre ? tag : ''}</b>${step(list[i + 1], NEXT, 'Next')}</div>`
    + `<ul class="fx-list">${dayGroups(fixtures, season, ctx, {})}</ul></section>`;
}

// ---------- the tab ----------
export const MODES = [['round', 'By round'], ['date', 'By date'], ['team', 'By team']];

export function fixturesView(season, ctx, { mode = 'round', arg = null } = {}, { title = 'Fixtures', scopeBar = '' } = {}) {
  if (!season || !season.fixtures.length) {
    return `<section class="lg-card fx-card"><div class="lg-card-head"><h2>Fixtures</h2></div>${none('No fixtures yet', 'Matches appear here once the office has set the fixtures.')}</section>`;
  }
  const hiddenCount = [...(ctx.hidden || [])].length;
  const hasTests = season.fixtures.some(f => f.test);
  const pills = `<nav class="fx-modes sc-toggle" aria-label="Fixtures view">${MODES.map(([key, label]) => `<a href="${fixturesAddress(key)}" data-fxgo${key === mode ? ' aria-current="true"' : ''}>${label}</a>`).join('')}`
    + `${activeCup(season) ? `<a class="fx-cupmode" href="${fixturesAddress('cup')}" data-fxgo${mode === 'cup' ? ' aria-current="true"' : ''}><img src="${EMBLEM}" alt="" width="16" height="16">Summer Cup</a>` : ''}`
    + `${hasTests ? `<a class="fx-test" href="${fixturesAddress('test')}" data-fxgo${mode === 'test' ? ' aria-current="true"' : ''}>Test matches</a>` : ''}</nav>`;
  const hid = hiddenCount ? `<p class="tb-hidden">${hiddenCount} result${hiddenCount === 1 ? '' : 's'} hidden. <button type="button" data-reveal-all>Show all</button></p>` : '';
  const body = (mode === 'round' ? byRound : mode === 'team' ? byTeam : mode === 'test' && hasTests ? byTest : mode === 'cup' ? byCup : byDate)(season, ctx, arg);
  return `<section class="lg-card fx-card" aria-label="${esc(title)}"><div class="lg-card-head"><h2>${esc(title)}</h2>${scopeBar}</div>${pills}${hid}${body}</section>`;
}
