// The live match trial's banner on the Overview (21 Dec 2026, the user: it should stand out exactly as the season break friendlies one did), so it
// wears that banner's neon ring (css/friendlies.css, .fr-neon) in vLeague blue (css/live-banner.css). For managers and the office. OPEN = false takes it away.
//   liveBanner(el)   paints it into el
import { paint } from './paint.js';

export const OPEN = true;

export function liveBanner(el) {
  if (!el || !OPEN) return;
  paint(el, `<div class="fr-neon"><section class="fr-banner lt-banner" aria-label="Live match trial">
    <div class="fr-words"><h2>Manage a match live</h2><p>Change tactics, give instructions and make subs while your team plays. Take on Claude FC or another manager. It’s a trial, so nothing counts.</p></div>
    <a class="fr-open lt-open" href="live.html">Play a live match</a></section></div>`);
}
