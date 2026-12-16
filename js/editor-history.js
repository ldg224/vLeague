// Editor -> History: the league's seasons and trophies, for history.html, the Seasons tab and the team pages' trophy cabinets.
// Rebuilt again 1.55.0 (the user, 3 Dec 2026: "still broken, and makes no sense in terms of work flows"):
//   This season      the season being played (frame.js SEASONS), always open. Its trophies fill in from the results as each is decided
//                    (history_competitions.source, 0114: the Grand Final, top or bottom of the table, a cup final; js/history-edit.js),
//                    the office checks them and saves. Saving creates its History record the first time.
//   Past seasons     one row per season, newest first, that opens into a form listing only the trophies that season had ("Add a trophy").
//   League names     the names the league has played under: fix a spelling in place, or start a new name after a rebrand.
//   Trophies         names, pictures, order, and where each one's winner comes from.
//   Teams that have left   name, code, manager, logo.
// Nothing in a season form or a list is written until its Save button is pressed; the message for it sits beside that button.
// Pictures, moves, deletes and the "Add" forms act straight away. Drafts outlive a tab switch (module state).
import { trophyUrl } from './history-data.js';
import { uploadTrophy } from './trophy.js';
import { crestUrl } from './member.js';
import { icon } from './icons.js';
import { SEASONS } from './frame.js';
import { SOURCES, single, placesOf, key, suggest, draftOf, changes } from './history-edit.js';

export const historyView = () => '<h1>History</h1><div id="hi-root"><p class="quiet">Loading…</p></div>';

const drafts = {}, base = {};   // season forms: 'now', a past season's id, or 'new'
const notes = {};               // the last message for each Save bar: { text, bad }
let open = null;                // the past season whose form is open
const isDirty = k => drafts[k] !== undefined && JSON.stringify(drafts[k]) !== base[k];
let anyDirty = () => false;
addEventListener('beforeunload', e => { if (anyDirty()) e.preventDefault(); });

export async function mountHistory(ctx) {
  const root = document.getElementById('hi-root');
  if (!root) return;
  const { esc, explain } = ctx;
  const client = await ctx.db();
  const label = (SEASONS.find(s => s.live) || SEASONS.at(-1))?.label || 'Season 1';
  const clubs = [...ctx.clubs].sort((a, b) => a.name.localeCompare(b.name));
  let comps, seasons, past, awards, leagues;
  let addingTeam = null;   // { k, comp, place }: the picker that asked for a team that's left

  const fetchAll = () => Promise.all([
    client.from('history_competitions').select('*').order('sort').order('id'),
    client.from('history_seasons').select('*').order('sort', { ascending: false }).order('id', { ascending: false }),
    client.from('history_past_teams').select('*').order('name'),
    client.from('history_awards').select('*'),
    client.from('history_leagues').select('*').order('sort').order('id'),
  ]);
  async function reload() {
    const r = await fetchAll(), bad = r.find(x => x.error);
    if (bad) throw new Error(explain(bad.error));
    [comps, seasons, past, awards, leagues] = r.map(x => x.data || []);
  }
  try { await reload(); } catch (e) { root.innerHTML = `<p class="empty">History didn’t load. ${esc(e.message)}</p>`; return; }

  // ---------------------------------------------------------------- helpers
  const t = s => String(s || '').trim().replace(/\s+/g, ' ');
  const H = () => ({ comps, awards });
  const newest = () => leagues.at(-1);
  const leagueOf = s => leagues.find(l => l.id === s.league) || newest();
  const record = () => seasons.find(s => s.name === label && leagueOf(s) === newest());
  const pastSeasons = () => seasons.filter(s => s !== record());
  const recOf = k => (k === 'now' ? record() : k === 'new' ? null : seasons.find(s => s.id === Number(k)));
  const club = code => clubs.find(c => c.code === code);
  const teamOf = v => (!v ? null : v.startsWith('c:') ? club(v.slice(2)) : past.find(p => p.id === Number(v.slice(2))));
  const nameOf = v => teamOf(v)?.name || '';
  const badge = (team, size = 'm') => {
    if (!team) return `<span class="hi-badge ${size} none" aria-hidden="true"></span>`;
    const path = team.crest_path ? (past.includes(team) ? trophyUrl(team.crest_path) : crestUrl(team.crest_path)) : '';
    return path ? `<img class="hi-badge ${size}" src="${esc(path)}" alt="" loading="lazy">` : `<span class="hi-badge ${size}" aria-hidden="true">${esc(team.code || team.name.slice(0, 2).toUpperCase())}</span>`;
  };
  const pic = (path, cls = '') => (path ? `<img class="hi-pic ${cls}" src="${esc(trophyUrl(path))}" alt="">` : `<span class="hi-pic none ${cls}" aria-hidden="true">${icon('trophy')}</span>`);
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const fail = r => (r.error ? explain(r.error) : null);
  anyDirty = () => Object.keys(drafts).some(isDirty) || ['leagues', 'trophies', 'past'].some(listDirty);

  function draft(k) {
    if (drafts[k]) return drafts[k];
    const rec = recOf(k);
    const d = k === 'now' ? draftOf(rec, H(), { season: ctx.season, auto: true, name: label, league: newest()?.id ?? null })
      : draftOf(rec, H(), { name: '', league: k === 'new' ? (leagues.at(-2) || newest())?.id ?? null : null });
    base[k] = JSON.stringify(d);
    if (k === 'now') {   // fill the empty places from the results: the office only has to check and save
      for (const c of comps.filter(x => d.comps.includes(x.id))) {
        const s = suggest(c, ctx.season);
        if (!s?.winner) continue;
        if (!d.picks[key(c.id, 'winner')]) d.picks[key(c.id, 'winner')] = `c:${s.winner}`;
        if (s.runner_up && !single(c) && !d.picks[key(c.id, 'runner_up')]) d.picks[key(c.id, 'runner_up')] = `c:${s.runner_up}`;
      }
    }
    return (drafts[k] = d);
  }
  const forget = k => { delete drafts[k]; delete base[k]; };

  // ---------------------------------------------------------------- the Save bar (the message sits beside the button)
  // ready: nothing changed, but Save still does something (the season being played, not in History yet)
  function bar(id, { dirty, ready = false, save = 'Save', cancel = 'Undo changes' }) {
    const n = notes[id];
    const text = n ? n.text : dirty ? 'Unsaved changes' : ready ? 'Not saved to History yet' : 'Everything is saved';
    return `<div class="hi-bar" data-bar="${id}"><p class="hi-msg${n?.bad ? ' bad' : ''}${!n && dirty ? ' warn' : ''}" role="status" aria-live="polite">${esc(text)}</p>
      ${dirty ? `<button type="button" class="link-btn" data-undo="${id}">${cancel}</button>` : ''}
      <button type="button" class="btn small" data-save="${id}"${dirty || ready ? '' : ' disabled'}>${save}</button></div>`;
  }
  function say(id, text, bad = false) {
    notes[id] = { text, bad };
    const m = root.querySelector(`[data-bar="${id}"] .hi-msg`);
    if (m) { m.textContent = text; m.className = `hi-msg${bad ? ' bad' : ''}`; }
  }
  function refreshBar(id, dirty, ready = false) {
    delete notes[id];
    const el = root.querySelector(`[data-bar="${id}"]`);
    if (el) el.outerHTML = bar(id, { dirty, ready, save: el.querySelector('[data-save]').textContent, cancel: id === 'new' ? 'Cancel' : 'Undo changes' });
  }
  async function busy(btn, fn) {
    if (btn) { btn.disabled = true; btn.dataset.label = btn.textContent; btn.textContent = 'Saving…'; }
    try { await fn(); } finally { if (btn?.isConnected) { btn.disabled = false; btn.textContent = btn.dataset.label; } }
  }

  // ---------------------------------------------------------------- a season's form (This season, or a past one)
  function teamPicker(k, c, place, value, label) {
    return `<select data-pick aria-label="${esc(label)}"><option value="">Not set</option>
      <optgroup label="Clubs">${clubs.map(x => `<option value="c:${esc(x.code)}"${value === `c:${x.code}` ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</optgroup>
      <optgroup label="Teams that have left">${past.map(p => `<option value="p:${p.id}"${value === `p:${p.id}` ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}<option value="new">Add a team that’s left…</option></optgroup></select>`;
  }

  function trophyBlock(k, d, c) {
    const s = k === 'now' ? suggest(c, ctx.season) : null;
    const picksMatch = s?.winner && d.picks[key(c.id, 'winner')] === `c:${s.winner}` && (single(c) || !s.runner_up || d.picks[key(c.id, 'runner_up')] === `c:${s.runner_up}`);
    const hint = !s ? (k === 'now' && !c.source ? '<p class="hi-sug">Filled in by hand.</p>' : '')
      : s.pending ? `<p class="hi-sug">${esc(s.pending)}</p>`
      : `<p class="hi-sug is-ready"><span>${esc(s.why)}: <b>${esc(club(s.winner)?.name || s.winner)}</b>${s.runner_up && !single(c) ? `, runner-up ${esc(club(s.runner_up)?.name || s.runner_up)}` : ''}</span>${picksMatch ? `<span class="hi-ok">${icon('check')} Matches</span>` : '<button type="button" class="link-btn" data-use>Use this</button>'}</p>`;
    const rows = placesOf(c).map(([place, lab]) => {
      const kk = key(c.id, place), v = d.picks[kk] || '', usual = place === 'winner' ? c.winner_art : c.runner_art;
      const adding = addingTeam && addingTeam.k === k && addingTeam.comp === c.id && addingTeam.place === place;
      return `<div class="hi-place" data-place="${place}">
        <span class="hi-place-l">${lab}</span>
        ${teamPicker(k, c, place, v, `${c.name}, ${lab}`)}
        ${v ? `<span class="hi-own"><label class="hi-pic-btn" title="Use a different picture this season">${pic(d.art[kk] || usual, 'sm')}<input type="file" accept="image/*" data-award-art hidden><span class="sr">Different picture this season</span></label>${d.art[kk] ? '<button type="button" class="link-btn" data-art-clear>Usual picture</button>' : ''}</span>` : '<span></span>'}
        ${adding ? `<form class="hi-newteam" data-add="team"><input name="name" maxlength="40" required minlength="2" placeholder="Team name" aria-label="Team name"><input name="code" maxlength="4" placeholder="Code" aria-label="Code" class="hi-code"><button class="btn small">Add and pick</button><button type="button" class="link-btn" data-cancel-team>Cancel</button></form>` : ''}
      </div>`;
    }).join('');
    return `<div class="hi-trophy" data-comp="${c.id}"><h3>${pic(c.winner_art, 'xs')}<span>${esc(c.name)}</span><button type="button" class="link-btn hi-drop" data-drop-comp aria-label="Remove ${esc(c.name)} from this season">Remove</button></h3>${hint}${rows}</div>`;
  }

  function form(k) {
    const d = draft(k), rec = recOf(k), now = k === 'now';
    const mine = comps.filter(c => d.comps.includes(c.id)), others = comps.filter(c => !d.comps.includes(c.id));
    const i = rec ? pastSeasons().indexOf(rec) : -1, n = pastSeasons().length;
    const leagueSel = `<select data-f="league">${[...leagues].reverse().map(x => `<option value="${x.id}"${d.league === x.id || (d.league == null && x === newest()) ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}<option value="new"${d.league === 'new' ? ' selected' : ''}>A name not listed…</option></select>`;
    return `<div class="hi-form" data-k="${k}">
      ${now ? '' : `<div class="hi-fields">
        <label class="hi-field"><span>Season</span><input data-f="name" value="${esc(d.name)}" maxlength="40" required placeholder="e.g. Season 2"></label>
        <label class="hi-field"><span>The league was called</span>${leagueSel}</label>
        ${d.league === 'new' ? `<label class="hi-field"><span>Its name then</span><input data-f="newLeague" value="${esc(d.newLeague || '')}" maxlength="40" placeholder="e.g. Heineken C League"></label>` : ''}
      </div>`}
      ${mine.length ? mine.map(c => trophyBlock(k, d, c)).join('') : `<p class="empty">${comps.length ? 'No trophies for this season yet. Add the ones it had below.' : 'Add a trophy in the Trophies card first.'}</p>`}
      ${others.length ? `<label class="hi-field hi-addcomp"><span>Add a trophy ${now ? 'this season has' : 'this season had'}</span><select data-add-comp><option value="">Choose a trophy…</option>${others.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></label>` : ''}
      <label class="hi-field hi-notes"><span>Notes (optional, shown on the History page)</span><textarea data-f="notes" maxlength="2000" rows="2">${esc(d.notes)}</textarea></label>
      ${bar(k, { dirty: isDirty(k) || k === 'new', ready: now && !rec, save: now && !rec ? `Save ${label} to History` : k === 'new' ? 'Add season' : 'Save', cancel: k === 'new' ? 'Cancel' : 'Undo changes' })}
      ${rec && !now ? `<div class="hi-acts">
        <button type="button" class="link-btn" data-smove="-1" ${i > 0 ? '' : 'disabled'}>Move newer</button>
        <button type="button" class="link-btn" data-smove="1" ${i < n - 1 ? '' : 'disabled'}>Move older</button>
        <button type="button" class="link-btn danger" data-season-del>Delete season</button></div>` : ''}
    </div>`;
  }

  // ---------------------------------------------------------------- cards
  function nowCard() {
    const rec = record(), l = newest();
    return `<section class="hi-card lg-card" id="hi-now">
      <div class="hi-head"><h2>This season</h2><span class="hi-pill${rec ? ' is-on' : ''}">${rec ? 'In History' : 'Not in History yet'}</span></div>
      <p class="hi-hint hi-pad"><b>${esc(label)}${l ? ` · ${esc(l.name)}` : ''}</b>. Each trophy fills in from the results once it’s decided. Check the picks, then save: the Seasons tab and the History page show what’s saved here.</p>
      ${form('now')}
    </section>`;
  }

  function summary(s) {
    const mine = comps.map(c => ({ c, a: awards.find(a => a.season === s.id && a.competition === c.id && a.place === 'winner') })).filter(x => x.a);
    const first = mine[0], team = a => teamOf(a.club ? `c:${a.club}` : `p:${a.past_team}`);
    return `<button type="button" class="hi-row" data-open aria-expanded="${open === s.id}">
      ${badge(first && team(first.a))}
      <span class="hi-row-main"><b>${esc(s.name)}</b><span class="hi-row-sub">${esc(leagueOf(s)?.name || '')}${first ? ` · ${esc(first.c.name)}: ${esc(team(first.a)?.name || '')}` : ' · No winners recorded'}</span></span>
      <span class="hi-row-more">${mine.slice(1).map(x => `<span class="hi-mini" title="${esc(`${x.c.name}: ${team(x.a)?.name || ''}`)}">${badge(team(x.a), 's')}</span>`).join('')}${isDirty(String(s.id)) ? '<span class="hi-todo">Unsaved</span>' : ''}</span>
      <span class="hi-chev">${icon('chevron-down')}</span></button>`;
  }

  function seasonsCard() {
    const list = pastSeasons();
    return `<section class="hi-card lg-card" id="hi-seasons">
      <div class="hi-head"><h2>Past seasons</h2></div>
      ${list.length ? `<ul class="hi-seasons">${list.map(s => `<li class="hi-season-item${open === s.id ? ' open' : ''}" data-season="${s.id}">${summary(s)}${open === s.id ? form(String(s.id)) : ''}</li>`).join('')}</ul>`
        : '<p class="empty hi-pad">No past seasons yet.</p>'}
      ${open === 'new' ? `<div class="hi-season-item open hi-newseason"><p class="hi-strip">New past season</p>${form('new')}</div>`
        : `<div class="hi-add"><button type="button" class="btn small hi-btn2" data-new-season>${icon('plus')} Add a past season</button></div>`}
    </section>`;
  }

  function leaguesCard() {
    const used = l => seasons.filter(s => leagueOf(s) === l).length;
    return `<section class="hi-card lg-card" id="hi-leagues">
      <div class="hi-head"><h2>League names</h2></div>
      <p class="hi-hint hi-pad">Oldest first. Fix a spelling here and it changes everywhere. If the league takes a new name, start it below: the seasons already played keep the old one.</p>
      <ul class="hi-rows">${leagues.map(l => `<li class="hi-setrow" data-league="${l.id}">
        <input class="hi-name" data-lname value="${esc(l.name)}" data-was="${esc(l.name)}" maxlength="40" aria-label="League name">
        ${l === newest() ? '<span class="hi-pill is-on">Now</span>' : ''}
        <span class="hi-count">${l === newest() ? label + (used(l) - (record() ? 1 : 0) > 0 ? ` and ${plural(used(l) - (record() ? 1 : 0), 'past season')}` : '') : plural(used(l), 'season')}</span>
        <span class="hi-tools">${l !== newest() && !used(l) ? `<button type="button" class="hi-icon danger" data-league-del aria-label="Delete ${esc(l.name)}">${icon('x')}</button>` : ''}</span></li>`).join('')}</ul>
      ${bar('leagues', { dirty: false, save: 'Save names' })}
      <p class="hi-strip">The league has a new name</p>
      <form class="hi-add" data-add="rebrand"><input name="name" maxlength="40" minlength="2" required placeholder="The new name" aria-label="The league’s new name"><button class="btn small hi-btn2">Start using this name</button></form>
    </section>`;
  }

  function trophiesCard() {
    const move = (i, n) => `<button type="button" class="hi-icon" data-move="-1" ${i ? '' : 'disabled'} aria-label="Move up">${icon('chevron-up')}</button><button type="button" class="hi-icon" data-move="1" ${i < n - 1 ? '' : 'disabled'} aria-label="Move down">${icon('chevron-down')}</button>`;
    const art = (c, k, lab) => `<label class="hi-pic-btn" title="${c[k] ? 'Change' : 'Add'} the ${lab.toLowerCase()} picture">${pic(c[k])}<input type="file" accept="image/*" data-comp-art="${k}" hidden><span class="hi-pic-l">${lab}</span></label>`;
    const src = c => `<label class="hi-field hi-src"><span>Winner comes from</span><select data-csrc data-was="${esc(c.source || '')}">${SOURCES.map(([v, l]) => `<option value="${v}"${(c.source || '') === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
    return `<section class="hi-card lg-card" id="hi-trophies">
      <div class="hi-head"><h2>Trophies</h2></div>
      <p class="hi-hint hi-pad">In the order they show. Tap a picture to change it (a 400 × 400 PNG works best). A trophy that comes from the top or bottom of the table has one holder, no runner-up.</p>
      <ul class="hi-rows">${comps.map((c, i) => `<li class="hi-setrow" data-comp="${c.id}">
        <span class="hi-arts">${placesOf(c).map(([pl, lab]) => art(c, pl === 'winner' ? 'winner_art' : 'runner_art', pl === 'winner' && single(c) ? 'Trophy' : lab)).join('')}</span>
        <span class="hi-cfields"><input class="hi-name" data-cname value="${esc(c.name)}" data-was="${esc(c.name)}" maxlength="40" aria-label="Trophy name">${src(c)}</span>
        <span class="hi-tools">${move(i, comps.length)}<button type="button" class="hi-icon danger" data-comp-del aria-label="Delete ${esc(c.name)}">${icon('x')}</button></span></li>`).join('')}</ul>
      ${bar('trophies', { dirty: false, save: 'Save trophies' })}
      <p class="hi-strip">Add a trophy</p>
      <form class="hi-add" data-add="comp"><input name="name" maxlength="40" minlength="2" required placeholder="e.g. Christmas Cup" aria-label="New trophy name">
        <select name="source" aria-label="Winner comes from">${SOURCES.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('')}</select>
        <button class="btn small hi-btn2">${icon('plus')} Add trophy</button></form>
    </section>`;
  }

  function pastCard() {
    const used = p => awards.some(a => a.past_team === p.id);
    return `<section class="hi-card lg-card" id="hi-past">
      <div class="hi-head"><h2>Teams that have left</h2></div>
      <p class="hi-hint hi-pad">Clubs no longer in the league, so their trophies still have a name. You can also add one from a season’s picker.</p>
      ${past.length ? `<ul class="hi-rows">${past.map(p => `<li class="hi-setrow" data-past="${p.id}">
        <label class="hi-pic-btn" title="${p.crest_path ? 'Change' : 'Add'} the logo">${badge(p)}<input type="file" accept="image/*" data-past-logo hidden><span class="sr">Logo</span></label>
        <input class="hi-name" data-pf="name" value="${esc(p.name)}" data-was="${esc(p.name)}" maxlength="40" aria-label="Team name">
        <input data-pf="code" value="${esc(p.code || '')}" data-was="${esc(p.code || '')}" maxlength="4" aria-label="Code" placeholder="Code" class="hi-code">
        <input data-pf="manager_name" value="${esc(p.manager_name || '')}" data-was="${esc(p.manager_name || '')}" maxlength="40" aria-label="Manager" placeholder="Manager" class="hi-mgr">
        <span class="hi-tools">${p.crest_path ? '<button type="button" class="link-btn" data-logo-clear>Remove logo</button>' : ''}${used(p) ? '' : `<button type="button" class="hi-icon danger" data-past-del aria-label="Delete ${esc(p.name)}">${icon('x')}</button>`}</span></li>`).join('')}</ul>
        ${bar('past', { dirty: false, save: 'Save teams' })}` : ''}
      <p class="hi-strip">Add a team that’s left</p>
      <form class="hi-add" data-add="past"><input name="name" maxlength="40" minlength="2" required placeholder="Team name" aria-label="Team name"><input name="code" maxlength="4" placeholder="Code" aria-label="Code" class="hi-code"><input name="manager_name" maxlength="40" placeholder="Manager" aria-label="Manager" class="hi-mgr"><button class="btn small hi-btn2">${icon('plus')} Add team</button></form>
    </section>`;
  }

  // ---------------------------------------------------------------- drawing
  const CARDS = { now: nowCard, seasons: seasonsCard, leagues: leaguesCard, trophies: trophiesCard, past: pastCard };
  // A list card with typed, unsaved changes is left alone when something else redraws.
  function listDirty(id) {
    const card = root.querySelector(`#hi-${id}`);
    return !!card && [...card.querySelectorAll('input[data-was], select[data-was]')].some(el => el.value !== el.dataset.was);
  }
  function draw(...parts) {
    const y = scrollY, f = document.activeElement, sel = f && root.contains(f) ? keyOf(f) : null;
    if (!root.querySelector('#hi-now')) root.innerHTML = `<div class="hi-cols"><div class="hi-main">${nowCard()}${seasonsCard()}</div><div class="hi-side">${leaguesCard()}${trophiesCard()}${pastCard()}</div></div>`;
    else for (const p of parts.length ? parts : Object.keys(CARDS)) if (!listDirty(p)) root.querySelector(`#hi-${p}`).outerHTML = CARDS[p]();
    if (sel) root.querySelector(sel)?.focus({ preventScroll: true });
    scrollTo(0, y);
  }
  function keyOf(el) {
    const attr = [...el.attributes].find(a => a.name.startsWith('data-') && a.name !== 'data-was');
    if (!attr) return null;
    let sel = attr.name === 'data-f' || attr.name === 'data-pf' ? `[${attr.name}="${attr.value}"]` : `[${attr.name}]`;
    for (let n = el.parentElement; n && n !== root; n = n.parentElement)
      for (const k of ['k', 'comp', 'place', 'past', 'league']) if (n.dataset[k] !== undefined && !n.matches('button')) sel = `[data-${k}="${n.dataset[k]}"] ${sel}`;
    return sel;
  }
  draw();

  async function refetch(...parts) {
    try { await reload(); } catch (e) { return false; }
    draw(...parts);
    return true;
  }

  // League names: a name no season uses any more goes, except the newest (the one the league uses now).
  async function tidyLeagues() {
    for (const l of leagues.slice(0, -1)) if (!seasons.some(s => leagueOf(s) === l)) await client.from('history_leagues').delete().eq('id', l.id);
  }
  // A name for an older season that isn't listed: placed in time, just before the next newer season's name.
  async function addLeague(name, rec) {
    const hit = leagues.find(l => l.name.toLowerCase() === name.toLowerCase());
    if (hit) return hit.id;
    const list = pastSeasons(), i = rec ? list.indexOf(rec) : 0, newer = i > 0 ? list[i - 1] : null;
    const r = await client.from('history_leagues').insert({ name, sort: 0 }).select('*').single();
    if (r.error) throw new Error(explain(r.error));
    const order = [...leagues], before = newer ? leagueOf(newer) : newest();
    const at = order.indexOf(before);
    order.splice(at < 0 ? order.length : at, 0, r.data);
    for (const [n, l] of order.entries()) await client.from('history_leagues').update({ sort: n + 1 }).eq('id', l.id);
    return r.data.id;
  }

  // ---------------------------------------------------------------- saving a season
  async function saveSeason(k) {
    const d = draft(k), rec = recOf(k), now = k === 'now';
    const name = now ? label : t(d.name);
    if (!name) return say(k, 'Give the season a name.', true);
    if (!now && d.league === 'new' && t(d.newLeague).length < 2) return say(k, 'Type what the league was called that season.', true);
    if (!now && pastSeasons().some(s => s !== rec && s.name.toLowerCase() === name.toLowerCase() && leagueOf(s)?.id === (d.league === 'new' ? null : d.league ?? newest()?.id))) return say(k, `There’s already a ${name} under that league name.`, true);
    try {
      let league = now ? newest()?.id ?? null : d.league === 'new' ? await addLeague(t(d.newLeague), rec) : d.league ?? newest()?.id ?? null;
      const row = { name, league, notes: t(d.notes) ? d.notes.trim() : null };
      let id = rec?.id;
      if (rec) { const r = await client.from('history_seasons').update(row).eq('id', id); if (r.error) throw new Error(explain(r.error)); }
      else {
        const top = Math.max(0, ...seasons.map(s => s.sort || 0));
        let sort = top + 1;
        if (!now && record()) {   // a past season goes in just below the season being played
          sort = Math.max(0, ...pastSeasons().map(s => s.sort || 0)) + 1;
          if (record().sort <= sort) await client.from('history_seasons').update({ sort: sort + 1 }).eq('id', record().id);
        }
        const r = await client.from('history_seasons').insert({ ...row, sort }).select('id').single();
        if (r.error) throw new Error(explain(r.error));
        id = r.data.id;
      }
      const { put, drop } = changes(rec, H(), d);
      if (drop.length) { const r = await client.from('history_awards').delete().in('id', drop); if (r.error) throw new Error(explain(r.error)); }
      for (const { id: aid, ...a } of put) {
        const r = aid ? await client.from('history_awards').update(a).eq('id', aid) : await client.from('history_awards').insert({ ...a, season: id });
        if (r.error) throw new Error(explain(r.error));
      }
      forget(k);
      await reload(); await tidyLeagues(); await reload();
      const nk = now ? 'now' : String(id);
      if (k === 'new') open = id;
      notes[nk] = { text: rec ? `Saved ${name}.` : now ? `${name} is in History.` : `Added ${name}.`, bad: false };
      draw('now', 'seasons', 'leagues');
    } catch (e) {
      say(k, `${e.message || 'That didn’t save.'} Nothing else changed: try Save again.`, true);
      await refetch();
    }
  }

  // ---------------------------------------------------------------- saving the list cards
  const changed = (card, sel) => [...root.querySelectorAll(`#hi-${card} ${sel}`)].filter(el => el.value !== el.dataset.was);
  async function saveList(id) {
    try {
      if (id === 'leagues') {
        for (const el of changed('leagues', '[data-lname]')) {
          const v = t(el.value);
          if (v.length < 2) throw new Error('A league name needs at least 2 letters.');
          const r = await client.from('history_leagues').update({ name: v }).eq('id', el.closest('[data-league]').dataset.league);
          if (r.error) throw new Error(r.error.code === '23505' ? `There’s already a league name “${v}”.` : explain(r.error));
        }
      } else if (id === 'trophies') {
        const rows = new Set([...changed('trophies', '[data-cname], [data-csrc]')].map(el => el.closest('[data-comp]')));
        for (const li of rows) {
          const name = t(li.querySelector('[data-cname]').value), source = li.querySelector('[data-csrc]').value || null;
          if (name.length < 2) throw new Error('A trophy name needs at least 2 letters.');
          const r = await client.from('history_competitions').update({ name, source }).eq('id', li.dataset.comp);
          if (r.error) throw new Error(r.error.code === '23505' ? `There’s already a trophy called ${name}.` : explain(r.error));
        }
      } else if (id === 'past') {
        const rows = new Set(changed('past', '[data-pf]').map(el => el.closest('[data-past]')));
        for (const li of rows) {
          const v = f => t(li.querySelector(`[data-pf="${f}"]`).value), code = v('code').toUpperCase();
          if (v('name').length < 2) throw new Error('A team name needs at least 2 letters.');
          if (code && !/^[A-Z0-9]{2,4}$/.test(code)) throw new Error(`${v('name')}: a code is 2 to 4 letters or numbers.`);
          const r = await client.from('history_past_teams').update({ name: v('name'), code: code || null, manager_name: v('manager_name') || null }).eq('id', li.dataset.past);
          if (r.error) throw new Error(explain(r.error));
        }
      }
      await reload();
      notes[id] = { text: 'Saved.', bad: false };
      root.querySelector(`#hi-${id}`).outerHTML = CARDS[id]();   // its own edits are saved now, so draw it even though it was "dirty"
      draw('now', 'seasons');
    } catch (e) { say(id, e.message || 'That didn’t save. Try again.', true); }
  }

  // ---------------------------------------------------------------- events
  const kOf = el => el.closest('[data-k]')?.dataset.k;

  root.addEventListener('input', e => {
    const el = e.target, k = kOf(el);
    if (k && el.matches('[data-f="name"], [data-f="notes"], [data-f="newLeague"]')) {
      draft(k)[el.dataset.f] = el.value;
      return refreshBar(k, isDirty(k) || k === 'new', k === 'now' && !record());
    }
    const card = el.closest('.hi-card')?.id?.slice(3);
    if (el.matches('[data-was]') && ['leagues', 'trophies', 'past'].includes(card)) refreshBar(card, listDirty(card));
  });

  root.addEventListener('change', async e => {
    const el = e.target, k = kOf(el), comp = el.closest('[data-comp]'), place = el.closest('[data-place]')?.dataset.place;
    try {
      if (k && el.matches('[data-f="league"]')) { const d = draft(k); d.league = el.value === 'new' ? 'new' : Number(el.value); draw(k === 'now' ? 'now' : 'seasons'); }
      else if (k && el.matches('[data-pick]')) {
        const c = Number(comp.dataset.comp);
        if (el.value === 'new') { addingTeam = { k, comp: c, place }; draw(k === 'now' ? 'now' : 'seasons'); root.querySelector('.hi-newteam input')?.focus(); return; }
        draft(k).picks[key(c, place)] = el.value;
        if (!el.value) delete draft(k).art[key(c, place)];
        addingTeam = null; draw(k === 'now' ? 'now' : 'seasons');
      } else if (k && el.matches('[data-add-comp]')) {
        if (!el.value) return;
        const d = draft(k); d.comps = comps.map(c => c.id).filter(id => d.comps.includes(id) || id === Number(el.value));
        draw(k === 'now' ? 'now' : 'seasons');
      } else if (k && el.matches('[data-award-art]')) {
        if (!el.files[0]) return;
        say(k, 'Uploading the picture…');
        draft(k).art[key(Number(comp.dataset.comp), place)] = await uploadTrophy(el.files[0]);
        draw(k === 'now' ? 'now' : 'seasons'); say(k, 'Picture ready. Save to keep it.');
      } else if (el.matches('[data-comp-art]')) {
        if (!el.files[0]) return;
        say('trophies', 'Uploading the picture…');
        const r = await client.from('history_competitions').update({ [el.dataset.compArt]: await uploadTrophy(el.files[0]) }).eq('id', comp.dataset.comp);
        if (fail(r)) return say('trophies', fail(r), true);
        await reload(); notes.trophies = { text: 'Picture saved.', bad: false }; draw('trophies', 'now', 'seasons');
      } else if (el.matches('[data-past-logo]')) {
        if (!el.files[0]) return;
        say('past', 'Uploading the logo…');
        const r = await client.from('history_past_teams').update({ crest_path: await uploadTrophy(el.files[0]) }).eq('id', el.closest('[data-past]').dataset.past);
        if (fail(r)) return say('past', fail(r), true);
        await reload(); notes.past = { text: 'Logo saved.', bad: false }; draw('past', 'now', 'seasons');
      }
    } catch (err) { say(k || el.closest('.hi-card')?.id?.slice(3), err.message || 'That didn’t work. Try again.', true); }
  });

  root.addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target, kind = f.dataset.add, v = n => t(f.elements[n]?.value);
    const btn = f.querySelector('button:not([type="button"])');
    await busy(btn, async () => {
      if (kind === 'team') {
        const code = v('code').toUpperCase(), { k, comp, place } = addingTeam;
        if (code && !/^[A-Z0-9]{2,4}$/.test(code)) return say(k, 'A code is 2 to 4 letters or numbers.', true);
        const r = await client.from('history_past_teams').insert({ name: v('name'), code: code || null }).select('id').single();
        if (fail(r)) return say(k, fail(r), true);
        await reload();
        draft(k).picks[key(comp, place)] = `p:${r.data.id}`; addingTeam = null;
        notes[k] = { text: `Added ${v('name')} to the teams that have left. Save to keep the pick.`, bad: false };
        draw(k === 'now' ? 'now' : 'seasons', 'past');
      } else if (kind === 'past') {
        const code = v('code').toUpperCase();
        if (code && !/^[A-Z0-9]{2,4}$/.test(code)) return say('past', 'A code is 2 to 4 letters or numbers.', true);
        const r = await client.from('history_past_teams').insert({ name: v('name'), code: code || null, manager_name: v('manager_name') || null });
        if (fail(r)) return say('past', fail(r), true);
        await reload(); notes.past = { text: `Added ${v('name')}.`, bad: false }; draw('past', 'now', 'seasons');
      } else if (kind === 'comp') {
        const r = await client.from('history_competitions').insert({ name: v('name'), source: f.elements.source.value || null, sort: (comps.at(-1)?.sort ?? 0) + 1 });
        if (fail(r)) return say('trophies', r.error.code === '23505' ? `There’s already a trophy called ${v('name')}.` : fail(r), true);
        await reload(); notes.trophies = { text: `Added ${v('name')}. Add it to the seasons that had it.`, bad: false }; draw('trophies', 'now', 'seasons');
      } else if (kind === 'rebrand') {
        const name = v('name'), old = newest();
        if (leagues.some(l => l.name.toLowerCase() === name.toLowerCase())) return say('leagues', `${name} is already in the list. To fix a spelling, change the name above and save.`, true);
        if (!confirm(`Start calling the league ${name}?${old ? ` Seasons played so far stay under ${old.name}, and ${label} becomes the first season under ${name}.` : ''}`)) return;
        if (old) await client.from('history_seasons').update({ league: old.id }).is('league', null);   // pin the seasons so far to the old name
        const r = await client.from('history_leagues').insert({ name, sort: (old?.sort ?? 0) + 1 });
        if (fail(r)) return say('leagues', fail(r), true);
        forget('now'); await reload(); notes.leagues = { text: `The league is now called ${name}.`, bad: false }; draw();
      }
    });
  });

  root.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b || b.type === 'submit' || b.disabled) return;
    const k = kOf(b), li = b.closest('[data-season]'), comp = b.closest('[data-comp]'), place = b.closest('[data-place]')?.dataset.place;
    const sid = li && Number(li.dataset.season);
    const redraw = () => draw(k === 'now' ? 'now' : 'seasons');
    if (b.matches('[data-open]')) {
      const was = open === null ? null : String(open);
      if (was && was !== String(sid) && isDirty(was) && !confirm(`${recOf(was)?.name || 'The new season'} has unsaved changes. Discard them?`)) return;
      if (was && was !== String(sid)) forget(was);
      open = open === sid ? null : sid; addingTeam = null; return draw('seasons');
    }
    if (b.matches('[data-new-season]')) {
      if (open !== null && isDirty(String(open)) && !confirm(`${recOf(String(open))?.name} has unsaved changes. Discard them?`)) return;
      if (open !== null) forget(String(open));
      open = 'new'; draw('seasons'); return root.querySelector('[data-k="new"] [data-f="name"]')?.focus();
    }
    if (b.matches('[data-save]')) {
      const id = b.dataset.save;
      return busy(b, () => (['leagues', 'trophies', 'past'].includes(id) ? saveList(id) : saveSeason(id)));
    }
    if (b.matches('[data-undo]')) {
      const id = b.dataset.undo;
      delete notes[id];
      if (['leagues', 'trophies', 'past'].includes(id)) { root.querySelector(`#hi-${id}`).outerHTML = CARDS[id](); return; }
      forget(id); if (id === 'new') open = null; addingTeam = null; return draw(id === 'now' ? 'now' : 'seasons');
    }
    if (b.matches('[data-cancel-team]')) { addingTeam = null; return redraw(); }
    if (b.matches('[data-use]')) {
      const c = comps.find(x => x.id === Number(comp.dataset.comp)), s = suggest(c, ctx.season), d = draft(k);
      d.picks[key(c.id, 'winner')] = `c:${s.winner}`;
      if (s.runner_up && !single(c)) d.picks[key(c.id, 'runner_up')] = `c:${s.runner_up}`;
      return redraw();
    }
    if (b.matches('[data-drop-comp]')) { const d = draft(k); d.comps = d.comps.filter(id => id !== Number(comp.dataset.comp)); return redraw(); }
    if (b.matches('[data-art-clear]')) { delete draft(k).art[key(Number(comp.dataset.comp), place)]; return redraw(); }
    if (b.matches('[data-season-del]')) {
      const s = recOf(k);
      if (!confirm(`Delete ${s.name} and every winner recorded for it? This can’t be undone.`)) return;
      const r = await client.from('history_seasons').delete().eq('id', s.id);
      if (fail(r)) return say(k, fail(r), true);
      forget(k); open = null; await reload(); await tidyLeagues(); await reload(); return draw('seasons', 'leagues');
    }
    if (b.matches('[data-smove]')) return moveSeason(recOf(k), Number(b.dataset.smove));
    if (b.matches('[data-move]')) return moveComp(comps.findIndex(x => x.id === Number(comp.dataset.comp)), Number(b.dataset.move));
    if (b.matches('[data-comp-del]')) {
      const c = comps.find(x => x.id === Number(comp.dataset.comp)), n = awards.filter(a => a.competition === c.id).length;
      if (!confirm(`Delete the ${c.name} trophy?${n ? ` Its ${plural(n, 'winner and runner-up record')} in past seasons go too.` : ''} This can’t be undone.`)) return;
      const r = await client.from('history_competitions').delete().eq('id', c.id);
      if (fail(r)) return say('trophies', fail(r), true);
      for (const d of Object.values(drafts)) d.comps = d.comps.filter(id => id !== c.id);
      await reload(); notes.trophies = { text: `Deleted ${c.name}.`, bad: false }; return draw('trophies', 'now', 'seasons');
    }
    if (b.matches('[data-league-del]')) {
      const id = Number(b.closest('[data-league]').dataset.league), r = await client.from('history_leagues').delete().eq('id', id);
      if (fail(r)) return say('leagues', fail(r), true);
      await reload(); return draw('leagues');
    }
    if (b.matches('[data-logo-clear]')) {
      const r = await client.from('history_past_teams').update({ crest_path: null }).eq('id', b.closest('[data-past]').dataset.past);
      if (fail(r)) return say('past', fail(r), true);
      await reload(); return draw('past', 'now', 'seasons');
    }
    if (b.matches('[data-past-del]')) {
      const p = past.find(x => x.id === Number(b.closest('[data-past]').dataset.past));
      if (!confirm(`Delete ${p.name}?`)) return;
      const r = await client.from('history_past_teams').delete().eq('id', p.id);
      if (fail(r)) return say('past', fail(r), true);
      await reload(); notes.past = { text: `Deleted ${p.name}.`, bad: false }; return draw('past', 'now', 'seasons');
    }
  });

  // Swap with a neighbour, renumbering the past seasons (newest has the highest sort) and keeping the season being played on top.
  async function moveSeason(s, dir) {
    const list = pastSeasons(), i = list.indexOf(s), j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    for (const [n, x] of list.entries()) await client.from('history_seasons').update({ sort: list.length - n }).eq('id', x.id);
    if (record() && record().sort <= list.length) await client.from('history_seasons').update({ sort: list.length + 1 }).eq('id', record().id);
    await reload(); notes[String(s.id)] = { text: 'Moved.', bad: false }; draw('seasons');
  }
  async function moveComp(i, dir) {
    const j = i + dir; if (j < 0 || j >= comps.length) return;
    const list = [...comps]; [list[i], list[j]] = [list[j], list[i]];
    for (const [n, x] of list.entries()) await client.from('history_competitions').update({ sort: n + 1 }).eq('id', x.id);
    await reload(); draw('trophies', 'now', 'seasons');
  }
}
