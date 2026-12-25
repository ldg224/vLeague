// My club: the club's information (facts, matches, best rated), then the team sheet as a form. Each row opens a menu: the starting XI
// (formation, pitch, players), captain and set-piece takers, tactics, kit. Saved to Supabase team_sheets; the deadline it counts for
// comes from deadlines, and Submit stores the sheet for a round. At a deadline the database copies each club's sheet for that week.
import { plink, statsBtn } from './player-link.js';
import { enterPlace, styleCards } from './shell.js';
import { esc, crestUrl } from './member.js';
import { db } from './auth.js';
import { tag, scopeNow } from './preseason.js';
import { SUPABASE_URL } from './config.js';
import { finished, logoUrl, kickoff, status, matchUrl } from './dashboard-data.js';
import { tableRows } from './league-table.js';
import { rating } from './places.js';
import { suspensions } from './simulate.js';
import { prefsNow, spoilerHidden } from './prefs.js';
import { kitSprite, kitChest, cleanDesign, kitName, kitUnlocked, FIELD_SLOTS } from './kit.js';
import { FORMATIONS, TACTICS, STEPS, PRESETS, POS_ORDER, normaliseSheet, benchOf, copySheet, leftEmpty, ENOUGH } from './pitch.js';
import { mountXI } from './xi-builder.js';
import { itemsCardHtml, adventShows, previewState, myItems, itemSvg, ITEMS } from './advent.js';


const PIECES = [['captain', 'Captain'], ['penalties', 'Penalties'], ['freekicks', 'Free kicks'], ['corners', 'Corners']];
const $ = (s, root = document) => root.querySelector(s);
const CHEV = '<svg class="piece-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';

// ---------- Squad stats (0.5) ----------

function totals(season, now = new Date()) {
  const tot = {};
  for (const f of finished(season, now)) {
    for (const [id, p] of Object.entries(f.result.players || {})) {
      const t = tot[id] ??= { apps: 0, g: 0, a: 0, rsum: 0 };
      t.apps++; t.g += p.g || 0; t.a += p.a || 0; t.rsum += p.r || 0;
    }
  }
  return tot;
}

// ---------- Deadlines (shown in the viewer's own time, like kick-offs everywhere else) ----------

// Formatters follow the 12/24-hour clock setting.
const h12 = () => prefsNow().clock !== '24';
const dayTime = { format: d => new Intl.DateTimeFormat('en-AU', { weekday: 'short', hour: 'numeric', minute: '2-digit', hour12: h12() }).format(d) };
const dateTime = { format: d => new Intl.DateTimeFormat('en-AU', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: h12() }).format(d) };
const tidy = s => s.replace(/\s/g, ' ').replace(/ (am|pm)$/i, (m, x) => ` ${x.toLowerCase()}`).replace(',', '');
const when = (d, now = new Date()) => tidy((d > now && d - now < 6 * 86400000 ? dayTime : dateTime).format(d));
function left(d, now = new Date()) {
  const m = Math.max(0, Math.ceil((d - now) / 60000)), h = Math.floor(m / 60);
  return h ? `${h} h ${m % 60} min left` : `${m} min left`;
}
const ok = p => p.then(r => r, () => ({ data: null, error: true }));

// ---------- Page ----------

const ctx = await enterPlace('club');
if (ctx) {
  const { main, club, season, me } = ctx;
  if (!club) {
    main.innerHTML = '<h1 class="page-title">My club</h1><p class="empty">Your account isn’t linked to a club yet.</p>';
  } else {
    document.title = `${club.name} | vLeague`;
    main.classList.add('club-main');
    const squad = (season?.players || []).filter(p => p.team === club.code)
      .sort((a, b) => POS_ORDER.indexOf(a.position) - POS_ORDER.indexOf(b.position) || a.name.localeCompare(b.name));
    const crest = club.crest_path ? crestUrl(club.crest_path) : logoUrl(club.code);
    const manager = club.manager_name || me.profile?.display_name || '';

    main.innerHTML = `<div class="club">
      <section class="lg-card club-head" aria-label="${esc(club.name)}"><span class="club-hollow" aria-hidden="true">${esc(club.short_name || club.name)}</span>
        <img class="club-crest" src="${esc(crest)}" alt="" onerror="this.remove()">
        <div class="club-name"><h1>${esc(club.name)}</h1>
          ${club.motto ? `<p class="club-motto">${esc(club.motto)}</p>` : ''}</div>
        <nav class="club-acts" aria-label="Club pages"><a href="team.html?c=${esc(club.code)}">Team page</a><a href="kits.html">Kits</a><a href="setup.html?edit">Edit club</a></nav>
      </section>
      <section class="lg-card club-facts" aria-label="Club facts"><dl>
        ${manager ? `<div><dt>Manager</dt><dd>${esc(manager)}</dd></div>` : ''}${club.stadium ? `<div><dt>Ground</dt><dd>${esc(club.stadium)}</dd></div>` : ''}
        <div><dt>Position</dt><dd id="f-pos">–</dd></div><div><dt>Points</dt><dd id="f-pts">–</dd></div><div><dt>Played</dt><dd id="f-p">–</dd></div><div><dt>Form</dt><dd id="f-form">–</dd></div>
      </dl></section>
      <section id="sheet"><p class="quiet">Loading…</p></section>
    </div>`;

    if (!season || !squad.length) {
      $('#sheet').innerHTML = `<div class="sect"><p class="empty">${season ? 'No players yet.' : 'The squad didn’t load. <a href="club.html">Try again</a>'}</p></div>`;
    } else {
      await teamSheet($('#sheet'), { club, squad, userId: me.user.id, season });
    }
    styleCards();
  }
  main.setAttribute('aria-busy', 'false');
}

// ---------- Team sheet ----------

// A first sheet comes with a captain and takers already picked from the XI, and saves itself straight away, so a
// manager who only looks still has a team in.
function suggestPieces(sheet, byId) {
  const WIDE = ['LW', 'RW', 'LM', 'RM', 'LB', 'RB', 'LWB', 'RWB'];
  const xi = Object.entries(sheet.lineup).map(([slot, id]) => ({ slot, p: byId.get(id) })).filter(x => x.p);
  const best = (list, score) => [...list].sort((a, b) => score(b.p) - score(a.p))[0]?.p.id;
  const att = p => p.offense;
  const outfield = xi.filter(x => x.p.position !== 'GK');
  sheet.captain = best(xi, p => p.offense + p.defense) ?? null;
  sheet.penalties = best(outfield, att) ?? null;
  sheet.freekicks = best(outfield.filter(x => x.p.position === 'MID'), att) ?? sheet.penalties;
  sheet.corners = best(outfield.filter(x => WIDE.includes(x.slot)), att) ?? sheet.freekicks;
  for (const k of ['captain', 'penalties', 'freekicks', 'corners']) if (sheet[k] != null) sheet[k] = String(sheet[k]);
}

async function teamSheet(box, { club, squad, userId, season }) {
  const c = await db();
  const byId = new Map(squad.map(p => [String(p.id), p]));
  const [rowRes, dlRes, kitRes, subRes, boostRes, allowRes, itemRes, useRes] = await Promise.all([
    ok(c.from('team_sheets').select('*').eq('club', club.code).maybeSingle()),
    ok(c.from('deadlines').select('*').order('locks_at')),
    ok(c.from('club_kits').select('*').eq('club', club.code)),
    ok(c.from('submitted_sheets').select('week, sheet, submitted_at').eq('club', club.code)),
    ok(c.rpc('my_boost_weeks')),
    ok(c.rpc('my_boost_allowance')),   // 5, plus any +1 Boosted Captain from the Advent calendar (S-53, 0103)
    ok(c.from('club_items').select('item, used_week, source').eq('club', club.code)),   // the club's Advent items (S-53), shown beside the team sheet
    ok(c.rpc('my_item_uses')),   // the rounds the club's match items are spent on or held for (0104)
  ]);
  const kitRows = (kitRes.error ? [] : kitRes.data || []).filter(k => FIELD_SLOTS.includes(k.slot) || k.slot === 'gk');   // the goalkeeper kit is only drawn, never picked
  const kitsMade = Object.fromEntries(kitRows.filter(k => k.slot !== 'gk').map(k => [k.slot, cleanDesign(k.design)]));   // the club's outfield kits (none until the kits table exists)
  const kitArt = Object.fromEntries(await Promise.all(kitRows.filter(k => k.art_path).map(k => new Promise(res => {   // its own whole-kit designs, approved or not
    const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => res([k.slot, i]); i.onerror = () => res([k.slot, null]); i.src = `${SUPABASE_URL}/storage/v1/object/public/kits/${k.art_path}`;
  }))));
  // The club's real kit on the portraits in the pitch: the kit this sheet wears (automatic = home) for outfield players, the goalkeeper kit for the keeper.
  const gkDesign = kitRows.find(k => k.slot === 'gk')?.design;
  const chestMemo = new Map();
  const chestOf = (key, design, art) => { if (!design) return ''; if (!chestMemo.has(key)) chestMemo.set(key, kitChest(cleanDesign(design), { art })); return chestMemo.get(key); };
  const pitchKits = () => { const wear = sheet.kit && kitsMade[sheet.kit] ? sheet.kit : 'home'; return { field: chestOf(wear, kitsMade[wear], kitArt[wear]), gk: chestOf('gk', gkDesign, kitArt.gk) }; };
  let deadlines = dlRes.error ? [] : dlRes.data || [];   // no table yet (or it didn't load) = no deadline set
  // The rounds this club plays that haven't locked, soonest first, each with its match.
  const upcoming = (now = new Date()) => deadlines.filter(d => d.week !== 99 && !d.locked_at && new Date(d.locks_at) > now).map(d => {
    const fx = (season?.fixtures || []).find(f => f.week === d.week && !f.postponed && (f.home === club.code || f.away === club.code));
    return fx ? { week: d.week, locks: new Date(d.locks_at), fx } : null;
  }).filter(Boolean).sort((a, b) => a.locks - b.locks);
  // A red card (or two yellows) bans the player from the club's next game, and only that one: he can still be picked for a friendly or a
  // later round (user, 16 Dec 2026). One sheet is used for every round, so he stays pickable, marked with the round he misses, and the sheet
  // can't be submitted for that round with him in the XI. Only matches that have kicked off and finished count here, so nothing shows early.
  const now0 = new Date();
  const banList = suspensions({ ...season, fixtures: (season?.fixtures || []).map(f => (status(f, season, now0) === 'ft' ? f : { ...f, result: null })) });
  const bansOf = r => new Map((r ? banList.get(r.fx.id) || [] : []).map(b => [String(b.player), b]));
  const bansIn = week => bansOf(upcoming().find(r => r.week === week));
  const fitFor = week => { const out = bansIn(week); return squad.filter(p => !out.has(String(p.id))); };
  const misses = () => { const m = new Map(); for (const r of upcoming()) for (const [id, b] of bansOf(r)) if (!m.has(id)) m.set(id, { ...b, round: wk(r.week) }); return m; };
  const bannedXI = (week, lineup) => { const out = bansIn(week); return Object.values(lineup || {}).map(String).filter(id => out.has(id) && byId.has(id)).map(id => byId.get(id).name); };
  const wk = w => season?.rounds?.[w]?.label || `Week ${w}`;
  let sheet = normaliseSheet(rowRes.data, squad, { pool: fitFor(upcoming()[0]?.week) });
  if (!rowRes.data && !rowRes.error) suggestPieces(sheet, byId);
  let saved = rowRes.data ? JSON.stringify(sheet) : null;   // what the database has; null = never saved
  // Items from the Advent calendar: the card shows once the club has some, or while the calendar is on (to point to it).
  // (localhost preview only: club.html?advent=12 shows the items a club would have by 12 December)
  const adv = (['localhost', '127.0.0.1'].includes(location.hostname) || /^(192\.168\.\d+|10\.\d+\.\d+)\.\d+$/.test(location.hostname)) ? Number(new URLSearchParams(location.search).get('advent')) || 0 : 0;
  const clubItems = adv ? previewState(adv).items : itemRes.error ? [] : itemRes.data || [], calendarOn = adv ? true : adventShows(new Date(), false);
  const itemsHtml = () => (clubItems.length || calendarOn ? itemsCardHtml(clubItems, { calendarLink: calendarOn, uses: itemUses }) : '');
  let state = rowRes.error ? 'error-load' : rowRes.data ? 'saved' : 'new';   // 'new' saves at once (below)
  let savedAt = rowRes.data?.updated_at ? new Date(rowRes.data.updated_at) : null;
  let timer = null, saving = false, again = false;
  // SUBMIT (0.63): the sheet submitted for each upcoming round. Without one, the round gets a random XI (0080, user 3 Nov 2026).
  const submitted = new Map((subRes.error ? [] : subRes.data || []).map(s => [s.week, s]));
  let picking = false, pickWeek = null, subBusy = false, subMsg = '';
  const gaps = new Map();   // S-46: slot -> why "Use last week's line-up" left it empty
  let copyMsg = '';
  // Boosted captain (S-33): off unless a round's submitted sheet has it or the manager turns it on for that round, so it never carries over to the next one.
  const BOOST_USES = allowRes.error || !(allowRes.data >= 5) ? 5 : allowRes.data, boostUsed = new Set((boostRes.error ? [] : boostRes.data || []).map(r => r.week)), boostPick = new Map();
  const boostWeek = () => { const rounds = upcoming(); return picking && rounds.some(r => r.week === pickWeek) ? pickWeek : rounds[0]?.week ?? null; };
  const isFriendly = week => Boolean(season?.rounds?.[week]?.friendly);   // no Boosted Captain or items in a friendly (0129)
  const boostOn = week => week != null && Boolean(sheet.captain) && !boostRes.error && !season?.rounds?.[week]?.preseason && !isFriendly(week) && itemOf(week)?.item !== 'golden_captain' && (boostPick.has(week) ? boostPick.get(week) : Boolean(submitted.get(week)?.sheet?.boost));
  // Match items (S-53, 0104): one item a match, picked for one round like the Boosted Captain and never carried over. Only the Golden Captain
  // can go in preseason, and it replaces the Boosted Captain. An item is spent only if it plays. The database has the last word.
  const PLAYER_ITEMS = ['sports_drink', 'golden_boots'];
  let itemUses = useRes.error ? [] : useRes.data || [];
  const itemPick = new Map();   // week -> { item: target } or null (no item)
  const owned = () => (useRes.error ? [] : myItems(clubItems).filter(g => ITEMS[g.item].kind === 'sheet'));
  const itemOf = week => {
    if (week == null) return null;
    const v = itemPick.has(week) ? itemPick.get(week) : submitted.get(week)?.sheet?.items, k = v && typeof v === 'object' ? Object.keys(v)[0] : null;
    return k && ITEMS[k] ? { item: k, target: v[k] } : null;
  };
  const itemsLeft = (item, week) => (owned().find(g => g.item === item)?.count || 0) - itemUses.filter(u => u.item === item && u.week !== week).length;
  const itemAllowed = (item, week) => !isFriendly(week) && (item === 'golden_captain' || !season?.rounds?.[week]?.preseason);
  const bootsOk = id => ['FWD', 'MID'].includes(byId.get(String(id))?.position);
  const itemReady = it => !it || (PLAYER_ITEMS.includes(it.item) ? it.target != null && Object.values(sheet.lineup).map(String).includes(String(it.target)) && (it.item !== 'golden_boots' || bootsOk(it.target))
    : it.item === 'golden_captain' ? Boolean(sheet.captain) : true);
  const itemBody = week => { const it = itemOf(week); return it ? { [it.item]: PLAYER_ITEMS.includes(it.item) ? String(it.target) : true } : null; };
  const itemLabel = it => (it ? `${ITEMS[it.item].name}${PLAYER_ITEMS.includes(it.item) ? `: ${nameOf(it.target) || 'pick a player'}` : ''}` : 'None');

  box.innerHTML = `<div class="ts">
    <div class="ts-grid">
      <section class="lg-card ts-form" aria-label="Team sheet">
        <div class="lg-card-head"><h2>Team sheet</h2><p class="ts-deadline" id="deadline"></p></div>
        <ul class="fm-rows" id="fm-rows"></ul>
        <div class="fm-foot">
          ${subRes.error ? '' : '<div class="ts-copy" id="copy"></div><div class="ts-submit" id="submit"></div>'}
          <div class="ts-save" id="save" aria-live="polite"></div>
        </div>
      </section>
      <div class="ts-over-right" id="ov-cards"></div>
    </div>

    <dialog autofocus tabindex="-1" class="dlg dlg-xi" id="dlg-lineup" aria-labelledby="dlg-lineup-t"></dialog>
    <dialog autofocus tabindex="-1" class="dlg" id="dlg-piece" aria-labelledby="dlg-piece-t">
      <div class="dlg-head"><h2 id="dlg-piece-t">Captain</h2><button type="button" class="dlg-done dlg-quiet" data-close>Cancel</button></div>
      <div class="dlg-body"><div id="piece-boost"></div><ul class="pk" id="piece-list"></ul></div>
    </dialog>
    <dialog autofocus tabindex="-1" class="dlg" id="dlg-items" aria-labelledby="dlg-items-t">
      <div class="dlg-head"><h2 id="dlg-items-t">Item</h2><button type="button" class="dlg-done" data-close>Done</button></div>
      <div class="dlg-body" id="itempick"></div>
    </dialog>
    <dialog autofocus tabindex="-1" class="dlg" id="dlg-tactics" aria-labelledby="dlg-tactics-t">
      <div class="dlg-head"><h2 id="dlg-tactics-t">Tactics</h2><button type="button" class="dlg-done" data-close>Done</button></div>
      <div class="dlg-body" id="tactics"></div>
    </dialog>
    <dialog autofocus tabindex="-1" class="dlg" id="dlg-kit" aria-labelledby="dlg-kit-t">
      <div class="dlg-head"><h2 id="dlg-kit-t">Kit</h2><button type="button" class="dlg-done" data-close>Done</button></div>
      <div class="dlg-body"><div id="kitpick"></div><p class="ts-more"><a class="link-btn" href="kits.html">Design kits</a></p></div>
    </dialog>
  </div>`;

  // ----- the club's information (shown once) -----

  const hiddenIds = new Set((season.fixtures || []).filter(f => spoilerHidden(f, season)).map(f => f.id));
  const ordinal = n => `${n}${[, 'st', 'nd', 'rd'][(n % 100 >> 3) ^ 1 && n % 10] || 'th'}`;
  const chipsOf = form => (form.length ? `<span class="tb-form" role="img" aria-label="Last ${form.length}: ${form.join(', ')}">${form.map((o, i) => `<abbr class="res-${o}${i === form.length - 1 ? ' is-latest' : ''}" title="${o}">${o}</abbr>`).join('')}</span>` : '');
  const oppName = (f, home) => { const o = home ? f.away : f.home; return o ? teamName(o) : (home ? f.away_label : f.home_label) || 'To be decided'; };
  function fixtureRow(f, now) {
    const home = f.home === club.code, opp = home ? f.away : f.home, k = kickoff(f), st = status(f, season, now), done = st === 'ft' && f.result;
    const mine = done ? (home ? f.result.home : f.result.away) : null, theirs = done ? (home ? f.result.away : f.result.home) : null;
    const right = done ? (hiddenIds.has(f.id) ? '<span class="ov-hidden">Hidden</span>' : `<span class="ov-score res-${mine > theirs ? 'W' : mine < theirs ? 'L' : 'D'}">${mine}–${theirs}</span>`) : st === 'live' ? '<span class="ov-live">Live</span>' : `<span class="ov-when">${k ? esc(when(k, now)) : 'TBC'}</span>`;
    // a final's other side may still be the office's words ("Winner Game 1", 1.57.0): a blank badge and the words
    const badge = opp ? `<img src="${esc(crestOf(opp))}" alt="" width="24" height="24" onerror="this.style.visibility='hidden'">` : '<span class="crest is-tbc" style="--s:24px" aria-hidden="true"></span>';
    return `<a class="ov-fx" href="${esc(matchUrl(f))}">${badge}<span class="ov-fx-name"><b>${esc(oppName(f, home))}</b><small>${home ? 'Home' : 'Away'}${f.round ? ` · ${esc(f.round)}` : ''}${f.name ? ` · ${esc(f.name)}` : ''}</small></span>${right}</a>`;
  }
  function drawInfo(now = new Date()) {
    const scope = scopeNow(season, now), rows = tableRows(season, { hidden: hiddenIds, now, scope }), me = rows.find(r => r.team.code === club.code);
    if (me) {
      const set = (id, h) => { const el = $(id); if (el) el.innerHTML = h; };
      set('#f-pos', `${ordinal(me.rank)} <small>of ${rows.length}</small>${scope === 'preseason' ? tag : ''}`); set('#f-pts', String(me.pts));
      set('#f-p', `${me.p} <small>${me.w}W ${me.d}D ${me.l}L</small>`); set('#f-form', chipsOf(me.form) || '–');
    }
    const mineFx = (season.fixtures || []).filter(f => !f.test && !f.postponed && kickoff(f) && (f.home === club.code || f.away === club.code)).sort((a, b) => kickoff(a) - kickoff(b));
    const past = mineFx.filter(f => status(f, season, now) === 'ft' && f.result).slice(-3).reverse(), next = mineFx.filter(f => status(f, season, now) !== 'ft').slice(0, 3);
    const games = [...next, ...past].map(f => fixtureRow(f, now)).join('') || '<p class="quiet">No matches yet.</p>';
    const tot = totals(hiddenIds.size ? { ...season, fixtures: season.fixtures.map(f => (hiddenIds.has(f.id) ? { ...f, result: null } : f)) } : season);
    const best = squad.map(p => ({ p, t: tot[String(p.id)] })).filter(x => x.t?.apps).sort((a, b) => b.t.rsum / b.t.apps - a.t.rsum / a.t.apps).slice(0, 3);
    const top = best.length ? best.map(({ p, t }) => `<div class="ov-row"><span class="ov-pl"><i class="pos-${esc(p.position)}">${esc(p.position)}</i>${plink(p.id, esc(p.name))}</span><b>${rating(t.rsum / t.apps)}<small>${t.g} G · ${t.a} A</small></b></div>`).join('') : '<p class="quiet">No matches played yet.</p>';
    $('#ov-cards', box).innerHTML = `<section class="lg-card ov-games" aria-label="Matches"><div class="lg-card-head"><h2>Matches</h2></div>${games}</section>
      <section class="lg-card" aria-label="Best rated"><div class="lg-card-head"><h2>Best rated</h2></div><div class="ov-rows">${top}</div></section>${itemsHtml()}`;
  }

  // ----- the form: one row per thing to fill in; a row opens its menu -----

  const dlg = id => $(`#dlg-${id}`, box);
  const openDlg = id => { const d = dlg(id); if (d && !d.open) { d.showModal(); d.focus({ preventScroll: true }); } };
  let pieceKey = null;
  const nameOf = id => (id != null && byId.get(String(id))?.name) || '';
  function drawForm() {
    const slots = Object.keys(FORMATIONS[sheet.formation]), n = filled();
    const oop = slots.filter(sl => sheet.lineup[sl] && byId.get(String(sheet.lineup[sl])) && byId.get(String(sheet.lineup[sl])).position !== wantOf(sl)).length;
    const preset = Object.keys(PRESETS).find(k => TACTICS.every(t => PRESETS[k][t.key] === sheet.tactics[t.key])) || 'Custom';
    const kitLabel = sheet.kit && kitsMade[sheet.kit] ? kitName(sheet.kit, kitsMade[sheet.kit]) : 'Automatic';
    const rows = [
      ['lineup', 'Starting XI', `${n} of ${slots.length} · ${sheet.formation}${sheet.shape ? ', own shape' : ''}${oop ? ` · ${oop} out of position` : ''}`, n === slots.length],
      ...PIECES.map(([k, label]) => [`piece:${k}`, label, nameOf(sheet[k]) || 'Not set', Boolean(sheet[k])]),
      ['tactics', 'Tactics', preset, true],
      ['kit', 'Kit', kitLabel, true],
      ...(owned().length ? [['items', 'Item', itemLabel(itemOf(boostWeek())), itemReady(itemOf(boostWeek()))]] : []),
    ];
    const boostTag = boostOn(boostWeek()) ? '<b class="bc-tag">Boosted</b>' : '';
    $('#fm-rows', box).innerHTML = rows.map(([k, label, v, ok]) => `<li><button type="button" class="fm-row" data-open="${esc(k)}"><i class="fm-dot${ok ? ' ok' : ''}" aria-hidden="true"></i><span class="fm-k">${esc(label)}</span><span class="fm-v${ok ? '' : ' todo'}">${k === 'piece:captain' ? boostTag : ''}${esc(v)}</span></button></li>`).join('');
  }
  // Boosted captain (S-33): the switch for one round, in the captain's menu and on the submit panel. The database has the last word on the 5 uses (0082).
  function boostSwitch() {
    const week = boostWeek();
    if (boostRes.error || week == null || season?.rounds?.[week]?.preseason || isFriendly(week)) return '';
    const on = boostOn(week), left = BOOST_USES - [...boostUsed].filter(w => w !== week).length, after = Math.max(0, left - (on ? 1 : 0));
    const why = itemOf(week)?.item === 'golden_captain' ? 'The Golden Captain is on for this round.' : !sheet.captain ? 'Pick a captain first.' : left <= 0 ? `You've used all ${BOOST_USES} this season.` : '';
    const pips = Array.from({ length: BOOST_USES }, (_, i) => `<i class="bc-pip${i < after ? ' on' : ''}">C</i>`).join('');
    return `<div class="bc${on ? ' on' : ''}"><div class="bc-main"><span class="bc-text"><b>Boosted Captain</b><small>${esc(wk(week))}: +1 offense and defense for your captain. While their match rating is below 6.0, every teammate has -0.5 of each.</small></span>
      <button type="button" class="bc-switch" role="switch" data-boost aria-checked="${on}" aria-label="Boosted Captain for ${esc(wk(week))}"${why ? ' disabled' : ''}><i></i></button></div>
      <p class="bc-uses" role="img" aria-label="${after} of ${BOOST_USES} uses left"><span class="bc-pips" aria-hidden="true">${pips}</span><span aria-hidden="true">${after} of ${BOOST_USES} left</span>${why ? `<span class="bc-why">${esc(why)}</span>` : ''}</p></div>`;
  }
  // The item for one round (the same round as the Boosted Captain switch): the club's match items, then a player for the two that need one.
  const xiList = () => Object.keys(FORMATIONS[sheet.formation]).map(slot => ({ slot, p: byId.get(String(sheet.lineup[slot])) })).filter(x => x.p);
  const playerRow = (slot, p, on, attr) => `<li class="has-ps"><button type="button" class="pk-row" ${attr}="${esc(p.id)}" aria-pressed="${on}"><span class="pk-pos pos-${esc(p.position)}">${esc(p.position)}</span><span class="pk-name">${esc(p.name)}<small>${esc(slot)}</small></span></button>${statsBtn(p.id, p.name)}</li>`;
  function drawItems() {
    const el = $('#itempick', box); if (!el) return;
    const week = boostWeek();
    if (week == null) { $('#dlg-items-t', box).textContent = 'Item'; el.innerHTML = '<p class="quiet">No upcoming round to use an item in.</p>'; return; }
    const it = itemOf(week);
    $('#dlg-items-t', box).textContent = `Item for ${wk(week)}`;
    const row = g => {
      const on = it?.item === g.item, left = Math.max(0, itemsLeft(g.item, week) - (on ? 1 : 0));
      const why = !itemAllowed(g.item, week) ? (isFriendly(week) ? 'Not in friendlies' : 'Not in preseason') : !on && itemsLeft(g.item, week) <= 0 ? 'All used' : '';
      return `<li><button type="button" class="pk-row it-row" data-item="${esc(g.item)}" aria-pressed="${on}"${why ? ' disabled' : ''}>${itemSvg(g.item, 'it-pic')}<span class="pk-name">${esc(ITEMS[g.item].name)}<small>${esc(why || ITEMS[g.item].does)}</small></span><span class="it-left">${left} left</span></button></li>`;
    };
    const pick = it && PLAYER_ITEMS.includes(it.item) ? xiList().filter(x => it.item !== 'golden_boots' || bootsOk(x.p.id)) : null;
    el.innerHTML = `<p class="tac-sub">One item a match. It’s only used up if it plays.</p>
      <ul class="pk"><li><button type="button" class="pk-row" data-item="" aria-pressed="${!it}"><span class="pk-name">No item</span></button></li>${owned().map(row).join('')}</ul>`
      + (pick ? `<p class="tac-sub">${it.item === 'golden_boots' ? 'Which forward or midfielder?' : 'Which player?'}</p>
        <ul class="pk">${pick.length ? pick.map(({ slot, p }) => playerRow(slot, p, String(it.target) === String(p.id), 'data-item-player')).join('') : `<li><p class="quiet">${it.item === 'golden_boots' ? 'No forward or midfielder in your XI yet.' : 'Pick your XI first.'}</p></li>`}</ul>` : '')
      + (it?.item === 'golden_captain' ? `<p class="it-note">${sheet.captain ? `For ${plink(sheet.captain, esc(nameOf(sheet.captain)))}, your captain. It replaces the Boosted Captain in this round.` : 'Pick a captain first.'}</p>` : '');
  }
  // The item on the submit panel: what's picked for the round, with a way to change it.
  function itemLine() {
    if (!owned().length) return '';
    const week = boostWeek(), it = itemOf(week), ready = itemReady(it);
    return `<div class="ts-item">${it ? itemSvg(it.item, 'it-pic') : ''}<span class="ts-item-t"><b>Item</b><small>${it && nameOf(it.target) && PLAYER_ITEMS.includes(it.item) ? `${esc(ITEMS[it.item].name)}: ${plink(it.target, esc(nameOf(it.target)))}` : esc(itemLabel(it))}${ready ? '' : ' · not ready'}</small></span><button type="button" class="link-btn" data-open="items">${it ? 'Change' : 'Add an item'}</button></div>`;
  }
  function drawItemsCard() { const el = $('#ov-cards .ad-mine', box); if (el) el.outerHTML = itemsHtml(); }
  function drawBoost() { const el = $('#piece-boost', box); if (el) el.innerHTML = pieceKey === 'captain' ? boostSwitch() : ''; }
  function drawPieceList() {
    const label = PIECES.find(([k]) => k === pieceKey)?.[1] || '';
    $('#dlg-piece-t', box).textContent = label;
    drawBoost();
    $('#piece-list', box).innerHTML = [`<li><button type="button" class="pk-row" data-set="" aria-pressed="${!sheet[pieceKey]}"><span class="pk-name">Not set</span></button></li>`,
      ...xiList().map(({ slot, p }) => playerRow(slot, p, String(sheet[pieceKey]) === String(p.id), 'data-set'))].join('');
  }
  for (const d of box.querySelectorAll('dialog')) {
    d.addEventListener('close', () => redraw());
    d.addEventListener('click', e => { if (e.target === d) d.close(); });   // a tap on the dim area
  }

  // ----- the Starting XI (S-49: js/xi-builder.js draws and edits it) -----
  const wantOf = slot => FORMATIONS[sheet.formation][slot]?.want;
  const formTot = totals(hiddenIds.size ? { ...season, fixtures: season.fixtures.map(f => (hiddenIds.has(f.id) ? { ...f, result: null } : f)) } : season);
  const xiUI = mountXI(dlg('lineup'), {
    sheet: () => sheet, squad, fit: () => fitFor(boostWeek()), misses, byId, club, kits: pitchKits, gap: slot => gaps.get(slot),
    formOf: id => { const t = formTot[String(id)]; return t?.apps ? { avg: t.rsum / t.apps, apps: t.apps } : null; },
    changed: () => changed(),
  });

  // Which kit the team wears (S-23): automatic, or one of the club's own kits, each shown by the name the club gave it.
  function drawKit() {
    const made = FIELD_SLOTS.filter(s => kitsMade[s] && (itemRes.error || kitUnlocked(s, itemRes.data)));   // the fourth special only while the club holds the +1 kit unlock (S-53; the database checks it too, 0106)
    $('#kitpick', box).innerHTML = made.length
      ? `<div class="kitpick" role="radiogroup" aria-label="Kit for the match">
          <button type="button" role="radio" data-kit="" aria-checked="${!sheet.kit}"><b>Automatic</b><small>Home kit; the away kit if the colours clash</small></button>
          ${made.map(s => `<button type="button" role="radio" data-kit="${s}" aria-checked="${sheet.kit === s}"><img alt="" src="${kitSprite({ ...kitsMade[s], text: { name: '', number: '', colour: '' } }, { art: kitArt[s] }, 64).toDataURL()}" width="30" height="52"><b>${esc(kitName(s, kitsMade[s]))}</b></button>`).join('')}</div>`
      : '<p class="quiet">No kits designed yet. Your team plays in its club colours.</p>';
  }

  const word = (t, v) => (v === 0.5 ? 'Balanced' : v === 0 ? `Very ${t.lo.toLowerCase()}` : v === 1 ? `Very ${t.hi.toLowerCase()}` : v < 0.5 ? t.lo : t.hi);
  const STYLE_NOTE = { Balanced: 'No strong lean. Safe in any match.', Possession: 'Short passes, wide and high. Keep the ball.', 'High press': 'Win it back high up the pitch.', Counter: 'Sit back, then break fast with direct passes.', 'Park the bus': 'Deep and narrow. Make it hard to score.' };
  function drawTactics() {
    const preset = Object.keys(PRESETS).find(n => TACTICS.every(t => PRESETS[n][t.key] === sheet.tactics[t.key]));
    $('#tactics', box).innerHTML = `<p class="tac-sub">Style</p>
      <ul class="pk">${Object.keys(PRESETS).map(n => `<li><button type="button" class="pk-row" data-preset="${esc(n)}" aria-pressed="${n === preset}"><span class="pk-name">${esc(n)}<small>${esc(STYLE_NOTE[n] || '')}</small></span></button></li>`).join('')}</ul>
      <p class="tac-sub tac-fine">Fine-tune${preset ? '' : ' <b>Custom</b>'}</p>
      ${TACTICS.map(t => `<div class="tac"><div class="tac-head"><span id="tac-${t.key}">${t.label}</span><b>${word(t, sheet.tactics[t.key])}</b></div>
        <div class="dots" data-dial="${t.key}" style="--v:${sheet.tactics[t.key]}" role="radiogroup" aria-labelledby="tac-${t.key}"><i class="thumb" aria-hidden="true"></i>${STEPS.map(v => `<button type="button" role="radio" data-tac="${t.key}" data-v="${v}" aria-checked="${sheet.tactics[t.key] === v}" aria-label="${esc(word(t, v))}"></button>`).join('')}</div>
        <div class="tac-ends" aria-hidden="true"><span>${t.lo}</span><span>${t.hi}</span></div></div>`).join('')}`;
  }

  function drawSave() {
    const el = $('#save', box), t = savedAt ? tidy(dayTime.format(savedAt)) : '';
    el.className = `ts-save is-${state}`;
    el.innerHTML = {
      dirty: '<span>Unsaved changes</span>',
      new: '<span>Saving…</span>',
      saving: '<span>Saving…</span>',
      saved: `<span>Saved${t ? ` ${esc(t)}` : ''}</span>`,
      error: '<span>Couldn’t save</span><button type="button" class="save-btn" data-save>Try again</button>',
      'error-load': '<span>Your saved sheet didn’t load</span>',
    }[state];
  }

  const crestOf = code => (code === club.code && club.crest_path ? crestUrl(club.crest_path) : logoUrl(code));

  function drawDeadline(now = new Date()) {
    const mine = upcoming(now)[0], next = mine ? { locks_at: mine.locks } : deadlines.find(d => !isFriendly(d.week) && new Date(d.locks_at) > now), el = $('#deadline', box);   // this club's next lock: a friendly's is its two clubs' only
    if (!next) { el.textContent = 'No deadline set'; return; }
    const at = new Date(next.locks_at), m = Math.ceil((at - now) / 60000), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60);
    const count = d ? `${d} d ${h} h` : h ? `${h} h ${m % 60} min` : `${m} min`;
    el.className = `ts-deadline${m < 1440 ? ' soon' : ''}`;
    el.innerHTML = `<span>Locks ${esc(when(at, now))}</span><b>${esc(count)}</b>`;
  }

  // ----- submitting (0.63) -----
  const bodyOf = () => { const b = JSON.parse(JSON.stringify(sheet)); if (b.kit == null) delete b.kit; return b; };
  const sameAsNow = s => s && Boolean(s.sheet?.boost) === boostOn(s.week) && JSON.stringify(s.sheet?.items || null) === JSON.stringify(itemBody(s.week)) && JSON.stringify(normaliseSheet(s.sheet, squad)) === JSON.stringify(normaliseSheet(bodyOf(), squad));
  const teamName = code => season?.teams?.find(x => x.code === code)?.name || code;
  const filled = () => Object.keys(FORMATIONS[sheet.formation]).filter(s => sheet.lineup[s]).length;

  const banLine = (week, names) => `${names.join(' and ')} ${names.length === 1 ? 'is' : 'are'} suspended for ${wk(week)}.`;

  function drawSubmit(now = new Date()) {
    const el = $('#submit', box); if (!el) return;
    const rounds = upcoming(now), next = rounds[0];
    if (!next) { el.innerHTML = '<p class="ts-sub-line">No upcoming round to submit for yet.</p>'; return; }
    const s = submitted.get(next.week), same = sameAsNow(s), out = bannedXI(next.week, sheet.lineup);
    const line = out.length ? `<b>${esc(banLine(next.week, out))}</b> Change your Starting XI before you submit for that round.` : s ? (same ? `<b>Submitted</b> for ${esc(wk(next.week))} · ${esc(tidy(dayTime.format(new Date(s.submitted_at))))}`
      : `<b>Changed since you submitted</b> for ${esc(wk(next.week))}. Submit again to use these changes.`)
      : `<b>Not submitted</b> for ${esc(wk(next.week))} yet. If you don’t, a random XI is picked for you.`;
    const cls = out.length ? 'is-changed' : s ? (same ? 'is-done' : 'is-changed') : 'is-todo';
    if (!picking) {
      // Already submitted and unchanged: say so, and offer the next round's sheet instead of asking again.
      if (s && same && !out.length) {
        const after = rounds.find(r => !submitted.has(r.week));
        el.innerHTML = `<p class="ts-sub-line ${cls} ts-sub-done" role="status"><b>SUBMITTED</b> for ${esc(wk(next.week))} · ${esc(tidy(dayTime.format(new Date(s.submitted_at))))}${subMsg ? ` <span class="ts-sub-msg">${esc(subMsg)}</span>` : ''}</p>`
          + (after ? `<button type="button" class="ts-submit-btn" data-sub-open data-sub-week="${after.week}">Submit ${esc(wk(after.week))} instead</button>` : '');
        return;
      }
      el.innerHTML = `<button type="button" class="ts-submit-btn" data-sub-open>Submit team sheet</button><p class="ts-sub-line ${cls}" role="status">${line}${subMsg ? ` <span class="ts-sub-msg">${esc(subMsg)}</span>` : ''}</p>`;
      return;
    }
    pickWeek = rounds.some(r => r.week === pickWeek) ? pickWeek : next.week;
    const barred = bannedXI(pickWeek, sheet.lineup), xi = filled(), slots = Object.keys(FORMATIONS[sheet.formation]).length;
    el.innerHTML = `<fieldset class="ts-rounds"><legend>Which round is this team sheet for?</legend>
      ${rounds.map(r => {
        const home = r.fx.home === club.code, opp = home ? r.fx.away : r.fx.home, k = kickoff(r.fx), sub = submitted.get(r.week);
        return `<label class="ts-round${pickWeek === r.week ? ' on' : ''}${season?.rounds?.[r.week]?.preseason ? ' ps-row' : ''}"><input type="radio" name="sub-week" value="${r.week}" ${pickWeek === r.week ? 'checked' : ''}>
          <span class="ts-round-main"><b>${esc(wk(r.week))}${season?.rounds?.[r.week]?.preseason ? tag : ''}</b><span>${home ? 'v' : 'at'} ${esc(oppName(r.fx, home))}${k ? ` · ${esc(when(k, now))}` : ''}</span><small>Locks ${esc(when(r.locks, now))}</small></span>
          <span class="ts-round-state">${sub ? `Submitted<button type="button" class="link-btn" data-withdraw="${r.week}">Withdraw</button>` : 'Not submitted'}</span></label>`;
      }).join('')}</fieldset>
      ${boostSwitch()}
      ${itemLine()}
      ${xi < slots ? `<p class="ts-sub-warn">${shortLine(xi, slots)}</p>` : ''}
      ${barred.length ? `<p class="ts-sub-warn" role="status">${esc(banLine(pickWeek, barred))} Change your Starting XI, or pick another round.</p>` : ''}
      <div class="ts-sub-actions"><button type="button" class="ts-submit-btn" data-sub-go aria-label="Submit for ${esc(wk(pickWeek))}" ${subBusy || barred.length ? 'disabled' : ''}>${subBusy ? 'Submitting…' : 'Submit'}</button><button type="button" class="link-btn" data-sub-cancel>Cancel</button></div>
      ${subMsg ? `<p class="ts-sub-msg" role="alert">${esc(subMsg)}</p>` : ''}`;
  }

  // B-67: what happens to the spots left empty.
  const shortLine = (xi, slots) => {
    const play = slots - leftEmpty(sheet.formation, sheet.lineup).length;
    return play === slots ? `Your XI has ${xi} of ${slots} players. Empty spots are filled automatically.`
      : `Your XI has ${xi} of ${slots} players, so you’ll play with ${play}.${sheet.lineup?.GK ? '' : ' A goalkeeper is picked for you.'} Only an XI with fewer than ${ENOUGH} is filled automatically.`;
  };

  async function submitFor(week) {
    if (bannedXI(week, sheet.lineup).length) { subMsg = ''; drawSubmit(); return; }   // the panel says who and why
    const it = itemOf(week);
    if (!itemReady(it)) { subMsg = it.item === 'golden_captain' ? 'The Golden Captain needs a captain in your XI.' : `Pick a player in your XI for the ${ITEMS[it.item].name}.`; drawSubmit(); return; }
    subBusy = true; subMsg = ''; drawSubmit();
    const body = bodyOf(), boosted = boostOn(week), items = itemBody(week);
    const out = bansIn(week); body.bench = body.bench.filter(id => !out.has(String(id)));
    if (boosted) body.boost = true;
    if (items) body.items = items;
    const { data, error } = await ok(c.rpc('submit_team_sheet', { p_week: week, p_sheet: body }));
    subBusy = false;
    if (error) { subMsg = /locked|play in that round|deadline|linked|complete|Boosted Captain|Golden|item|Pick a player/i.test(error.message) ? error.message : 'That didn’t submit. Check your connection and try again.'; drawSubmit(); return; }
    submitted.set(week, { week, sheet: body, submitted_at: data || new Date().toISOString() });
    boostPick.delete(week); if (boosted) boostUsed.add(week); else boostUsed.delete(week);
    itemPick.delete(week); itemUses = itemUses.filter(u => u.week !== week).concat(it ? [{ week, item: it.item }] : []); drawItemsCard(); drawForm();
    picking = false; subMsg = week === upcoming()[0]?.week ? '' : `Also submitted for ${wk(week)}.`;   // the next round's line already says it
    drawSubmit();
    $('#submit .ts-submit-btn', box)?.focus();
  }
  // ----- "Use last week's line-up" (S-46) -----
  // Fills the sheet from the latest round already played that this club submitted for, in one tap; the manager then submits as normal.
  // Nothing carries over by itself (a club that doesn't submit still gets a random XI). The Boosted Captain is never copied: it is picked
  // per round. A player who can't play now (banned for this game, or gone from the club) leaves his spot empty and marked.
  const openGaps = () => [...gaps.keys()].filter(sl => FORMATIONS[sheet.formation][sl] && !sheet.lineup[sl]).length;
  const lastRound = () => {
    const next = upcoming()[0], lockOf = w => +new Date(deadlines.find(d => d.week === w)?.locks_at || 0);   // by date: a friendly's week number is after the season's
    return [...submitted.values()].filter(s => s.sheet && (!next || lockOf(s.week) < +next.locks)).sort((a, b) => lockOf(b.week) - lockOf(a.week))[0] || null;
  };
  function drawCopy() {
    const el = $('#copy', box); if (!el) return;
    const prev = lastRound();
    if (!prev || !upcoming().length) { el.innerHTML = ''; return; }
    el.innerHTML = `<button type="button" class="ts-copy-btn" data-copy><b>Use last week’s line-up</b><small>${esc(wk(prev.week))}: XI, bench, captain, tactics and kit</small></button>`
      + (copyMsg ? `<p class="ts-copy-msg${openGaps() ? ' is-gap' : ''}" role="status">${esc(openGaps() ? copyMsg : copyMsg.replace(/, with .*$/, ' and every spot is filled. Check it, then submit.'))}</p>` : '');
  }
  async function useLast() {
    const prev = lastRound(); if (!prev) return;
    const { sheet: next, gaps: missing } = copySheet(prev.sheet, fitFor(boostWeek())), bans = bansIn(boostWeek());
    sheet = next; gaps.clear();
    let gone = new Map();
    const away = missing.filter(g => !byId.has(g.id)).map(g => g.id);
    if (away.length) { const r = await ok(c.from('players').select('id, name').in('id', away)); gone = new Map((r.error ? [] : r.data || []).map(p => [String(p.id), p.name])); }
    const named = missing.map(g => {
      const why = bans.has(g.id) ? 'suspended' : 'no longer at the club', name = byId.get(g.id)?.name || gone.get(g.id) || 'A player';
      gaps.set(g.slot, `${name} is ${why}`);
      return `${name} (${why})`;
    });
    copyMsg = named.length
      ? `${wk(prev.week)}’s line-up is in, with ${named.length} empty spot${named.length === 1 ? '' : 's'}: ${named.join(', ')}. Fill ${named.length === 1 ? 'it' : 'them'} in Starting XI, then submit.`
      : `${wk(prev.week)}’s line-up is in. Check it, then submit.`;
    changed(); xiUI.draw(); drawKit(); drawTactics(); drawCopy();
    $('#copy [data-copy]', box)?.focus();
  }

  async function withdraw(week) {
    const { error } = await ok(c.rpc('withdraw_team_sheet', { p_week: week }));
    if (error) { subMsg = /locked/.test(error.message) ? error.message : 'That didn’t withdraw. Try again.'; drawSubmit(); return; }
    submitted.delete(week); boostPick.delete(week); boostUsed.delete(week); itemPick.delete(week); itemUses = itemUses.filter(u => u.week !== week); drawItemsCard(); drawForm(); subMsg = `Withdrawn: ${wk(week)} gets a random XI unless you submit again.`; drawSubmit();
  }

  // ----- changes -----

  function changed() {
    // The captain and set-piece takers must be in the XI; the bench is everyone else.
    const inXI = new Set(Object.values(sheet.lineup));
    for (const [k] of PIECES) if (sheet[k] && !inXI.has(sheet[k])) sheet[k] = null;
    sheet.bench = benchOf(sheet.lineup, squad);
    if (state === 'saving') { again = true; return; }
    state = saved && JSON.stringify(sheet) === saved ? 'saved' : 'dirty';
    drawSave(); drawSubmit(); drawForm(); drawCopy();   // the round list too: whether the sheet can go to a round depends on who is in the XI
    clearTimeout(timer);
    if (state === 'dirty') timer = setTimeout(save, 1200);
  }

  async function save() {
    clearTimeout(timer);
    if (saving) { again = true; return; }
    saving = true; again = false; state = 'saving'; drawSave();
    const snap = JSON.stringify(sheet);
    const body = JSON.parse(snap);
    if (body.kit == null && !(rowRes.data && 'kit' in rowRes.data)) delete body.kit;   // until the kit column exists (migration 0044), a sheet without a kit pick saves exactly as before
    if (body.shape == null && !(rowRes.data && 'shape' in rowRes.data)) delete body.shape;   // S-49 (0097): a sheet without an own shape saves exactly as before, as the kit does
    const { error } = await ok(c.from('team_sheets').upsert({ club: club.code, ...body, updated_by: userId }, { onConflict: 'club' }));
    saving = false;
    if (error) { state = 'error'; drawSave(); return; }
    saved = snap; savedAt = new Date();
    state = JSON.stringify(sheet) === saved ? 'saved' : 'dirty';
    drawSave();
    if (state === 'dirty') timer = setTimeout(save, again ? 0 : 1200);
    again = false;
  }

  function redraw(focus) {
    xiUI.draw(); drawKit(); drawForm();
    box.querySelector(focus)?.focus();
  }

  // The tactics dials: drag the dot along its line (it snaps to the nearest of five on release); a tap or the arrow keys also work.
  let dial = null;
  function dialAt(e) {
    const r = dial.el.getBoundingClientRect(), v = Math.min(1, Math.max(0, (e.clientX - r.left - r.width * 0.1) / (r.width * 0.8)));
    dial.el.style.setProperty('--v', v);
    const snapped = STEPS[Math.round(v * 4)];
    if (snapped !== sheet.tactics[dial.key]) {
      sheet.tactics[dial.key] = snapped; changed();
      const t = TACTICS.find(x => x.key === dial.key), head = dial.el.closest('.tac').querySelector('.tac-head b');
      head.textContent = word(t, snapped);
      dial.el.querySelectorAll('[data-v]').forEach(b => b.setAttribute('aria-checked', Number(b.dataset.v) === snapped));
    }
  }
  box.addEventListener('pointerdown', e => {
    const el = e.target.closest('.dots'); if (!el || e.button !== 0) return;
    dial = { el, key: el.dataset.dial, pid: e.pointerId }; el.classList.add('drag'); el.setPointerCapture(e.pointerId); dialAt(e);
  });
  box.addEventListener('pointermove', e => { if (dial && e.pointerId === dial.pid) dialAt(e); });
  const dialEnd = e => { if (!dial || e.pointerId !== dial.pid) return; const k = dial.key; dial = null; drawTactics(); };
  box.addEventListener('pointerup', dialEnd); box.addEventListener('pointercancel', dialEnd);
  box.addEventListener('keydown', e => {
    const b = e.target.closest?.('[data-tac]'); if (!b || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    const i = Math.min(4, Math.max(0, STEPS.indexOf(sheet.tactics[b.dataset.tac]) + (e.key === 'ArrowRight' ? 1 : -1)));
    sheet.tactics[b.dataset.tac] = STEPS[i]; changed(); drawTactics(); box.querySelector(`[data-tac="${b.dataset.tac}"][data-v="${STEPS[i]}"]`)?.focus();
  });

  box.addEventListener('click', e => {
    const t = e.target;
    const op = t.closest('[data-open]');
    if (op) {
      const k = op.dataset.open;
      if (k === 'lineup') { xiUI.draw(); openDlg('lineup'); }
      else if (k.startsWith('piece:')) { pieceKey = k.slice(6); drawPieceList(); openDlg('piece'); }
      else if (k === 'tactics') { drawTactics(); openDlg('tactics'); }
      else if (k === 'kit') { drawKit(); openDlg('kit'); }
      else if (k === 'items') { drawItems(); openDlg('items'); }
      return;
    }
    if (t.closest('[data-close]')) { t.closest('dialog').close(); return; }
    const st0 = t.closest('[data-set]');
    if (st0) { sheet[pieceKey] = st0.dataset.set || null; changed(); t.closest('dialog').close(); return; }
    const ip = t.closest('[data-item], [data-item-player]');
    if (ip) {
      const week = boostWeek(); if (week == null) return;
      if (ip.hasAttribute('data-item-player')) itemPick.set(week, { [itemOf(week).item]: ip.dataset.itemPlayer });
      else {
        const k = ip.dataset.item, cur = itemOf(week);
        itemPick.set(week, !k ? null : { [k]: PLAYER_ITEMS.includes(k) ? (cur?.item === k ? cur.target : null) : true });
        if (k === 'golden_captain') boostPick.set(week, false);
      }
      subMsg = ''; drawItems(); drawForm(); drawSubmit();
      const sel = ip.hasAttribute('data-item-player') ? `[data-item-player="${ip.dataset.itemPlayer}"]` : `[data-item="${ip.dataset.item}"]`;
      $(`#itempick ${sel}`, box)?.focus();
      return;
    }
    const bs = t.closest('[data-boost]');
    if (bs) {
      const host = bs.closest('#piece-boost, #submit'), week = boostWeek();
      boostPick.set(week, !boostOn(week)); subMsg = '';
      drawBoost(); drawSubmit(); drawForm();
      host?.querySelector('[data-boost]')?.focus();
      return;
    }
    const pr = t.closest('[data-preset]'), st = t.closest('[data-tac]');
    if (pr) { sheet.tactics = { ...PRESETS[pr.dataset.preset] }; changed(); drawTactics(); box.querySelector(`[data-preset="${pr.dataset.preset}"]`)?.focus(); }
    else if (st) { sheet.tactics[st.dataset.tac] = Number(st.dataset.v); changed(); drawTactics(); box.querySelector(`[data-tac="${st.dataset.tac}"][data-v="${st.dataset.v}"]`)?.focus(); }
    else if (t.closest('[data-kit]')) { sheet.kit = t.closest('[data-kit]').dataset.kit || null; changed(); drawKit(); xiUI.draw(); box.querySelector(`[data-kit="${sheet.kit || ''}"]`)?.focus(); }
    else if (t.closest('[data-save]')) save();
    else if (t.closest('[data-copy]')) useLast();
    else if (t.closest('[data-sub-open]')) { picking = true; subMsg = ''; const w = Number(t.closest('[data-sub-open]').dataset.subWeek); if (w) pickWeek = w; drawSubmit(); $('#submit input[name="sub-week"]:checked', box)?.focus(); }
    else if (t.closest('[data-sub-cancel]')) { picking = false; subMsg = ''; drawSubmit(); $('#submit .ts-submit-btn', box)?.focus(); }
    else if (t.closest('[data-sub-go]')) submitFor(pickWeek);
    else if (t.closest('[data-withdraw]')) { e.preventDefault(); withdraw(Number(t.closest('[data-withdraw]').dataset.withdraw)); }
  });
  box.addEventListener('change', e => {
    if (e.target.name === 'sub-week') { pickWeek = Number(e.target.value); drawSubmit(); $('#submit input[name="sub-week"]:checked', box)?.focus(); return; }
  });
  // Leaving the page: send what's waiting rather than lose it.
  document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'dirty') save(); });

  xiUI.draw(); drawKit(); drawTactics(); drawSave(); drawDeadline(); drawCopy(); drawSubmit(); drawForm(); drawInfo();
  if (state === 'new') save();

  // The deadline counts down; once one passes, read the deadlines again until the database has locked that week.
  setInterval(async () => {
    if (document.hidden) return;
    const now = new Date();
    if (deadlines.some(d => new Date(d.locks_at) <= now && !d.locked_at)) {
      const r = await ok(c.from('deadlines').select('*').order('locks_at'));
      if (!r.error) deadlines = r.data || [];
    }
    drawDeadline(now); if (!picking) { drawSubmit(now); drawCopy(); }
  }, 30000);
}
