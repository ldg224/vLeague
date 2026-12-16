// Season break friendlies (the banner on the league page). Only a signed-in manager (or the office) may call it. It saves the request in
// `friendly_requests` (0128) and makes a card in the INBOX list of the league's Trello board, with the "Form Response" label. Nothing is
// scheduled: the office decides. A manager always asks for their own club; the office may ask for any. The Trello key and token are Edge
// Function secrets (TRELLO_KEY, TRELLO_TOKEN), shared with `suggest`. Deploy: python supabase/functions/deploy.py request-friendly
//
// POST { date: '2026-12-22', opponent?: 'LFC', club?: 'TUR', note? }  ->  { ok: true }  or  { error: "readable message" }
import { createClient } from 'npm:@supabase/supabase-js@2';

const ORIGINS = ['https://ldg224.github.io', 'http://localhost:8767'];
const OPEN: boolean = false;   // closed 16 Dec 2026: the friendlies are confirmed. KEEP IN STEP with js/friendlies.js
const FIRST = '2026-12-22', LAST = '2026-12-30';   // KEEP IN STEP with js/friendlies.js
const INBOX = '6ac891395ce2898b916118a6', FORM_RESPONSE = '6ac897adcad7c64e3c5f00f1';

function cors(req: Request) {
  const origin = req.headers.get('Origin') || '';
  return {
    'Access-Control-Allow-Origin': ORIGINS.includes(origin) ? origin : ORIGINS[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

Deno.serve(async req => {
  const headers = { ...cors(req), 'Content-Type': 'application/json' };
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return reply({ error: 'Use POST.' }, 405);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const { data: caller } = await admin.auth.getUser(jwt);
  if (!caller?.user) return reply({ error: 'Sign in again.' }, 401);
  const { data: me } = await admin.from('profiles').select('role, club, display_name').eq('id', caller.user.id).maybeSingle();
  if (!me || !['manager', 'office'].includes(me.role)) return reply({ error: 'Only managers can ask for a friendly.' }, 403);

  if (!OPEN) return reply({ error: 'Friendly requests are closed. The games are in Fixtures.' }, 403);

  let body: { date?: string; opponent?: string; club?: string; note?: string };
  try { body = await req.json(); } catch { return reply({ error: 'Bad request.' }, 400); }
  const date = String(body?.date || ''), opponent = String(body?.opponent || '') || null;
  const club = me.role === 'office' ? String(body?.club || me.club || '') : me.club;
  const note = String(body?.note || '').trim().slice(0, 300);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Melbourne' }).format(new Date());
  if (!/^2026-12-\d\d$/.test(date) || date < FIRST || date > LAST) return reply({ error: 'Pick a day from 22 to 30 December.' }, 400);
  if (date <= today) return reply({ error: 'That day is too soon. Pick a later one.' }, 400);
  if (!club) return reply({ error: 'Pick your team.' }, 400);
  if (opponent === club) return reply({ error: 'Pick another club to play against.' }, 400);

  const { data: rows } = await admin.from('clubs').select('code, name').eq('status', 'active');
  const name = (code: string) => rows?.find(r => r.code === code)?.name;
  if (!name(club) || (opponent && !name(opponent))) return reply({ error: 'That club isn’t in the league.' }, 400);

  const { data: row, error } = await admin.from('friendly_requests')
    .insert({ user_id: caller.user.id, club, opponent, play_date: date, note: note || null }).select('id').single();
  if (error?.code === '23505') return reply({ error: 'Your team has already asked for that day. Pick another one.' }, 409);
  if (error || !row) return reply({ error: 'It didn’t save. Try again.' }, 500);

  const key = Deno.env.get('TRELLO_KEY'), token = Deno.env.get('TRELLO_TOKEN');
  const day = new Intl.DateTimeFormat('en-AU', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(`${date}T00:00:00Z`));
  const against = opponent ? name(opponent) : 'anyone';
  let card: { shortUrl?: string } | null = null;
  if (key && token) {
    const params = new URLSearchParams({
      key, token, idList: INBOX, pos: 'bottom', idLabels: FORM_RESPONSE,
      name: `Friendly request: ${club} v ${opponent || 'anyone'}, ${day}`,
      desc: `**Team:** ${name(club)}\n**Wants to play:** ${against}\n**Day:** ${day}\n\n${note || '(no note)'}\n\n---\nSeason break friendly, sent from the vLeague site by ${me.display_name || 'a manager'}. Not scheduled: the manager was told it isn’t guaranteed.`,
    });
    try {
      const r = await fetch('https://api.trello.com/1/cards', { method: 'POST', body: params });
      if (r.ok) card = await r.json();
    } catch { /* recorded below */ }
  }
  await admin.from('friendly_requests').update({ status: card ? 'sent' : 'failed', card_url: card?.shortUrl ?? null }).eq('id', row.id);
  if (!card) return reply({ error: 'Your request was saved, but it didn’t reach the league’s board. Tell the league office.' }, 502);
  return reply({ ok: true });
});
