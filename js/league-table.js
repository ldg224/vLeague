// The league table (WR-11 to WR-14), on Overview: rows worked out from the season's results, and the card that shows them.
// String builders and sums only (no page code), so the tests can run them without a browser:
//
//   tableRows(season, { filter, now, hidden })   rows in table order: { team, rank, p, w, d, l, gf, ga, gd, pts, form, next }
//   tableCard(rows, ctx, opts)                    the card: title, filter pills, the table, the zone key
//   shield(season, { now, hidden })               { winner } (club code) once every league match is played: the club top of the table wins the vLeague Shield (S-26); null while any is still to come
//                                                  or hidden by the viewer (so the winner is never given away)
//   FILTERS                                       [['all', 'All'], ['home', 'Home'], ['away', 'Away'], ['last5', 'Last 5']]
//   capPenalties(season)                          Map code -> { over, points } of the pending cap penalties (0092): from each club's wage bill now
//                                                  (season.wage_bills, else its players' values plus season.release_fees, 0096) against season.cap; empty once the office has applied them
//                                                  (a 'Cap penalty' adjustment stands), as the table then counts them in PTS
//
// Points adjustments (season.adjustments, from points_adjustments) count in PTS in the full season table (not the Home / Away / Last 5 views).
//
// Which results count: league matches that have finished, with no Test, exhibition or finals matches (as ladder() in
// dashboard-data.js). `hidden` is the set of fixture ids the viewer has chosen not to see yet (spoiler-free): they count as
// not played, so the table never gives a score away. Form is always the last five league results; the filter changes only the sums.
// ctx = { club(code) -> { name, short_name, colour }, crest(code, px) -> html, mine?: code }
import { status, kickoff, byKickoff } from './dashboard-data.js';
import { counts } from './scope.js';
import { penaltyPoints } from './office-model.js';

export const FILTERS = [['all', 'All'], ['home', 'Home'], ['away', 'Away'], ['last5', 'Last 5']];

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ESC[c]);

const FORM = 5;

// The zones follow the number of clubs: Finals is the top six (from season 1, 26 Nov 2026; fewer in a small league, always leaving room for last place),
// Wooden spoon is last place, and first place is marked as the vLeague Shield. Nothing else.
export function zonesFor(n) {
  const finals = Math.min(6, Math.max(0, n - 2));
  return { finals, spoon: n >= 2, shield: n >= 2 };   // the vLeague Shield is first place (S-26), which is also in the finals
}

export function capPenalties(season) {
  const out = new Map(), cap = Number(season?.cap?.cap);
  if (!season?.cap || !Number.isFinite(cap) || (season.adjustments || []).some(a => a.reason === 'Cap penalty')) return out;
  const bills = season.wage_bills || {};
  if (!season.wage_bills) {
    for (const p of season.players || []) if (p.team) bills[p.team] = (bills[p.team] || 0) + (Number(p.value) || 0);
    for (const [code, fee] of Object.entries(season.release_fees || {})) bills[code] = (bills[code] || 0) + (Number(fee) || 0);   // 0096
  }
  for (const [code, b] of Object.entries(bills)) { const points = penaltyPoints(b - cap); if (points) out.set(code, { over: b - cap, points }); }
  return out;
}

// scope: 'season' (the default) or 'preseason' (js/scope.js): which games the table is made from.
export function tableRows(season, { filter = 'all', now = new Date(), hidden = new Set(), scope = 'season' } = {}) {
  const pts = season.points || { win: 3, draw: 1, loss: 0 };
  const teams = season.teams.filter(t => !t.withdrawn);
  const rows = Object.fromEntries(teams.map(t => [t.code, { team: t, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, red: 0, yellow: 0, awayGf: 0, games: [], form: [], next: null }]));
  const played = season.fixtures.filter(f => counts(f, scope) && f.result && status(f, season, now) === 'ft' && !hidden.has(f.id)).sort(byKickoff);

  // Every club's games in order, as { home: bool, gf, ga }.
  for (const f of played) {
    const h = rows[f.home], a = rows[f.away];
    if (!h || !a) continue;
    h.games.push({ home: true, gf: f.result.home, ga: f.result.away });
    a.games.push({ home: false, gf: f.result.away, ga: f.result.home });
    for (const c of f.result.cards || []) {   // cards count against the club that took them (tie-breaks: fewest red, then fewest yellow)
      const r = rows[c.team || season.players?.find(p => String(p.id) === String(c.player))?.team];
      if (!r) continue;
      if (c.card === 'red' || c.card === 'second_yellow') r.red++; else if (c.card === 'yellow') r.yellow++;
    }
  }
  const outcome = g => (g.gf > g.ga ? 'W' : g.gf < g.ga ? 'L' : 'D');
  for (const r of Object.values(rows)) {
    r.form = r.games.slice(-FORM).map(outcome);
    const used = filter === 'home' ? r.games.filter(g => g.home) : filter === 'away' ? r.games.filter(g => !g.home) : filter === 'last5' ? r.games.slice(-FORM) : r.games;
    for (const g of used) {
      const o = outcome(g);
      r.p++; r.gf += g.gf; r.ga += g.ga;
      if (!g.home) r.awayGf += g.gf;
      r[o.toLowerCase()]++;
      r.pts += o === 'W' ? pts.win : o === 'D' ? pts.draw : pts.loss;
    }
    delete r.games;
  }
  if (filter === 'all' && scope === 'season') for (const a of season.adjustments || []) if (rows[a.team]) rows[a.team].pts += a.points;
  if (scope === 'season') for (const [code, x] of capPenalties(season)) if (rows[code]) rows[code].pen = x;   // pending: shown beside PTS, not counted

  // The next match for each club: its first league or finals match that isn't counted yet (not postponed, no Test or showcase games).
  const todo = season.fixtures.filter(f => !f.test && (scope === 'preseason' ? f.preseason : !f.exhibition) && !f.postponed && kickoff(f) && !(f.result && status(f, season, now) === 'ft' && !hidden.has(f.id))).sort(byKickoff);
  for (const f of todo) {
    if (rows[f.home] && !rows[f.home].next) rows[f.home].next = { code: f.away, home: true, ...(f.away ? {} : { words: f.away_label || 'To be decided' }) };   // a final's other side may not be known yet (1.57.0)
    if (rows[f.away] && !rows[f.away].next) rows[f.away].next = { code: f.home, home: false, ...(f.home ? {} : { words: f.home_label || 'To be decided' }) };
  }

  const list = Object.values(rows).map(r => ({ ...r, gd: r.gf - r.ga }));
  // Ladder order: points, goal difference, goals for, goals against (fewest), red cards (fewest), yellow cards (fewest), head to head among the clubs still level
  // (their points, then goal difference, then goals in the games between them), away goals (most), then name (the office's order, 24 Oct 2026).
  const level = (a, b) => b.pts - a.pts || b.gd - a.gd || b.gf - a.gf || a.ga - b.ga || a.red - b.red || a.yellow - b.yellow;
  list.sort((a, b) => level(a, b) || a.team.name.localeCompare(b.team.name));
  for (let i = 0; i < list.length;) {
    let j = i + 1;
    while (j < list.length && level(list[i], list[j]) === 0) j++;
    if (j - i > 1) {
      const group = list.slice(i, j), codes = new Set(group.map(r => r.team.code)), mini = Object.fromEntries(group.map(r => [r.team.code, { pts: 0, gf: 0, ga: 0 }]));
      for (const f of played) {
        if (!codes.has(f.home) || !codes.has(f.away)) continue;
        const h = mini[f.home], aw = mini[f.away], hg = f.result.home, ag = f.result.away;
        h.gf += hg; h.ga += ag; aw.gf += ag; aw.ga += hg;
        if (hg > ag) h.pts += pts.win; else if (hg < ag) aw.pts += pts.win; else { h.pts += pts.draw; aw.pts += pts.draw; }
      }
      group.sort((x, y) => { const m = mini[x.team.code], n = mini[y.team.code]; return n.pts - m.pts || (n.gf - n.ga) - (m.gf - m.ga) || n.gf - m.gf || y.awayGf - x.awayGf || x.team.name.localeCompare(y.team.name); });
      list.splice(i, group.length, ...group);
    }
    i = j;
  }
  list.forEach((r, i) => { r.rank = i + 1; });
  return list;
}

// The vLeague Shield (S-26): the club top of the table when the league matches (not the finals) are all played.
export function shield(season, { now = new Date(), hidden = new Set() } = {}) {
  const league = season.fixtures.filter(f => counts(f));
  if (!league.length || season.teams.filter(t => !t.withdrawn).length < 2) return null;
  const done = f => f.result && status(f, season, now) === 'ft' && !hidden.has(f.id);
  if (!league.every(done)) return null;
  const top = tableRows(season, { now, hidden })[0];
  return top ? { winner: top.team.code } : null;
}

// The wooden spoon: the club bottom of the table once the league matches are all played (same rule as the Shield).
export function woodenSpoon(season, { now = new Date(), hidden = new Set() } = {}) {
  const league = season.fixtures.filter(f => counts(f));
  if (!league.length || season.teams.filter(t => !t.withdrawn).length < 2) return null;
  const done = f => f.result && status(f, season, now) === 'ft' && !hidden.has(f.id);
  if (!league.every(done)) return null;
  const rows = tableRows(season, { now, hidden });
  const last = rows.at(-1);
  return last ? { winner: last.team.code } : null;
}

// ---------- the card ----------
const signed = n => (n > 0 ? `+${n}` : String(n));
const clubName = c => c?.short_name || c?.name || '';
const money = n => `$${Math.round(n).toLocaleString('en-AU')}`;
// A pending cap penalty beside PTS: grey, with what it is in its title (and for a screen reader).
const penMark = x => `<small class="tb-pen" title="Cap penalty: −${x.points} at the end of the regular season (${money(x.over)} over the cap)"><span aria-hidden="true">−${x.points}</span><span class="sr-only">, cap penalty of ${x.points} point${x.points === 1 ? '' : 's'} at the end of the regular season</span></small>`;

function chips(form) {
  if (!form.length) return '<span class="tb-none">–</span>';
  const label = { W: 'Won', D: 'Drew', L: 'Lost' };
  return `<span class="tb-form" role="img" aria-label="Last ${form.length}: ${form.map(o => label[o]).join(', ')}">${form.map((o, i) => `<abbr class="res-${o}${i === form.length - 1 ? ' is-latest' : ''}" title="${label[o]}">${o}</abbr>`).join('')}</span>`;
}

// opts: filter ('all' | 'home' | 'away' | 'last5'), filters (show the pills), hiddenCount (results the viewer hasn't opened yet).
// scopeBar: the Preseason | Season switch (js/preseason.js); pre: this is the preseason table (purple, and no Finals / Wooden spoon / Shield zones).
export function tableCard(rows, ctx, { filter = 'all', filters = true, hiddenCount = 0, title = 'Table', scopeBar = '', pre = false } = {}) {
  const zones = pre ? { finals: 0, spoon: false, shield: false } : zonesFor(rows.length);
  const pills = filters
    ? `<nav class="tb-pills sc-toggle" aria-label="Table filter">${FILTERS.map(([key, label]) => `<button type="button" data-tfilter="${key}"${key === filter ? ' aria-pressed="true"' : ' aria-pressed="false"'}>${esc(label)}</button>`).join('')}</nav>`
    : '';
  const anyPen = rows.some(r => r.pen);   // a pending penalty anywhere: every PTS cell keeps a slot for it, so the points stay in line
  const body = rows.map(r => {
    const club = ctx.club(r.team.code), zone = zones.shield && r.rank === 1 ? 'shield' : r.rank <= zones.finals ? 'finals' : zones.spoon && r.rank === rows.length ? 'spoon' : '';
    const opp = r.next?.code ? ctx.club(r.next.code) : null;
    const next = r.next?.words ? `<span class="tb-next" title="Next: ${r.next.home ? 'vs' : 'at'} ${esc(r.next.words)}"><span class="crest is-tbc" style="--s:22px" aria-hidden="true"></span></span>`
      : r.next ? `<span class="tb-next" title="Next: ${r.next.home ? 'vs' : 'at'} ${esc(opp?.name || r.next.code)}">${ctx.crest(r.next.code, 22)}</span>` : '<span class="tb-none">–</span>';
    return `<tr data-code="${esc(r.team.code)}"${ctx.mine === r.team.code ? ' class="is-mine"' : ''}${zone ?` data-zone="${zone}"` : ''}>`
      + `<td class="tb-pos">${r.rank}</td>`
      + `<th scope="row" class="tb-club"><a class="cl" href="team.html?c=${esc(r.team.code)}">${ctx.crest(r.team.code, 24)}<b class="tb-full">${esc(club?.name || r.team.name)}</b><b class="tb-short">${esc(clubName(club) || r.team.name)}</b></a></th>`
      + `<td>${r.p}</td><td class="t-wdl">${r.w}</td><td class="t-wdl">${r.d}</td><td class="t-wdl">${r.l}</td>`
      + `<td class="t-pm">${r.gf}-${r.ga}</td><td>${signed(r.gd)}</td><td class="tb-pts">${anyPen ? `<span class="tb-ptsn">${r.pts}</span>${r.pen ? penMark(r.pen) : '<small class="tb-pen"></small>'}` : r.pts}</td>`
      + `<td class="tb-formcell">${chips(r.form)}</td><td class="t-next">${next}</td></tr>`;
  }).join('');
  const pending = rows.some(r => r.pen)
    ? `<p class="tb-pennote"><span class="tb-pen" aria-hidden="true">−${rows.find(r => r.pen).pen.points}</span>Cap penalty: points a club over the wage cap loses, taken off at the end of the regular season</p>` : '';
  const key = rows.length && (zones.shield || zones.finals || zones.spoon)
    ? `<ul class="tb-key">${zones.shield ? '<li data-zone="shield">vLeague Shield</li>' : ''}${zones.finals ? '<li data-zone="finals">Finals</li>' : ''}${zones.spoon ? '<li data-zone="spoon">Wooden spoon</li>' : ''}</ul>`
    : '';
  const hid = hiddenCount
    ? `<p class="tb-hidden">${hiddenCount} result${hiddenCount === 1 ? '' : 's'} hidden, so the table leaves ${hiddenCount === 1 ? 'it' : 'them'} out. <button type="button" data-reveal-all>Show all</button></p>`
    : '';
  const empty = !rows.length ? '<div class="sc-empty"><b>No clubs yet</b><span>The table fills in as clubs join and matches are played.</span></div>' : '';
  const table = rows.length
    ? `<div class="tb-scroll"><table class="tb"><thead><tr><th class="tb-pos" scope="col"><abbr title="Position">#</abbr></th><th scope="col" class="tb-club">Club</th>`
      + `<th scope="col"><abbr title="Played">PL</abbr></th><th scope="col" class="t-wdl"><abbr title="Won">W</abbr></th><th scope="col" class="t-wdl"><abbr title="Drawn">D</abbr></th><th scope="col" class="t-wdl"><abbr title="Lost">L</abbr></th>`
      + `<th scope="col" class="t-pm"><abbr title="Goals for and against">+/-</abbr></th><th scope="col"><abbr title="Goal difference">GD</abbr></th><th scope="col"><abbr title="Points">PTS</abbr></th>`
      + `<th scope="col">Form</th><th scope="col" class="t-next">Next</th></tr></thead><tbody>${body}</tbody></table></div>`
    : empty;
  return `<section class="lg-card lg-table${pre ? ' is-pre' : ''}" aria-label="${esc(title)}"><div class="lg-card-head"><h2>${esc(title)}</h2>${scopeBar}</div>${pills}${hid}${table}${key}${pending}</section>`;
}

// ---------- the reshuffle (browser only) ----------
// When a filter changes the rows jump to their new places, as on FotMob: note where every row was (`rowTops` before the card is
// redrawn), then `reshuffle` slides each moved row from its old place to its new one. Cells move rather than the <tr> (Safari is
// unreliable with transforms on table rows), and a moving row is painted over the ones it passes..
export const rowTops = card => new Map([...card.querySelectorAll('tbody tr[data-code]')].map(tr => [tr.dataset.code, tr.getBoundingClientRect().top]));

export function reshuffle(card, before) {
  if (!before?.size) return;
  for (const tr of card.querySelectorAll('tbody tr[data-code]')) {
    const from = before.get(tr.dataset.code), dy = from == null ? 0 : from - tr.getBoundingClientRect().top;
    if (Math.abs(dy) < 2) continue;
    const mine = tr.classList.contains('is-mine');
    for (const cell of tr.children) {
      cell.style.position = 'relative'; cell.style.zIndex = '1';
      if (!mine) cell.style.backgroundColor = 'var(--surface)';
      const a = cell.animate([{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0)' }], { duration: 650, easing: 'cubic-bezier(.22,.61,.36,1)' });
      a.onfinish = a.oncancel = () => { cell.style.position = cell.style.zIndex = cell.style.backgroundColor = ''; };
    }
  }
}
