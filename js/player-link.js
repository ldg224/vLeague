// Player names that open the player popup (js/player-overlay.js). A name is a quiet link: no colour, no underline (css/site.css, .plk); the page
// wires one listener for all of them, so a renderer only has to wrap the name.
//   plink(id, html)             -> html wrapped so a click or Enter opens that player's popup; html as it is when there is no id
//   statsBtn(id, name)          -> a small button that opens the popup, to put beside (never inside) a row whose own tap does something else: picking a player,
//                                  playing a clip. Wrap the pair in class="has-ps"
//   nameLinker(players)         -> fn(html): links every player named in a piece of text (news, insights, the league bot). Full names, and after a full name
//                                  his surname on its own. Leaves tags, links and buttons alone
//   wirePlayerLinks({ open })   -> once per page (chrome() in js/member.js does it); `open(id)` defaults to the popup, loaded only when first needed
// A span, not an <a>: a name often sits inside a row that is already a link (a match row, a table row) and links cannot be nested. The listener runs first
// (capture) and stops the row's own click, so tapping a name opens the player and tapping anywhere else opens the row.
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ESC[c]);
export const plink = (id, html) => (id == null || id === '' ? html : `<span class="plk" role="link" tabindex="0" data-pid="${esc(id)}">${html}</span>`);

export const statsBtn = (id, name) => `<button type="button" class="ps-b" data-pid="${esc(id)}" aria-label="${esc(name)}’s stats" title="Stats"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3v16a2 2 0 0 0 2 2h16M18 17V9M13 17V5M8 17v-3"/></svg></button>`;

const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const finder = words => new RegExp(`(?<![\\p{L}\\p{N}])(${words.sort((a, b) => b.length - a.length).map(reEsc).join('|')})(?![\\p{L}\\p{N}])`, 'gu');
export function nameLinker(players) {
  const full = new Map();
  for (const p of players || []) if (p?.id != null && p.name) { const k = esc(p.name); full.set(k, full.has(k) ? null : p.id); }   // two players with one name: neither is linked
  if (!full.size) return html => html;
  const all = finder([...full.keys()]);
  return html => {
    const src = String(html ?? ''), named = new Map([...src.matchAll(all)].map(m => [m[1], full.get(m[1])]).filter(([, id]) => id != null));
    if (!named.size) return src;
    const words = new Map(named), last = new Map();
    for (const [n, id] of named) { const w = n.split(' ').slice(1).join(' '); if (w.length > 2) last.set(w, last.has(w) ? null : id); }
    for (const [w, id] of last) if (id != null && !words.has(w)) words.set(w, id);
    const re = finder([...words.keys()]);
    let skip = 0;
    return src.split(/(<[^>]*>)/).map(part => {
      if (part.startsWith('<')) { if (/^<(a|button)\b/i.test(part)) skip++; else if (/^<\/(a|button)>/i.test(part)) skip--; return part; }
      return skip ? part : part.replace(re, n => plink(words.get(n), n));
    }).join('');
  };
}

let wired = false;
const defaultOpen = id => import('./player-overlay.js').then(m => m.openPlayer(id));
export function wirePlayerLinks({ open = defaultOpen } = {}) {
  if (wired || typeof document === 'undefined') return;
  wired = true;
  const go = (el, e) => { e.preventDefault(); e.stopPropagation(); open(el.dataset.pid); };
  document.addEventListener('click', e => { const el = e.target.closest?.('[data-pid]'); if (el && (e.button ?? 0) === 0) go(el, e); }, true);
  document.addEventListener('keydown', e => { if (e.key !== 'Enter' && e.key !== ' ') return; const el = e.target.closest?.('[data-pid]'); if (el && el === e.target) go(el, e); }, true);
}
