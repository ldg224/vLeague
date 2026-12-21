// The match page's Predicted Lineup card (WR-32): both clubs' XIs on one pitch, the home side on the left half and the away side on the right
// (home above away on a phone), each player a portrait in his club's colours with his number and surname under it, a bar of crest, name, formation and team value
// above, and the coaches below.
//   loadLineups(fx, season, rows) -> { home, away, kits } once: each side is { sheet, locked }; kits are small shirt pictures (data URLs)
//   lineupCard(L, ctx)            -> the card's html. ctx = { season, club(code) -> clubs row | undefined, team(code) -> team, crest(team, px) -> html,
//                                  stats: Map of player id -> season totals (js/season-stats.js), view: 'rating' | 'season' | 'ratings' | 'value' }
// Three views of the same pitch (WR-33), picked with the pills: Average rating (season average match rating as a badge, red under 5.0, orange under 7.0, green from 7.0,
// blue with a star for the standout), Season stats (apps, goals and assists under the name), Ratings (attack and defence badges) and Value (the editor's
// value under the shirt). S-36 (16 Nov 2026) replaced Contributions with Season stats and Ratings.
// LINEUP RULE (changed by the user, 15 Oct 2026): a club's XI appears as soon as it SUBMITS a team sheet (submitted_lineups(), formation, XI,
// captain and kit only; the portraits wear that kit from then on, user 18 Oct 2026), and from the lock on the locked sheet (week_sheets) is used. A club that has not submitted keeps an empty half-pitch saying so until the
// lock; then it shows the random XI the lock picked for it (week_sheets.random, 0080: submit or it's random, user 3 Nov 2026). Unsubmitted drafts are never shown.
// BOOSTED CAPTAIN (S-33, the user, 4 Nov 2026): a club sees its own boost as soon as it submits, read from its own submitted sheet. Everyone else, the office included, sees it from the lock.
// MATCH ITEMS (S-53, 0104) follow the same rule: the item's badge sits on its player (or by the club's name, for a whole-team item).
import { db } from './auth.js';
import { FORMATIONS, DEFAULT_FORMATION, autoLineup, spotsOf, cleanShape } from './pitch.js';
import { loadKits, loadFixtureKits, matchKits } from './kits-data.js';
import { kitSprite, kitChest, startDesign } from './kit.js';
import { onColour } from './club-colour.js';
import { esc } from './member.js';
import { icon } from './icons.js';
import { captainMark } from './match-marks.js';
import { portrait } from './portrait.js';
import { plink } from './player-link.js';
import { itemSvg, ITEMS } from './advent.js';

const image = url => new Promise(res => { if (!url) return res(null); const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = () => res(null); i.src = url; });
const filled = row => Boolean(row && row.lineup && Object.keys(row.lineup).length);

// A submitted line-up, with the boost added only when it is the viewer's own club's sheet.
export const withOwnBoost = (row, own, mine) => {
  if (!(row && mine && row.club === mine && own?.club === mine)) return row;
  const out = own.sheet?.boost === true ? { ...row, boost: true } : row;
  return own.sheet?.items && typeof own.sheet.items === 'object' ? { ...out, items: own.sheet.items } : out;   // S-53: and its own item
};

// S-53 (0104): a sheet's match item as { item, player }: the player it is on (the keeper in goal for the gloves, the captain for the Golden Captain),
// or null for a whole-team item. `played` (the result's summary.items for the club), once there is one, leaves off an item that didn't play.
export function sheetItem(sheet, played = null) {
  const v = sheet?.items, k = v && typeof v === 'object' ? Object.keys(v).find(x => ITEMS[x]) : null;
  if (!k || (Array.isArray(played) && !played.includes(k))) return null;
  const pid = ['sports_drink', 'golden_boots'].includes(k) ? v[k] : k === 'golden_captain' ? sheet.captain : k === 'keeper_gloves' ? sheet.lineup?.GK : null;
  return { item: k, player: pid != null ? String(pid) : null };
}
export const itemOnPlayer = (it, id) => (it?.player && it.player === String(id) ? `<span class="ml-it" title="${esc(ITEMS[it.item].name)}"><span class="sr-only">${esc(ITEMS[it.item].name)}</span>${itemSvg(it.item, 'ml-it-pic')}</span>` : '');
export const itemInBar = it => (it ? `<span class="ml-it-bar" title="Item: ${esc(ITEMS[it.item].name)}"><span class="sr-only">Item: ${esc(ITEMS[it.item].name)}</span>${itemSvg(it.item, 'ml-it-pic')}</span>` : '');

// fake (localhost preview only): a club with no locked sheet gets the best XI the squad can make, to look at the pitch with both halves full.
// mine: the viewer's club code, for withOwnBoost.
export async function loadLineups(fx, season, rows, { fake = false, mine = null } = {}) {
  const c = await db(), now = new Date();
  const [dl, ws, sub, kits, own, editorKits] = await Promise.all([
    c.from('deadlines').select('week, locks_at, locked_at').eq('week', fx.week).maybeSingle().then(r => r.data || null).catch(() => null),
    c.from('week_sheets').select('club, formation, captain, lineup, kit, submitted, random, boost, shape, items').eq('week', fx.week).in('club', [fx.home, fx.away]).then(r => r.data || []).catch(() => []),
    c.rpc('submitted_lineups', { p_week: fx.week, p_clubs: [fx.home, fx.away] }).then(r => r.data || []).catch(() => []),   // submitted, not yet locked
    loadKits(),
    mine && [fx.home, fx.away].includes(mine) ? c.from('submitted_sheets').select('club, sheet').eq('week', fx.week).eq('club', mine).maybeSingle().then(r => r.data || null).catch(() => null) : null,
    loadFixtureKits(fx.id, fx.home, fx.away),
  ]);
  const open = Boolean(dl && (dl.locked_at || new Date(dl.locks_at) <= now));   // the week's line-ups have locked
  const known = new Set((season.players || []).map(p => String(p.id)));
  const sheetOf = code => { const r = open ? ws.find(x => x.club === code && (x.submitted || x.random)) : withOwnBoost(sub.find(x => x.club === code), own, mine); return filled(r) && Object.values(r.lineup).some(id => known.has(String(id))) ? r : null; };
  const made = (code, f) => ({ club: code, formation: f, lineup: autoLineup(f, (season.players || []).filter(p => p.team === code)) });
  const sides = season.demoSheets   // the demo (js/demo-match.js): every club has locked its team
    ? { home: season.demoSheets[fx.home] || null, away: season.demoSheets[fx.away] || null }
    : { home: sheetOf(fx.home) || (fake ? made(fx.home, '4-4-2') : null), away: sheetOf(fx.away) || (fake ? made(fx.away, '4-3-3') : null) };
  const colours = { [fx.home]: rows.find(r => r.code === fx.home)?.colour, [fx.away]: rows.find(r => r.code === fx.away)?.colour };
  const wear = matchKits(kits, fx.home, fx.away, colours, { [fx.home]: sides.home?.kit, [fx.away]: sides.away?.kit, ...editorKits });   // the Editor's choice for this match wins over a team's own pick
  const pics = await shirts(fx, wear, colours, side => sides[side]);
  return { home: { sheet: sides.home, locked: open }, away: { sheet: sides.away, locked: open }, kits: pics };
}

// The shirts each side wears, drawn for the pitch, the portraits and the bar. wear: matchKits(); shown(side): false for a club whose XI is not shown.
export async function shirts(fx, wear, colours, shown = () => true) {
  const pics = {};
  await Promise.all(['home', 'away'].map(async side => {
    pics[side] = {};
    const code = fx[side];
    await Promise.all(['field', 'gk'].map(async role => {
      if (!shown(side)) return;   // nothing to dress for a club whose XI is not shown
      const k = wear[side][role] || (role === 'field' ? { design: startDesign({ code, colour: colours[code], name: code }) } : null);
      if (!k) return;
      try {
        const [art, logo] = await Promise.all([image(k.artUrl), image(k.logoUrl)]);
        pics[side][role] = kitSprite({ ...k.design, text: { name: '', number: '', colour: '' } }, { art, logo }, 96).toDataURL();
        pics[side][`${role}Chest`] = kitChest(k.design, { art, logo });
        if (role === 'field') {   // the chest of the shirt, square, for the round badge in the bar
          const sprite = kitSprite({ ...k.design, text: { name: '', number: '', colour: '' } }, { art, logo }, 96), q = document.createElement('canvas');
          q.width = q.height = sprite.width; q.getContext('2d').drawImage(sprite, 0, 12, sprite.width, sprite.width, 0, 0, q.width, q.height);
          pics[side].badgeArt = q.toDataURL();
        }
      } catch { /* a kit that won't draw falls back to the club-colour disc */ }
    }));
    // the little shirt in the bar shows which kit the club picked; the portraits on the pitch wear it as soon as the club submits (user, 18 Oct 2026), before the lock too
    const badge = pics[side].badgeArt || null;
    pics[side] = (({ badgeArt, ...rest }) => ({ ...rest, badge }))(pics[side]);
  }));
  return pics;
}

// ---- small pieces
export const money = v => {
  const n = Number(v) || 0;
  return n >= 1e6 ? `$${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M` : `$${Math.round(n / 1e3)}K`;
};
export const surname = n => { const w = String(n || '').trim().split(/\s+/); return w.length > 1 ? w.slice(1).join(' ') : w[0] || ''; };
// A player's portrait for this match page, in his club's colours (js/portrait.js), or '' for a player the league has no portrait data for.
// `chest` is the chest of the club's real kit for the match (loadLineups' kits), once the line-up has locked.
export const faceOf = (p, code, ctx, chest) => (p ? `<span class="ml-face">${portrait(p, { code, colour: ctx.club(code)?.colour || ctx.team(code)?.colour, colour2: ctx.club(code)?.colour2, chest }, undefined, true)}</span>` : '');
// The label under a player: his shirt number beside his surname, and the captain's armband first.
export const nameTag = (cap, number, name) => `${cap}${number != null && number !== '' ? `<i>${esc(number)}</i> ` : ''}${esc(surname(name))}`;
export const initials = n => String(n || '?').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();

export const VIEWS = [['rating', 'Average rating'], ['season', 'Season stats'], ['ratings', 'Ratings'], ['value', 'Value']];
// Season stats (S-36): games played, then goals and assists when there are any ("9 apps · 3G 2A").
export const seasonLine = st => {
  const apps = st?.apps || 0, ga = [st?.g ? `${st.g}G` : '', st?.a ? `${st.a}A` : ''].filter(Boolean).join(' ');
  return `<span class="ml-s"><span>${apps} app${apps === 1 ? '' : 's'}</span>${ga ? `<span class="ml-s-ga">${ga}</span>` : ''}</span>`;
};
// Ratings (S-36): the player's attack and defence ratings (1 to 10), each coloured as the average rating is: green from 7, orange from 5, red under.
const tone = v => (v >= 7 ? 'hi' : v >= 5 ? 'lo' : 'bad');
export const ratingBadges = p => `<span class="ml-ad"><b class="ml-r is-${tone(p.offense)}" aria-label="Attack ${p.offense}">ATT ${p.offense}</b><b class="ml-r is-${tone(p.defense)}" aria-label="Defence ${p.defense}">DEF ${p.defense}</b></span>`;
export const STAR = '<svg class="ml-star" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m12 2.8 2.7 5.8 6.3.7-4.7 4.3 1.3 6.2L12 16.6l-5.6 3.2 1.3-6.2L3 9.3l6.3-.7z"/></svg>';
const avgOf = (stats, id) => { const r = stats?.get(String(id)); return r && r.apps ? r.ratingSum / r.apps : null; };

export const PITCH_H = '<svg class="ml-lines is-h" viewBox="0 0 105 68" preserveAspectRatio="none" aria-hidden="true" focusable="false"><rect x="1" y="1" width="103" height="66"/><line x1="52.5" y1="1" x2="52.5" y2="67"/><circle cx="52.5" cy="34" r="9.15"/>'
  + '<rect x="1" y="13.84" width="16.5" height="40.32"/><rect x="1" y="24.84" width="5.5" height="18.32"/><rect x="87.5" y="13.84" width="16.5" height="40.32"/><rect x="98.5" y="24.84" width="5.5" height="18.32"/></svg>';
export const PITCH_V = '<svg class="ml-lines is-v" viewBox="0 0 68 105" preserveAspectRatio="none" aria-hidden="true" focusable="false"><rect x="1" y="1" width="66" height="103"/><line x1="1" y1="52.5" x2="67" y2="52.5"/><circle cx="34" cy="52.5" r="9.15"/>'
  + '<rect x="13.84" y="1" width="40.32" height="16.5"/><rect x="24.84" y="1" width="18.32" height="5.5"/><rect x="13.84" y="87.5" width="40.32" height="16.5"/><rect x="24.84" y="98.5" width="18.32" height="5.5"/></svg>';

// One side's players, placed on the whole pitch by --x (across) and --y (up the pitch from the own goal), as the team sheet's slots give them.
function players(side, L, ctx, cls, star) {
  const sheet = L[side].sheet, it = sheetItem(sheet);
  // S-49: a manager's own shape moves the spots (the formation still names the slots).
  const formation = FORMATIONS[sheet.formation] ? sheet.formation : DEFAULT_FORMATION, slots = spotsOf(formation, cleanShape(formation, sheet.shape));
  const byId = new Map((ctx.season.players || []).map(p => [String(p.id), p]));
  const code = ctx.code[side], team = ctx.team(code), colour = ctx.club(code)?.colour || team.colour;
  return Object.entries(sheet.lineup).filter(([slot]) => slots[slot]).map(([slot, id]) => {
    const p = byId.get(String(id)); if (!p) return '';
    const gk = slots[slot].want === 'GK', k = L.kits[side], face = faceOf(p, code, ctx, k?.[gk ? 'gkChest' : 'fieldChest'] || k?.fieldChest);
    const isCap = String(sheet.captain) === String(id), boosted = isCap && sheet.boost, cap = isCap ? captainMark(boosted) : '';
    const st = ctx.stats?.get(String(id)), avg = avgOf(ctx.stats, id);
    let mark = '';
    if (ctx.view === 'rating' && avg != null) {
      const top = String(id) === star;
      mark = `<b class="ml-r is-${top ? 'star' : avg >= 7 ? 'hi' : avg >= 5 ? 'lo' : 'bad'}" aria-label="Average rating ${avg.toFixed(1)}${top ? ', the standout' : ''}">${avg.toFixed(1)}${top ? STAR : ''}</b>`;
    } else if (ctx.view === 'ratings' && p.offense != null) {
      mark = ratingBadges(p);
    }
    const worth = ctx.view === 'value' ? `<b class="ml-v" aria-label="Value ${esc(money(p.value))}">${esc(money(p.value))}</b>` : '';
    return `<li class="ml-p ${cls}${boosted ? ' is-boosted' : ''}" style="--x:${slots[slot].x.toFixed(1)};--y:${slots[slot].y.toFixed(1)}" data-id="${esc(id)}"><span class="ml-av">${face}${mark}${worth}${itemOnPlayer(it, id)}</span>`
      + `<span class="ml-n">${plink(id, nameTag(cap, p.number, p.name))}</span>${ctx.view === 'season' ? seasonLine(st) : ''}</li>`;
  }).join('');
}

function bar(side, L, ctx) {
  const code = ctx.code[side], team = ctx.team(code), sheet = L[side].sheet;
  const value = sheet ? (ctx.season.players || []).filter(p => Object.values(sheet.lineup).map(String).includes(String(p.id))).reduce((s, p) => s + (Number(p.value) || 0), 0) : null;
  const name = ctx.club(code)?.short_name || ctx.club(code)?.name || team.name;
  const chip = value != null ? `<span class="ml-chip" title="Team value">${esc(money(value))}</span>` : '';
  const shirt = L.kits[side]?.badge ? `<img class="ml-kit" src="${L.kits[side].badge}" alt="" title="${esc(name)} kit: ${esc({ home: 'home', away: 'away', special: 'special', special2: 'special 2', special3: 'special 3', special4: 'special 4' }[sheet.kit] || 'default')}">` : '';
  const fm = sheet && FORMATIONS[sheet.formation] ? sheet.formation : DEFAULT_FORMATION;
  // S-49: the bar has no room for "own shape" beside the club name (it squeezed the name away on desktop); the pitch shows the spots, the title says it.
  const shape = sheet ? esc(fm) : '', own = sheet && cleanShape(fm, sheet.shape) ? ` title="${esc(fm)}, own shape"` : '';
  const form = !sheet ? '' : sheet.random ? `<span class="ml-form" title="No team sheet submitted, so the XI was picked at random">${shape} · Random XI</span>` : `<span class="ml-form"${own}>${shape}</span>`;
  const item = itemInBar(sheet && sheetItem(sheet, ctx.played?.[code]));
  return `<div class="ml-side is-${side}">${side === 'home' ? `${chip}${ctx.crest(team, 32)}<b>${esc(name)}</b>${shirt}${item}${form}` : `${form}${item}${shirt}<b>${esc(name)}</b>${ctx.crest(team, 32)}${chip}`}</div>`;
}

export function coach(side, ctx) {
  const code = ctx.code[side], name = ctx.club(code)?.manager_name || '';
  if (!name) return '<span></span>';
  const colour = ctx.club(code)?.colour || ctx.team(code).colour;
  return `<span class="ml-coach is-${side}"><i class="ml-disc" style="--c:${esc(colour)};--on:${esc(onColour(colour))}" aria-hidden="true">${esc(initials(name))}</i><b>${esc(name)}</b></span>`;
}

export function lineupCard(L, ctx) {
  ctx = { ...ctx, code: ctx.code };
  // The standout: the best average rating among the players shown on the pitch (blue, with a star).
  const shown = ['home', 'away'].flatMap(s => (L[s].sheet ? Object.values(L[s].sheet.lineup).map(String) : []));
  const best = shown.map(id => [id, avgOf(ctx.stats, id)]).filter(x => x[1] != null).sort((a, b) => b[1] - a[1])[0];
  const star = best ? best[0] : null;
  const pills = `<nav class="ml-pills sc-toggle" aria-label="Lineup view">${VIEWS.map(([k, l]) => `<button type="button" data-lview="${k}" aria-pressed="${k === ctx.view}">${esc(l)}</button>`).join('')}</nav>`;
  const half = side => (L[side].sheet ? '' : `<div class="ml-empty is-${side}">${icon('lock')}<b>Lineup not submitted yet</b><span>It shows as soon as the club submits its team. Without one, a random XI is picked at the lock.</span></div>`);
  return `<section class="lg-card ml" aria-labelledby="ml-h">
    <div class="ml-bar">${bar('home', L, ctx)}<h2 id="ml-h">Predicted lineup</h2>${bar('away', L, ctx)}</div>
    ${pills}
    <div class="ml-pitch" role="group" aria-label="Predicted line-ups on a pitch">${PITCH_H}${PITCH_V}
      <ul class="ml-xi">${L.home.sheet ? players('home', L, ctx, 'is-home', star) : ''}${L.away.sheet ? players('away', L, ctx, 'is-away', star) : ''}</ul>
      ${half('home')}${half('away')}
    </div>
    <div class="ml-coaches">${coach('home', ctx)}<b>Coach</b>${coach('away', ctx)}</div>
  </section>`;
}
