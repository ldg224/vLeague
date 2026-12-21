// Shared by the signed-in pages (home.html, setup.html, editor.html): who is signed in, their club, and crest links.
import { wirePlayerLinks } from './player-link.js';
import { currentUser, myProfile, landingPage, signOut, db } from './auth.js';
import { SUPABASE_URL } from './config.js';
import { VERSION } from './version.js';
import { mountSuggest } from './suggest.js';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ESC[c]);
export const safeColour = c => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : '#64b5f6');
export const crestUrl = path => (path ? `${SUPABASE_URL}/storage/v1/object/public/crests/${path}` : '');

// Load the signed-in account for 'home.html', 'setup.html' or 'editor.html'. No session -> sign in. The Editor is
// for the league office only; Home is for anyone with a club (or anyone who isn't office) whose club is set up;
// setup.html is for anyone with a club (it sends a set-up club on to Home unless it's ?edit); Settings is for managers
// (a set-up club). Otherwise { user, profile }.
export async function enter(page) {
  const user = await currentUser();
  if (!user) { location.replace('index.html?signin'); return null; }
  const profile = await myProfile();
  const office = profile?.role === 'office';
  const allowed = page === 'editor.html' ? office
    : page === 'setup.html' ? Boolean(profile?.club)
    : page === 'settings.html' ? !profile?.needs_setup   // every set-up account, fans (no club) too: theme, Lite mode and their name
    : page === 'league.html' ? !profile?.needs_setup   // the league page (the whole site) is for every set-up account, office included
    : page === 'office.html' ? !profile?.needs_setup   // the Office (S-35): every set-up account; the office and accounts with no club look without moving anyone
    : page === 'live.html' ? !profile?.needs_setup   // live match trial (link only): the office hosts, managers run their side, anyone else watches
    : page === 'survey.html' ? !profile?.needs_setup   // the match engine survey (link only): every set-up account; the office sees the answers
    : !profile?.needs_setup && !(office && !profile?.club);   // club pages: a set-up account with a club
  if (!allowed) { location.replace(landingPage(profile)); return null; }
  document.body.classList.toggle('is-office', office);
  return { user, profile };
}

export async function clubs() {
  const { data, error } = await (await db()).from('clubs').select('*').order('name');
  if (error) throw new Error('The clubs didn’t load.');
  return data;
}

// Footer version and the Sign out button, the same on every signed-in page.
export function chrome() {
  const v = document.getElementById('version');
  if (v) v.textContent = `v${VERSION}`;
  mountSuggest();
  wirePlayerLinks();
  if (new URLSearchParams(location.search).has('player')) import('./player-overlay.js').then(m => m.openFromUrl());   // ?player=ID opens the popup (a shared link, screenshots)
  document.getElementById('signout')?.addEventListener('click', async () => {
    await signOut();
    location.replace('index.html?signin');
  });
}
