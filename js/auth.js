// Sign-in for vLeague, backed by Supabase Auth (email + password). Managers are invited by the league office; anyone else can make an account
// on the sign-in page (a fan account, 17 Dec 2026, migration 0132).
//   signIn(email, password, remember)  -> { user } or throws with a readable message
//   signUp(name, email, password)      -> makes a fan account and emails a link to confirm the address (which signs them in on index.html)
//   currentUser()                      -> the signed-in user, or null
//   signOut()
//   myProfile()                        -> { role, club, display_name, needs_setup } for the signed-in user, or null
//   landingPage(profile)               -> where a signed-in user goes: setup.html while their club isn't set up (setup_at null),
//                                         otherwise league.html (the whole site since the revamp)
//   sendPasswordReset(email)           -> emails a link to set-password.html (same result whether or not the account exists)
//   setPassword(password)              -> sets a new password for the session from an invite or reset link
//   db()                               -> the Supabase client, for reading and writing tables (row-level security applies)
//   ready                              -> false until js/config.js has the project's URL and key

import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
import { readMany } from './read-many.js';

export const ready = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
let client = null, building = null;

// "Remember me" keeps the session in localStorage; otherwise it lasts until the browser tab closes.
const REMEMBER = 'vleague-remember';
function storage() {
  let remember = true;
  try { remember = localStorage.getItem(REMEMBER) !== 'no'; } catch { /* storage blocked */ }
  try { return remember ? window.localStorage : window.sessionStorage; } catch { return undefined; }
}

async function sb() {
  if (!ready) throw new Error('Signing in isn’t working right now. Try again later.');
  if (!client) {
    // Callers that ask at the same moment share one build: two clients on one storage key makes Supabase warn ("Multiple GoTrueClient instances").
    building ||= import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.2/+esm')
      .then(({ createClient }) => (client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { global: { fetch: readMany(SUPABASE_URL, SUPABASE_ANON_KEY) }, auth: { persistSession: true, storage: storage(), storageKey: 'vleague-auth' } })));
    try { await building; } finally { building = null; }
  }
  return client;
}

// Supabase's messages, in plain words.
function explain(error) {
  const m = String(error?.message || error || '');
  if (/invalid login credentials/i.test(m)) return 'That email and password don’t match an account.';
  if (/email not confirmed/i.test(m)) return 'Confirm your email first: open the link we sent you. Check your junk folder too.';
  if (/already registered|already been registered|user already exists/i.test(m)) return 'That email already has an account. Sign in, or use “Forgot password?”.';
  if (/signups? not allowed|signup is disabled/i.test(m)) return 'New accounts can’t be made right now. Try again later.';
  if (/invalid.*email|email.*invalid/i.test(m)) return 'That email address doesn’t look right.';
  if (/error sending|sending (confirmation|recovery|magic link)|smtp/i.test(m)) return 'We couldn’t send the email just now. Try again in a few minutes.';
  if (/rate limit|too many/i.test(m)) return 'Too many attempts. Wait a minute and try again.';
  if (/should be different/i.test(m)) return 'Choose a password you haven’t used for this account before.';
  if (/at least \d+ characters|weak|too short/i.test(m)) return 'That password is too weak. Use at least 8 characters.';
  if (/session|jwt|expired/i.test(m)) return 'This link has expired. Ask for a new one from the sign-in page.';
  if (/fetch|network|failed to load/i.test(m)) return 'Couldn’t reach the sign-in service. Check your connection and try again.';
  return m || 'Something went wrong. Try again.';
}

export async function signIn(email, password, remember = true) {
  try { localStorage.setItem(REMEMBER, remember ? 'yes' : 'no'); } catch { /* storage blocked */ }
  client = null;   // rebuild with the chosen storage
  const c = await sb();
  const { data, error } = await c.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw new Error(explain(error));
  return data;
}

// A new fan account. The name goes to the profile (handle_new_user). Supabase sends the confirmation email; its link comes back to the sign-in page,
// which then finds the session and goes on to the league. For an email that already has an account, Supabase answers the same way (and sends
// nothing), so the page never tells anyone which emails are signed up.
export async function signUp(name, email, password) {
  const emailRedirectTo = new URL('index.html', location.href).href;
  const { data, error } = await (await sb()).auth.signUp({ email: email.trim(), password, options: { data: { name: name.trim() }, emailRedirectTo } });
  if (error) throw new Error(explain(error));
  return data;
}

export async function currentUser() {
  if (!ready) return null;
  try {
    const { data } = await (await sb()).auth.getSession();
    return data.session?.user || null;
  } catch { return null; }
}

export async function signOut() {
  if (ready) try { await (await sb()).auth.signOut(); } catch { /* already signed out */ }
}

// The signed-in user's row in public.profiles (row-level security lets each user read only their own).
export async function myProfile() {
  const user = await currentUser();
  if (!user) return null;
  try {
    const c = await sb();
    const { data, error } = await c.from('profiles').select('role, club, display_name').eq('id', user.id).maybeSingle();
    if (error || !data) return null;
    // A club that hasn't been through the setup wizard (or that the office reopened) has setup_at = null (0.4).
    // Everyone with a club goes through it, the office too. If the column can't be read, don't send anyone there.
    data.needs_setup = false;
    if (data.club) {
      const { data: club, error: e2 } = await c.from('clubs').select('setup_at').eq('code', data.club).maybeSingle();
      data.needs_setup = !e2 && club?.setup_at === null;
    }
    return data;
  } catch { return null; }
}

// The same client for table queries elsewhere (home, editor), so there's one session.
export const db = () => sb();

// Anyone whose club isn't set up yet goes to the setup wizard. Anyone else with a club lands on their club's Home
// (the league office reaches the Editor from there); an office account without a club goes straight to the Editor.
export const landingPage = profile => (profile?.needs_setup ? 'setup.html'
  : 'league.html');   // the league page is the whole site (website revamp); office accounts reach the Editor from its header

// Supabase answers the same way for unknown emails, so this never tells anyone which accounts exist.
export async function sendPasswordReset(email) {
  const redirectTo = new URL('set-password.html', location.href).href;
  const { error } = await (await sb()).auth.resetPasswordForEmail(email.trim(), { redirectTo });
  if (error && /rate limit|too many|fetch|network|failed to load/i.test(error.message || '')) throw new Error(explain(error));
}

// supabase-js reads the session from the email link itself (detectSessionInUrl), so currentUser() works on arrival.
export async function setPassword(password) {
  const { error } = await (await sb()).auth.updateUser({ password });
  if (error) throw new Error(explain(error));
}
