// The items clubs won in the Advent calendar (S-53, December 2026). The calendar itself was taken off the site on 25 December 2026 (it is in the code up to
// 1.80.1); the items last all season, used on the team sheet (js/club.js) and shown on match line-ups (js/match-lineup.js).
//   ITEMS[item]                { name, does, kind: 'sheet' | 'now' | 'look' }
//   itemSvg(item, cls)         its picture
//   myItems(items, uses)       a club's items grouped by kind: [{ item, count, used }] (uses: my_item_uses)
//   itemsCardHtml(items, { uses })   the Items card on the club page
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ESC[c]);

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

// The Items card on the club page, beside the team sheet, where they are used. Coins go straight to the Stakes wallet, so they aren't listed.
const HATS_OFF = Date.parse('2026-12-26T00:00:00+11:00');   // the look items (Santa hats, festive goal graphic) end at the start of Boxing Day, Melbourne time (as advent_look_clubs, db 0107)
export function itemsCardHtml(items, { uses = null } = {}) {
  const list = myItems(items, uses);
  const status = g => g.item === 'boost_plus' ? '<span class="ad-st is-on">On your team sheet</span>'
    : g.item === 'santa_hats' || g.item === 'goal_graphic' ? (Date.now() < HATS_OFF ? '<span class="ad-st is-on">On in match videos</span>' : '<span class="ad-st">Over</span>')
    : g.item === 'kit_slot' ? '<a class="ad-st is-on" href="kits.html">Unlocked on Kits</a>'   // the fourth special kit, added on the Kits page (0106)
    : ITEMS[g.item].kind === 'sheet' ? `<span class="ad-st">${g.count - g.used ? `${g.count - g.used} to use` : 'All used'}</span>` : '<span class="ad-st">Coming soon</span>';
  const rows = list.map(g => `<li class="ad-item">${svg(g.item, 'ad-item-pic')}<div class="ad-item-t"><b>${esc(ITEMS[g.item].name)}${g.count > 1 ? ` <span class="ad-x">×${g.count}</span>` : ''}</b><span>${esc(ITEMS[g.item].does)}</span></div>${status(g)}</li>`).join('');
  const body = `<ul class="ad-items">${rows}</ul>`;
  const sheetNote = list.some(g => ITEMS[g.item].kind === 'sheet') ? '<p class="ad-note">Use match items on your team sheet: one item a match. They last all season, finals included.</p>' : '';
  return `<section class="lg-card ad-mine" aria-label="Items"><div class="lg-card-head"><h2>Items</h2></div>${body}${sheetNote}</section>`;
}
