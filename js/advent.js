// The Advent tab (S-53, the user, 29 Nov 2026): 24 doors, 1 to 24 December 2026; the tab shows from 1 December to Christmas Day and is gone on Boxing Day
// (the office sees it early, to check it). Door N opens only on N December, Melbourne time: a missed door is gone for good (the user, 29 Nov 2026).
// Each club has its own random order of the same 24 items, except doors 1, 12 and 24 (0109). The database does the rules (supabase/migrations/0103_advent.sql: advent_state, advent_open, club_items).
//
//   adventDay(date)            0 before 1 Dec 2026, 1..25 through Christmas Day, 26 from Boxing Day (Melbourne time), as advent_today() in the database
//   adventShows(date, office)  should the tab be there? 1..25, and for the office also before December
//   untilMidnight(date)        ms to the next Melbourne midnight, when the next door opens
//   ITEMS[item]                { name, does, kind: 'sheet' | 'now' | 'look', svg }
//   LAYOUT                     the order the doors sit in, scrambled as on a real calendar; 24 is the big gold one at the end
//   doorState(door, today)     'open' | 'ready' | 'missed' | 'locked'
//   myItems(items, uses)       a club's items grouped by kind: [{ item, count, used }] (uses: my_item_uses)
//   adventView(st)             the tab's html (string builders only, so the tests can run them without a browser)
//   mountAdvent(root, { preview }) -> { unmount() }   draws itself; one click handler; the countdown ticks through quietly()
import { icon } from './icons.js';
import { paint, quietly } from './paint.js';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ESC[c]);

const TZ = 'Australia/Melbourne';
const melb = d => Object.fromEntries(new Intl.DateTimeFormat('en-AU', { timeZone: TZ, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' })
  .formatToParts(d).filter(p => p.type !== 'literal').map(p => [p.type, Number(p.value)]));

export function adventDay(date = new Date()) {
  const m = melb(date), key = m.year * 10000 + m.month * 100 + m.day;
  if (key < 20261201) return 0;
  if (key > 20261225) return 26;
  return m.day;
}
// The teaser (the user, 29 Nov 2026): on 29 and 30 November, Melbourne time, everyone sees the tab counting down, and a popup on each visit points to it.
export function teaserDay(date = new Date()) { const m = melb(date); return m.year === 2026 && m.month === 11 && (m.day === 29 || m.day === 30) ? m.day : 0; }
export const adventShows = (date = new Date(), office = false) => { const t = adventDay(date); return t >= 1 && t <= 25 || ((office || teaserDay(date) > 0) && t === 0); };
export function untilMidnight(date = new Date()) {
  const m = melb(date);
  return ((24 - m.hour) * 3600 - m.minute * 60 - m.second) * 1000;
}
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const dayName = n => DAYS[new Date(Date.UTC(2026, 11, n)).getUTCDay()];

// The pictures behind the doors: drawn for the calendar on a 48 x 48 grid, outlined in the current colour (gold inside an open door).
const S = {
  coins: '<ellipse cx="18" cy="12" rx="10" ry="4"/><path d="M8 12v5c0 2.2 4.5 4 10 4s10-1.8 10-4v-5"/><path d="M8 17v5c0 2.2 4.5 4 10 4"/><path d="M8 22v5c0 2.2 4.5 4 10 4"/><circle cx="32" cy="31" r="10" class="f"/><path d="m32 25.5 1.7 3.4 3.7.5-2.7 2.6.7 3.7-3.4-1.8-3.4 1.8.7-3.7-2.7-2.6 3.7-.5z"/>',
  sports_drink: '<path d="M20 4h8v5h-8z"/><path d="M19 9h10l1 4c3 1.5 4 4 4 7v19a5 5 0 0 1-5 5H19a5 5 0 0 1-5-5V20c0-3 1-5.5 4-7z" class="f"/><path d="M14 22h20M14 34h20"/><path d="m25.5 24-4 5h5l-3.5 5"/>',
  keeper_gloves: '<path d="M16 44V31l-6-7a3 3 0 0 1 4.5-4l4.5 4.5" class="f"/><path d="M19 25V10a3 3 0 0 1 6 0v12"/><path d="M25 22V8a3 3 0 0 1 6 0v14"/><path d="M31 22V10a3 3 0 0 1 6 0v13"/><path d="M37 23v-7a3 3 0 0 1 6 0v12c0 7-4 12-10 13v3"/><path d="M16 37h17M16 44h17"/>',
  santa_hats: '<path d="M10 34c2-12 9-22 19-24 6-1 10 3 11 9" class="f"/><path d="M38 34c-1-6-3-11-6-14"/><circle cx="40" cy="22" r="4"/><rect x="6" y="34" width="36" height="8" rx="4"/>',
  oranges: '<circle cx="24" cy="26" r="16" class="f"/><circle cx="24" cy="26" r="11"/><path d="M24 15v22M13 26h22M16.2 18.2l15.6 15.6M31.8 18.2 16.2 33.8"/><path d="M24 10c0-3 2-5 5-6"/>',
  golden_boots: '<path d="M10 10h14v13l12 4c4 1.2 6 3.5 6 7v2H10z" class="f"/><path d="M10 36h32"/><path d="M14 36v5M22 36v5M30 36v5M38 36v5"/><path d="M24 16h-6M24 21h-6"/><path d="M38 5v6M35 8h6"/>',
  deadball_socks: '<path d="M16 4h14v22l8 7a6 6 0 0 1-8.5 8.5L17 31a6 6 0 0 1-1-3.5z" class="f"/><path d="M16 10h14M16 16h14"/>',
  team_talk: '<rect x="6" y="6" width="36" height="28" rx="3" class="f"/><path d="M24 34v8M16 42h16"/><path d="m12 12 5 5m0-5-5 5"/><circle cx="33" cy="26" r="3"/><path d="M18 21c4 6 9 7 12 5.5"/><path d="m27.5 23.5 2.7 3-3.7 1.2"/>',
  boost_plus: '<path d="M4 15c7-2.4 33-2.4 40 0v18c-7 2.4-33 2.4-40 0z" class="f"/><path d="M22 19.3a6.5 6.5 0 1 0 0 9.4"/><path d="m34 15.5-4.5 8.5h6l-4.5 8.5"/>',
  goal_graphic: '<path d="M4 40V10h40v30" class="f"/><path d="M4 10l6 6h28l6-6M10 16v24M38 16v24M10 26h28M19 16v24M29 16v24"/><circle cx="24" cy="34" r="5"/>',
  kit_slot: '<path d="M17 6h14l10 6-4 9-5-2v23H16V19l-5 2-4-9z" class="f"/><path d="M17 6a7 7 0 0 0 14 0"/><path d="M16 27h16"/>',
  golden_captain: '<path d="m11 15-1-11 7.5 5L24 2l6.5 7L38 4l-1 11z" class="f"/><path d="M4 19c7-2.4 33-2.4 40 0v18c-7 2.4-33 2.4-40 0z" class="f"/><path d="M28.5 23.3a6.5 6.5 0 1 0 0 9.4"/>',
};
export const itemSvg = (item, cls = 'ad-pic') => svg(item, cls);
// What the prize comes in (the user's design, 29 Nov 2026): a cardboard box for Coins, a chest for match items and looks, a glowing package for the big ones.
export const tier = item => item === 'coins' ? 'box' : ['boost_plus', 'kit_slot', 'golden_captain'].includes(item) ? 'pkg' : 'chest';
export const tierColour = t => ({ box: '#9fd3ff', chest: '#ffc65a', pkg: '#c38bff' }[t] || '#ffffff');
// Every item has its own logo (the user, 29 Nov 2026: "like the Boosted Captain has its own logo"), in the family of the Boosted Captain's C
// disc and the Stakes coin: a round disc in the item's own colours with a bold white mark. The two captain items use the Boosted Captain's
// own ring-and-core disc (blue to purple, and gold for the Golden Captain); Coins are the Stakes coin. One drawing for the lockers, the
// prize card, the calendar and the club page. ($ in a mark is the disc's dark colour, for detail cut into the white.)
const DISP = 'font-family="Archivo, \'Arial Black\', Arial, sans-serif" font-weight="900" font-stretch="125%"';
const LOGO = {
  coins: { c: ['#90caf9', '#1565c0'], ring: 'dash', mark: `<text x="24" y="33.5" text-anchor="middle" ${DISP} font-size="27" fill="#fff">S</text>` },
  sports_drink: { c: ['#5eead4', '#0e7490'], mark: '<path d="M28 3 11 27h11l-4 18 19-26H26z" fill="#fff"/>' },
  keeper_gloves: { c: ['#f0abfc', '#a21caf'], mark: '<rect x="15" y="20" width="24" height="17" rx="6" fill="#fff"/><rect x="16" y="8" width="6" height="18" rx="3" fill="#fff"/><rect x="23" y="5" width="6.5" height="20" rx="3.2" fill="#fff"/><rect x="30.5" y="7" width="6" height="18" rx="3" fill="#fff"/><rect x="37" y="12" width="5" height="15" rx="2.5" fill="#fff"/><rect x="6" y="19" width="6" height="15" rx="3" transform="rotate(-38 9 26.5)" fill="#fff"/><rect x="16" y="35" width="22" height="9" rx="2" fill="#fff"/><path d="M16 38.5h22" stroke="$" stroke-width="2"/>' },
  santa_hats: { c: ['#fca5a5', '#991b1b'], mark: '<path d="M8 33C10 20 17 10 28 8c7-1 11 3 11.5 10L35 21c-1.5-3.5-3.5-5.5-5.5-5.5 3 5 5 11 6 17.5z" fill="#fff"/><circle cx="39.5" cy="21" r="5" fill="#fff"/><rect x="4" y="32" width="40" height="10" rx="5" fill="#fff"/><path d="M8 32.5h32" stroke="$" stroke-width="2"/>' },
  oranges: { c: ['#fdba74', '#ea580c'], mark: '<circle cx="24" cy="25" r="17" fill="#fff"/><circle cx="24" cy="25" r="12.5" fill="none" stroke="$" stroke-width="2"/><path d="M24 12.5v25M11.5 25h25M15.2 16.2l17.6 17.6M32.8 16.2 15.2 33.8" stroke="$" stroke-width="2"/><path d="M24 8c0-3 2-5.5 6-6.5" stroke="#fff" stroke-width="3" stroke-linecap="round" fill="none"/>' },
  golden_boots: { c: ['#fde68a', '#c2790a'], mark: '<path d="M7 9h16v12l13 4c5 1.4 9 4.4 9 9v4H7z" fill="#fff"/><path d="M12 38v5M20 38v5M28 38v5M36 38v5" stroke="#fff" stroke-width="3.4" stroke-linecap="round"/><path d="M23 15h-7M23 20h-7" stroke="$" stroke-width="2.2" stroke-linecap="round"/>' },
  deadball_socks: { c: ['#f9a8d4', '#be185d'], mark: '<path d="M15 3h17v22l8 7.5a7 7 0 0 1-9.9 9.9L17 31.5a7 7 0 0 1-2-5z" fill="#fff"/><path d="M15 9h17M15 15h17" stroke="$" stroke-width="2.4"/>' },
  team_talk: { c: ['#cbd5e1', '#334155'], mark: '<path d="M8 6h32a4 4 0 0 1 4 4v20a4 4 0 0 1-4 4H23l-10 9v-9H8a4 4 0 0 1-4-4V10a4 4 0 0 1 4-4z" fill="#fff"/><path d="m11 12 6 6m0-6-6 6" stroke="$" stroke-width="2.6" stroke-linecap="round"/><circle cx="34" cy="25" r="3.6" fill="none" stroke="$" stroke-width="2.4"/><path d="M18 24c4 4.5 8.5 5.2 12 3.6" stroke="$" stroke-width="2.4" fill="none" stroke-linecap="round"/>' },
  boost_plus: { c: ['#4080ff', '#a04dff'], ring: 'core', pip: '+1', mark: `<text x="24" y="35.5" text-anchor="middle" ${DISP} font-size="31" fill="#fff">C</text>` },
  goal_graphic: { c: ['#86efac', '#15803d'], mark: `<text x="24" y="29" text-anchor="middle" ${DISP} font-size="12.5" fill="#fff" letter-spacing="-.3">GOAL</text><path d="M24 7v9M20 9l8 5M28 9l-8 5" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/><path d="M10 36h28" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>` },
  kit_slot: { c: ['#c4b5fd', '#6d28d9'], mark: `<path d="M17 4h14l11 6-4.5 10-5.5-2.2V44H16V17.8L10.5 20 6 10z" fill="#fff"/><text x="24" y="34" text-anchor="middle" ${DISP} font-size="13" fill="$">+1</text>` },
  dud: { c: ['#9ca3af', '#1f2937'], mark: '<path d="M9 30 14 17l10-6 11 3 6 11-2 11-12 6-13-3z" fill="#fff"/><path d="m14 17 7 9 14-12M21 26l-3 16M21 26l18 0" stroke="$" stroke-width="2" fill="none"/>' },   // a door the database shows as something else (0112)
  golden_captain: { c: ['#ffe58a', '#c98a12'], ring: 'core', mark: `<path d="m15 13-1.5-9 6 4.5L24 2l4.5 6.5 6-4.5-1.5 9z" fill="url(#$g)"/><text x="24" y="40" text-anchor="middle" ${DISP} font-size="27" fill="url(#$g)">C</text>` },
};
export const rarity = item => item === 'golden_captain' ? 'gold' : item === 'coins' ? 'common' : tier(item) === 'pkg' ? 'rare' : 'item';
let badgeN = 0;
function badgeBody(item, id) {
  const L = LOGO[item] || LOGO.coins, [a, b] = L.c, core = L.ring === 'core', dark = core ? '#0a0d1c' : b;
  const mark = L.mark.replace(/url\(#\$g\)/g, `url(#${id}g)`).replace(/"\$"/g, `"${dark}"`);
  return `<defs><linearGradient id="${id}g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>`
    + `<circle cx="32" cy="32" r="30" fill="url(#${id}g)"/>`
    + (core ? `<circle cx="32" cy="32" r="25.5" fill="#0a0d1c"/>` : '')
    + (L.ring === 'dash' ? '<circle cx="32" cy="32" r="24.5" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="2" stroke-dasharray="3 3"/>' : core ? '' : '<circle cx="32" cy="32" r="26.5" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1.4"/>')
    + (core ? '' : '<path d="M14 50 50 14" stroke="#fff" stroke-opacity=".12" stroke-width="9"/>')   // the glint, as on the Stakes coin
    + `<g transform="translate(15 15) scale(.7083)">${mark}</g>`
    + (L.pip ? `<circle cx="51" cy="51" r="10" fill="#fff" stroke="#0a0d1c" stroke-width="1.5"/><text x="51" y="55" text-anchor="middle" ${DISP} font-size="11" fill="#6a3cf0">${L.pip}</text>` : '');
}
export const svgUrl = item => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${badgeBody(item, 'b')}</svg>`)}`;
const svg = (item, cls = 'ad-pic') => `<svg class="${cls} ad-badge" viewBox="0 0 64 64" aria-hidden="true">${badgeBody(item, `adb${++badgeN}`)}</svg>`;

// kind: 'sheet' is picked on a team sheet for one match (one item a match; 0104); 'now' works straight away; 'look' changes how your club looks.
export const ITEMS = {
  coins: { name: 'Coins', does: 'For Stakes. Already in your wallet.', kind: 'now' },
  sports_drink: { name: 'Sports drink', does: 'One player plays at +0.5 attack and defence for one match.', kind: 'sheet' },
  keeper_gloves: { name: 'Keeper’s gloves', does: 'Your goalkeeper plays at +1 defence for one match.', kind: 'sheet' },
  santa_hats: { name: 'Santa hats', does: 'Your players wear Santa hats in the match video until Boxing Day.', kind: 'look' },
  oranges: { name: 'Half-time oranges', does: 'Your whole team plays at +0.2 in the second half of one match.', kind: 'sheet' },
  golden_boots: { name: 'Golden boots', does: 'One forward or midfielder plays at +1 attack for one match.', kind: 'sheet' },
  deadball_socks: { name: 'Dead-ball socks', does: 'Your penalty and free-kick takers are sharper for one match.', kind: 'sheet' },
  team_talk: { name: 'Team talk', does: 'Your whole team plays at +0.3 for the last 15 minutes of one match, while you’re losing.', kind: 'sheet' },
  boost_plus: { name: '+1 Boosted Captain', does: 'One more Boosted Captain use this season. It’s on your team sheet now.', kind: 'now' },
  goal_graphic: { name: 'Festive goal graphic', does: 'A snowy GOAL with your crest when you score, until Boxing Day.', kind: 'look' },
  kit_slot: { name: '+1 kit unlock', does: 'A fourth special kit to design and wear, for good.', kind: 'look' },
  golden_captain: { name: 'Golden Captain', does: 'For one match your captain plays at +2 attack and defence and the rest of your squad at +0.5, and the team never drops. Allowed in any round, finals and preseason included.', kind: 'sheet' },
};
// Short names for inside a door, where there's little room.
const SHORT = { keeper_gloves: 'Gloves', oranges: 'Oranges', deadball_socks: 'Socks', boost_plus: '+1 Boost', goal_graphic: 'Goal graphic', kit_slot: '+1 kit', golden_captain: 'Golden Captain', santa_hats: 'Santa hats', golden_boots: 'Golden boots', sports_drink: 'Sports drink', team_talk: 'Team talk' };
const itemName = (item, amount) => item === 'coins' ? `${Number(amount || 0).toLocaleString('en-AU')} Coins` : ITEMS[item]?.name || 'A surprise';
// What an opened door shows: the database may send its own name and text for it (shown_name, shown_does; 0112), else the item's.
const doorName = d => d.shown_name || itemName(d.item, d.amount);
const doorDoes = d => (d.shown_name ? d.shown_does || '' : ITEMS[d.item]?.does || '');

// Scrambled like a real calendar (five across; 24 takes the last two places).
export const LAYOUT = [7, 15, 2, 19, 11, 4, 22, 9, 13, 1, 17, 5, 20, 8, 14, 3, 12, 23, 6, 18, 10, 21, 16, 24];

export function doorState(door, today) {
  if (door.opened_at) return 'open';
  if (door.day === today) return 'ready';
  return door.day < today ? 'missed' : 'locked';
}

// `uses` (my_item_uses, 0104: [{ week, item }]) counts the spent ones; without it, used_week does.
export function myItems(items, uses = null) {
  const by = new Map();
  for (const r of items || []) {
    if (!ITEMS[r.item] || r.item === 'coins') continue;
    const g = by.get(r.item) || { item: r.item, count: 0, used: 0 };
    g.count++; if (!uses && r.used_week != null) g.used++;
    by.set(r.item, g);
  }
  for (const u of uses || []) { const g = by.get(u.item); if (g) g.used = Math.min(g.count, g.used + 1); }
  const order = Object.keys(ITEMS);
  return [...by.values()].sort((a, b) => order.indexOf(a.item) - order.indexOf(b.item));
}

const hm = ms => { const m = Math.max(1, Math.ceil(ms / 60000)), h = Math.floor(m / 60); return h ? `${h} h ${m % 60} m` : `${m} m`; };
export function countdown(st, now = new Date()) {
  const t = st.today, door = st.doors.find(d => d.day === t);
  if (t === 0) return { text: 'Opens Tuesday 1 December', ready: false };
  if (t >= 25) return { text: 'Merry Christmas', ready: false };
  if (door && !door.opened_at) return { text: `Door ${t} is ready`, ready: true };
  return t === 24 ? { text: 'All 24 doors are done', ready: false } : { text: `Next door in ${hm(untilMidnight(now))}`, ready: false };
}

function doorHtml(d, st) {
  const s = doorState(d, st.today), big = d.day === 24, it = d.item;
  const label = s === 'open' ? `Door ${d.day}: ${doorName(d)}` : s === 'ready' ? `Door ${d.day}, open it now` : s === 'missed' ? `Door ${d.day}, missed` : `Door ${d.day}, opens ${dayName(d.day)} ${d.day} December`;
  const cls = ['ad-door', `is-${s}`, big && 'is-big', st.just === d.day && 'is-just', st.shown === d.day && s === 'open' && 'is-shown', st.busy === d.day && 'is-busy'].filter(Boolean).join(' ');
  const inside = s === 'open' ? `<span class="ad-in">${svg(it)}<span class="ad-in-name">${esc(d.shown_name || (it === 'coins' ? `${d.amount}` : SHORT[it] || itemName(it)))}</span></span>` : '<span class="ad-in"></span>';
  const act = s === 'ready' ? 'open' : s === 'open' ? 'show' : '';
  return `<button type="button" class="${cls}" ${act ? `data-ad="${act}" data-day="${d.day}"` : 'disabled'} aria-label="${esc(label)}"${st.busy === d.day ? ' aria-busy="true"' : ''}>
    ${inside}<span class="ad-leaf" aria-hidden="true"><span class="ad-num">${d.day}</span>${big ? '<span class="ad-bow"></span>' : ''}${s === 'ready' ? '<span class="ad-tag">Open</span>' : s === 'missed' ? '<span class="ad-tag">Missed</span>' : ''}</span>
  </button>`;
}

// The strip under the board: the door just opened (or the one tapped), else what to do next.
function revealHtml(st) {
  const d = st.doors.find(x => x.day === st.shown && x.opened_at);
  if (d) {
    return `<div class="ad-reveal${d.day === 24 ? ' is-gold' : ''}${st.just === d.day ? ' is-just' : ''}" role="status">${svg(d.item, 'ad-reveal-pic')}<div class="ad-reveal-t"><p class="ad-reveal-k">Door ${d.day} · ${esc(dayName(d.day))} ${d.day} December</p>
      <h3>${esc(doorName(d))}</h3><p>${esc(doorDoes(d))}</p></div></div>`;
  }
  return '';   // nothing when no door is picked: the pill already says what's next (the user: "remove the crappy useless text")
}

// The club's items (S-53): shown on the club page beside the team sheet, where they are used (the user, 29 Nov 2026: the Advent tab is
// the calendar alone). Coins go straight to the Stakes wallet, so they aren't listed.
const HATS_OFF = Date.parse('2026-12-26T00:00:00+11:00');   // the look items (Santa hats, festive goal graphic) end at the start of Boxing Day, Melbourne time (as advent_look_clubs, db 0107)
export function itemsCardHtml(items, { calendarLink = false, uses = null } = {}) {
  const list = myItems(items, uses);
  const status = g => g.item === 'boost_plus' ? '<span class="ad-st is-on">On your team sheet</span>'
    : g.item === 'santa_hats' || g.item === 'goal_graphic' ? (Date.now() < HATS_OFF ? '<span class="ad-st is-on">On in match videos</span>' : '<span class="ad-st">Over</span>')
    : g.item === 'kit_slot' ? '<a class="ad-st is-on" href="kits.html">Unlocked on Kits</a>'   // the fourth special kit, added on the Kits page (0106)
    : ITEMS[g.item].kind === 'sheet' ? `<span class="ad-st">${g.count - g.used ? `${g.count - g.used} to use` : 'All used'}</span>` : '<span class="ad-st">Coming soon</span>';
  const rows = list.map(g => `<li class="ad-item">${svg(g.item, 'ad-item-pic')}<div class="ad-item-t"><b>${esc(ITEMS[g.item].name)}${g.count > 1 ? ` <span class="ad-x">×${g.count}</span>` : ''}</b><span>${esc(ITEMS[g.item].does)}</span></div>${status(g)}</li>`).join('');
  const body = rows ? `<ul class="ad-items">${rows}</ul>` : '<div class="sc-empty"><b>No items yet</b><span>Open today’s door in the Advent calendar to get your first one.</span></div>';
  const sheetNote = list.some(g => ITEMS[g.item].kind === 'sheet') ? '<p class="ad-note">Use match items on your team sheet: one item a match. They last all season, finals included.</p>' : '';
  return `<section class="lg-card ad-mine" aria-label="Items"><div class="lg-card-head"><h2>Items</h2>${calendarLink ? '<a href="league.html#advent">Advent calendar</a>' : ''}</div>${body}${sheetNote}</section>`;
}


const SPK_ON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/></svg>';
const SPK_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="m22 9-6 6"/><path d="m16 9 6 6"/></svg>';

export function adventView(st, now = new Date()) {
  if (st.error && !st.doors.length) return `<section class="lg-card" aria-label="Advent calendar"><div class="lg-card-head"><h2>Advent calendar</h2></div><div class="sc-empty"><b>The calendar didn’t load</b><span>${esc(st.error)}</span></div></section>`;
  const byDay = new Map(st.doors.map(d => [d.day, d])), cd = countdown(st, now);
  const left = st.today >= 1 && st.today <= 24 ? st.doors.filter(d => d.day > st.today || (d.day === st.today && !d.opened_at)).length : st.today === 0 ? 24 : 0;
  const opened = st.doors.filter(d => d.opened_at).length;
  return `<div class="ad ad-full">
    <section class="lg-card ad-cal" aria-label="Advent calendar">
      <div class="lg-card-head"><h2>Advent calendar</h2><span class="ad-head-r">${st.three ? `<button type="button" class="ad-snd" data-ad="sound" aria-pressed="${st.sound ? 'true' : 'false'}" aria-label="Sound" title="${st.sound ? 'Sound on' : 'Sound off'}">${st.sound ? SPK_ON : SPK_OFF}</button>` : ''}<span class="ad-pill${cd.ready ? ' is-ready' : ''}" data-ad-clock>${esc(cd.text)}</span></span></div>
      ${st.three ? '<div class="ad-3d-slot"></div>' : ''}
      <div class="ad-board${st.loading ? ' is-loading' : ''}${st.three ? ' is-behind' : ''}">
        <div class="ad-snow" aria-hidden="true"></div>
        <div class="ad-board-head"><p class="ad-title">vLeague <b>Advent</b></p><p class="ad-sub">${opened} opened · ${left} to come</p></div>
        <div class="ad-grid">${LAYOUT.map(n => doorHtml(byDay.get(n) || { day: n }, st)).join('')}</div>
      </div>
      ${st.msg ? `<p class="ad-msg${st.msg.bad ? ' is-bad' : ''}" role="alert">${esc(st.msg.text)}</p>` : ''}
      ${revealHtml(st)}
    </section></div>`;
}

// Made-up state for screenshots on localhost (league.html?preview&advent=7#advent): doors before that day opened, except door 3 (missed).
export function previewState(today) {
  const doors = LAYOUT.slice().sort((a, b) => a - b).map(day => ({ day, opened_at: day < today && day !== 3 && day <= 24 ? '2026-12-01T00:00:00Z' : null, item: null, amount: null }));
  const DAYITEM = ['sports_drink', 'coins', 'keeper_gloves', 'santa_hats', 'oranges', 'coins', 'golden_boots', 'sports_drink', 'deadball_socks', 'coins', 'team_talk', 'boost_plus', 'goal_graphic', 'sports_drink', 'coins', 'keeper_gloves', 'oranges', 'kit_slot', 'golden_boots', 'coins', 'deadball_socks', 'team_talk', 'sports_drink', 'golden_captain'];
  const AMT = { 2: 250, 6: 250, 10: 500, 15: 250, 20: 500 };
  for (const d of doors) { d.item = DAYITEM[d.day - 1]; d.amount = AMT[d.day] || 1; }
  const items = doors.filter(d => d.opened_at && d.item !== 'coins').map(d => ({ item: d.item, used_week: null }));
  return { doors, items, preview: { DAYITEM, AMT } };
}

export function mountAdvent(root, { preview = null, onDue } = {}) {
  const st = { today: 0, doors: [], items: [], loading: true, busy: null, just: null, shown: null, msg: null, error: '', three: false, sound: true };
  let gone = false, timer = 0, lastDay = -1, room = null, lib = null, sfx = null;
  const stage = document.createElement('div'); stage.className = 'ad-stage';
  const draw = () => {
    if (gone) return;
    const a = document.activeElement, was = a?.closest?.('.ad') && a.dataset.day;
    paint(root, adventView(st));
    const slot = root.querySelector('.ad-3d-slot');
    if (slot && stage.parentNode !== slot) slot.append(stage);
    if (was) root.querySelector(`.ad-door[data-day="${was}"]`)?.focus({ preventScroll: true });
    onDue?.(st.today >= 1 && st.today <= 24 && !st.doors.find(d => d.day === st.today)?.opened_at);
  };
  const rpc = async (name, args) => { const { db } = await import('./auth.js');
    const { data, error } = await (await db()).rpc(name, args); if (error) throw error; return data; };
  const load = async () => {
    try {
      if (preview != null) {
        const p = previewState(preview); st.today = preview; st.doors = p.doors; st.items = p.items; st.preview = p.preview;
      } else {
        const { db } = await import('./auth.js');
        const [doors, items] = await Promise.all([rpc('advent_state'), (await db()).from('club_items').select('item, used_week, source').then(r => { if (r.error) throw r.error; return r.data || []; })]);
        st.today = doors?.[0]?.today ?? adventDay();
        st.doors = (doors || []).map(d => ({ day: d.day, opened_at: d.opened_at, item: d.opened_at ? d.item : null, amount: d.opened_at ? d.amount : null, shown_name: d.opened_at ? d.shown_name || null : null, shown_does: d.opened_at ? d.shown_does || null : null }));
        st.items = items;
      }
      st.error = '';
      if (st.shown == null) st.shown = st.doors.find(d => d.day === st.today && d.opened_at)?.day ?? null;
    } catch { st.error = 'Check your connection and refresh the page.'; }
    st.loading = false; lastDay = adventDay(); draw();
    room?.update(st.doors, st.today);
  };
  // Asks the database to open a door (or makes one up in the preview).
  const ask = async day => {
    if (st.preview) return { day, item: st.preview.DAYITEM[day - 1], amount: st.preview.AMT[day] || 1 };
    const got = (await rpc('advent_open', { p_day: day }))?.[0];
    if (!got) throw new Error('That door didn’t open. Try again.');
    return got;
  };
  const opened = (day, got) => {
    const d = st.doors.find(x => x.day === day);
    Object.assign(d, { opened_at: new Date().toISOString(), item: got.item, amount: got.amount, shown_name: got.shown_name || null, shown_does: got.shown_does || null });
    if (ITEMS[got.item] && got.item !== 'coins') st.items = [...st.items, { item: got.item, used_week: null }];
    st.shown = day;
  };
  const failMsg = e => ({ text: e?.message && !/fetch|network/i.test(e.message) ? e.message : 'That door didn’t open. Check your connection and try again.', bad: true });
  // The flat calendar's open (no 3D): the door swings and the strip below says what was in it.
  const openFlat = async day => {
    if (st.busy) return;
    st.busy = day; st.msg = null; draw();
    try {
      const got = await ask(day);
      opened(day, got); st.just = day;
      setTimeout(() => { if (st.just === day) { st.just = null; quietly(draw); } }, 2600);
    } catch (e) {
      st.msg = failMsg(e);
      if (/already opened|could only be opened/.test(e?.message || '')) load();
    }
    st.busy = null; draw();
    root.querySelector(`.ad-door[data-day="${day}"]`)?.focus({ preventScroll: true });
  };
  const open = day => (room ? room.open(day) : openFlat(day));
  const onClick = e => {
    const b = e.target.closest('[data-ad]');
    if (!b) return;
    const day = Number(b.dataset.day);
    if (b.dataset.ad === 'open') open(day);
    else if (b.dataset.ad === 'show') { st.shown = day; st.just = null; st.msg = null; draw(); }
    else if (b.dataset.ad === 'sound') { st.sound = !st.sound; sfx?.setSound(st.sound); draw(); }
  };
  root.addEventListener('click', onClick);
  // The pill counts down to midnight; at midnight the next door is ready, so the state is read again.
  const tick = () => {
    if (gone) return;
    if (preview == null && adventDay() !== lastDay && !room?.busy()) { load(); return; }
    const el = root.querySelector('[data-ad-clock]'), cd = countdown(st);
    if (el && el.textContent !== cd.text) quietly(() => { el.textContent = cd.text; el.classList.toggle('is-ready', cd.ready); });
  };
  timer = setInterval(tick, 20000);
  draw();
  // The locker room: loaded alongside the doors; if three.js or WebGL can't be had, the flat calendar stays (?flat forces it, to compare).
  const three = (async () => {
    if (new URLSearchParams(location.search).has('flat')) return;
    const [m3, mshow, msnd, l] = await Promise.all([import('./advent-3d.js'), import('./advent-show.js'), import('./advent-sound.js'), import('./advent-three.js').then(m => m.loadThree())]);
    lib = l; sfx = msnd; st.sound = msnd.soundOn();
    await loaded;
    st.three = true; draw();
    room = await m3.mountLockerRoom(stage, {
      doors: st.doors, today: st.today, tier, tierColour, iconUrl: svgUrl,
      open: async day => { st.msg = null; return ask(day); },
      sound: (n, a) => msnd.sound(n, a),
      reveal: (day, got, t, model) => mshow.playReveal(lib, { model, tier: t, colour: got.item === 'golden_captain' ? '#ffd56b' : tierColour(t), day, name: doorName(got), does: doorDoes(got), iconSvg: svg(got.item, 'adx-pic'), sound: (n, a) => msnd.sound(n, a) })
        .then(() => { opened(day, got); draw(); }),
      failed: e => { st.msg = failMsg(e); draw(); if (/already opened|could only be opened/.test(e?.message || '')) load(); },
      show: day => { st.shown = day; st.just = null; st.msg = null; draw(); },
      nudge: (day, state) => { st.msg = { text: state === 'missed' ? `Locker ${day} was missed: it could only be opened on ${day} December.` : `Locker ${day} opens on ${dayName(day)} ${day} December.`, bad: false }; draw(); },
    });
    if (!room) { st.three = false; stage.remove(); draw(); }
  })().catch(e => { console.error('advent 3d failed', e); st.three = false; draw(); });
  const loaded = load();
  return { unmount() { gone = true; clearInterval(timer); root.removeEventListener('click', onClick); three.then(() => room?.destroy()); } };
}

// ---- the teaser popup (29 and 30 November) ----
// Once per visit (a browser session), on the league page: "Opens Tuesday" on Sunday, "Opens tomorrow" on Monday, with a button to the tab.
const TEASER_KEY = 'vl-advent-teaser';
export function teaserHtml(day) {
  const when = day === 30 ? 'Opens tomorrow' : 'Opens Tuesday';
  return `<dialog class="ad-tz" aria-labelledby="ad-tz-t">
    <div class="ad-tz-top" aria-hidden="true"><span class="ad-tz-snow"></span>${icon('snowflake')}</div>
    <div class="ad-tz-body">
      <p class="ad-tz-when">${when} · 1 December</p>
      <h2 id="ad-tz-t">Advent calendar</h2>
      <p class="ad-tz-text">24 lockers, one for each day to Christmas Eve. Open today’s door for match items, Coins and, on the 24th, the grand prize. Miss a day and that door is gone.</p>
      <div class="ad-tz-acts"><a class="ad-tz-go" href="#advent" data-tz-go>See the calendar</a><button type="button" class="ad-tz-later" data-tz-close>Later</button></div>
    </div>
  </dialog>`;
}
export function showTeaser({ day = teaserDay(), force = false } = {}) {
  if (!day) return;
  if (!force) try { if (sessionStorage.getItem(TEASER_KEY)) return; sessionStorage.setItem(TEASER_KEY, '1'); } catch { /* private mode: show it */ }
  const wrap = document.createElement('div');
  wrap.innerHTML = teaserHtml(day);
  const dlg = wrap.firstElementChild;
  document.body.append(dlg);
  dlg.addEventListener('click', e => { if (e.target === dlg || e.target.closest('[data-tz-close], [data-tz-go]')) dlg.close(); });
  dlg.addEventListener('close', () => dlg.remove());
  dlg.showModal();
  dlg.querySelector('[data-tz-go]')?.focus({ preventScroll: true });
}
