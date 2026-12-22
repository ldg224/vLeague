// vLeague 0.7.0: email reminders. pg_cron calls this every 5 minutes (header x-cron-secret); it sends whatever
// public.due_emails() says is due, logging each one first so nothing is ever sent twice. A signed-in user can also
// POST { test: true } (with their own session) to get a test email. Sent from the vLeague Gmail account over SMTP
// (port 465; Supabase blocks 587). Every email has a one-click unsubscribe for its kind (email-unsubscribe).
// Secrets (set in Supabase, never in this repo): SMTP_USER, SMTP_PASS, CRON_SECRET, UNSUB_SECRET.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { SMTPClient } from 'https://deno.land/x/denomailer@1.6.0/mod.ts';
import { TZ, officeDigest, roundLabel } from './words.js';

const SITE = 'https://ldg224.github.io/vLeague/';
const ORIGINS = ['https://ldg224.github.io', 'http://localhost:8767'];
const env = (k: string) => Deno.env.get(k) || '';

function cors(req: Request) {
  const origin = req.headers.get('Origin') || '';
  return {
    'Access-Control-Allow-Origin': ORIGINS.includes(origin) ? origin : ORIGINS[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

// ---------------------------------------------------------------- helpers

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => ESC[c]);
const when = (iso: string) => new Date(iso).toLocaleString('en-AU', {
  timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
}).replace(/\s+/g, ' ');
const shortWhen = (iso: string) => new Date(iso).toLocaleString('en-AU', {
  timeZone: TZ, weekday: 'short', hour: 'numeric', minute: '2-digit',
}).replace(/\s+/g, ' ');

async function sign(text: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env('UNSUB_SECRET')),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)));
  return btoa(String.fromCharCode(...mac)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function unsubscribeUrl(user: string, kind: string) {
  return `${env('SUPABASE_URL')}/functions/v1/email-unsubscribe?u=${user}&k=${kind}&t=${await sign(`${user}:${kind}`)}`;
}

// An email: a heading, a few lines (HTML, already escaped), one button.
type Mail = { subject: string; heading: string; lines: string[]; button?: [string, string] };

function layout(o: Mail, unsub?: string) {
  const foot = unsub
    ? `<p style="margin:28px 0 0;font-size:12px;line-height:1.5;color:#808b9c">You get this because of your vLeague settings.
        <a href="${esc(unsub)}" style="color:#90caf9">Turn these off</a> · <a href="${SITE}settings.html" style="color:#90caf9">Email settings</a></p>`
    : '';
  const html = `<!doctype html><html><body style="margin:0;background:#0a0f19;font-family:Segoe UI,Helvetica,Arial,sans-serif;color:#ffffff">
  <div style="max-width:520px;margin:0 auto;padding:28px 22px">
    <p style="margin:0 0 22px;font:700 18px Arial Narrow,Arial,sans-serif;letter-spacing:.5px">v<b>LEAGUE</b></p>
    <h1 style="margin:0 0 14px;font-size:22px;line-height:1.25">${esc(o.heading)}</h1>
    ${o.lines.map(l => `<p style="margin:0 0 12px;font-size:15px;line-height:1.5;color:#d6dde8">${l}</p>`).join('')}
    ${o.button ? `<p style="margin:22px 0"><a href="${esc(o.button[1])}" style="display:inline-block;padding:12px 22px;border-radius:10px;background:#1e88e5;color:#ffffff;font-weight:700;text-decoration:none">${esc(o.button[0])}</a></p>` : ''}
    ${foot}
  </div></body></html>`;
  const plain = (l: string) => l.replace(/<br>/g, '\n').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  const lines = [o.heading, '', ...o.lines.map(plain)];
  if (o.button) lines.push('', `${o.button[0]}: ${o.button[1]}`);
  if (unsub) lines.push('', `Turn these off: ${unsub}`);
  return { html, text: lines.join('\n') };
}

type Row = { user_id: string; email: string; name: string; kind: string; key: string; data: Record<string, any> };
type Season = { teams: any[]; players: any[]; fixtures: any[]; rounds: any[] };

const teamName = (s: Season | null, code: string) => s?.teams.find(t => t.code === code)?.name || code;
// A side of a match: its club, or the office's words while a final's club isn't known yet ("Winner Game 1", migration 0115).
const sideName = (s: Season | null, f: any, k: 'home' | 'away') => (f[k] ? teamName(s, f[k]) : f[`${k}_label`] || 'To be decided');
const fixtureOf = (s: Season | null, club: string, week: number) =>
  s?.fixtures.find(f => f.week === week && (f.home === club || f.away === club)) || null;
const kickoff = (f: any) => new Date(f.starts_at);

// The league as the emails need it, read from the database (clubs, players, fixtures with their results). A result
// counts as played once its match has kicked off, the same rule the site uses.
async function loadSeason(admin: any): Promise<Season | null> {
  const [clubs, players, fixtures, results, rounds] = await Promise.all([
    admin.from('clubs').select('code, name'),
    admin.from('players').select('id, name'),
    admin.from('fixtures').select('id, week, home, away, home_label, away_label, starts_at, postponed').range(0, 1999),
    admin.from('results').select('fixture, summary').range(0, 1999),
    admin.from('rounds').select('week, name, kind, numbered, number_override'),
  ]);
  if (clubs.error || players.error || fixtures.error || results.error || rounds.error) return null;
  const summary = new Map((results.data as any[]).map(r => [r.fixture, r.summary]));
  return {
    teams: clubs.data,
    players: players.data,
    rounds: rounds.data,
    fixtures: (fixtures.data as any[]).map(f => ({ ...f, result: f.postponed ? null : summary.get(f.id) || null })),
  };
}

// ---------------------------------------------------------------- each kind of email

async function compose(r: Row, s: Season | null, admin: any): Promise<Mail | null> {
  const first = esc(r.name.split(' ')[0]);
  const d = r.data;
  const label = roundLabel(s?.rounds, d.week);   // the site's own name for the round; the week number underneath also counts preseason
  const round = d.friendly ? 'your friendly' : label;
  if (r.kind === 'deadline') {
    const fx = fixtureOf(s, d.club, d.week);
    const vs = fx ? `${sideName(s, fx, 'home')} v ${sideName(s, fx, 'away')}` : round;
    return {
      subject: `Pick your XI: ${round} locks ${shortWhen(d.locks_at)}`,
      heading: `Pick your XI for ${round}`,
      lines: [`Hi ${first}, you haven’t submitted a team for <b>${esc(vs)}</b> yet.`,
        `Line-ups lock <b>${esc(when(d.locks_at))}</b>. If you don’t submit one, a random XI is picked for you.`],
      button: ['Pick your XI', `${SITE}club.html`],
    };
  }
  if (r.kind === 'sent_back') {
    return {
      subject: 'Your club changes were sent back',
      heading: 'Your club changes were sent back',
      lines: [`Hi ${first}, the league office would like a change before approving them.`, ...(d.note ? [`“${esc(d.note)}”`] : [])],
      button: ['Fix and resend', `${SITE}setup.html?edit`],
    };
  }
  if (r.kind === 'lineups_out') {
    const fx = fixtureOf(s, d.club, d.week);
    if (!fx) return null;
    const opp = fx.home === d.club ? fx.away : fx.home;
    if (!opp) return null;   // the other side isn't known yet: no line-up to show
    const { data: sheet } = await admin.from('week_sheets').select('*').eq('week', d.week).eq('club', opp).maybeSingle();
    const names = new Map((s?.players || []).map((p: any) => [String(p.id), p.name]));
    const xi = sheet && Object.keys(sheet.lineup || {}).length
      ? `<b>${esc(sheet.formation || '')}</b>${sheet.random ? ' (picked at random: no team sheet submitted)' : ''}: ${Object.values(sheet.lineup).map(id => esc(names.get(String(id)) || '?')).join(', ')}`
      : 'No team sheet yet.';
    return {
      subject: `${d.friendly ? 'Friendly' : label} line-ups are out`,
      heading: `${teamName(s, opp)}’s line-up`,
      lines: [`${esc(d.friendly ? 'Friendly' : label)}: ${esc(teamName(s, fx.home))} v ${esc(teamName(s, fx.away))}.`, xi],
      button: ['See both teams', `${SITE}home.html`],
    };
  }
  if (r.kind === 'weekly') {
    const since = Date.now() - 7 * 864e5;
    const done = (s?.fixtures || []).filter(f => f.result && f.starts_at && kickoff(f).getTime() > since && kickoff(f).getTime() < Date.now() - 2 * 3600e3);
    if (!done.length) return null;
    return {
      subject: 'Your vLeague week',
      heading: 'This week in vLeague',
      lines: done.map(f => `${esc(teamName(s, f.home))} <b>${f.result.home}–${f.result.away}</b> ${esc(teamName(s, f.away))}`),
      button: ['Table and results', `${SITE}league.html`],
    };
  }
  if (r.kind === 'office_digest') {
    const m = officeDigest(d, s);
    return {
      subject: m.subject,
      heading: m.heading,
      lines: [m.lead, m.rows.map(esc).join('<br>'), m.end],
      button: ['Open the Editor', `${SITE}editor.html#fixtures`],
    };
  }
  if (r.kind === 'draft_turn' || r.kind === 'draft_warn') {
    const left = Number(d.left_min) || 0;
    const nice = left >= 90 ? `${Math.round(left / 60)} hours` : `${left} minutes`;
    // What the server will really do for a manager who isn't around (it mirrors draft_tick, supabase/migrations/0038 and 0041).
    const queued = Number(d.queued) || 0, auto = Number(d.auto_after) || 0, mins = Number(d.mins) || 0;
    const mode = String(d.mode || 'on_miss'), random = d.how === 'random';
    const span = (m: number) => (m >= 90 ? `${Math.round(m / 60)} hours` : `${m} minutes`);
    const players = `${queued} player${queued === 1 ? '' : 's'}`;
    const noQueue = d.timeout === 'best_value' ? 'the best-value player who fits your squad' : 'a random player who fits your open positions';
    let fallback: string;
    if (auto > 0 && mode !== 'always') {   // the league office's rule: the queue picks N minutes into every turn
      fallback = queued > 0 ? `Your queue picks for you ${span(auto)} into your turn, whether or not you are online (${players} queued, so the first one who fits). Keep it up to date.`
        : `You have nobody in your queue, so nothing is picked early: when your time runs out the draft will take ${noQueue}.`;
    } else if (mode === 'after_minutes' && mins > 0) {
      fallback = random ? `Your auto-pick takes a random player who fits ${span(mins)} into your turn.`
        : queued > 0 ? `Your auto-pick takes the first player in your queue who fits ${span(mins)} into your turn (${players} queued).`
        : `You have nobody in your queue, so when your time runs out the draft will take ${noQueue}.`;
    } else if (mode === 'never') {
      fallback = `Your auto-pick is off, so when your time runs out the draft will take ${noQueue}.`;
    } else {   // "if I miss my turn" (the default)
      fallback = random ? 'When your time runs out the draft will take a random player who fits your open positions.'
        : queued > 0 ? `You have ${players} in your queue, so when your time runs out the draft will take the first one who fits.`
        : `When your time runs out the draft will take ${noQueue}.`;
    }
    if (r.kind === 'draft_turn') {
      return {
        subject: `You’re on the clock: pick ${d.pick} of ${d.of}`,
        heading: 'It’s your pick',
        lines: [`Hi ${first}, you’re up in <b>${esc(d.draft)}</b> (pick ${d.pick} of ${d.of}).`,
          `Your timer runs out about <b>${esc(when(d.deadline))}</b>. If you’re not around, ${esc(fallback.charAt(0).toLowerCase() + fallback.slice(1))}`],
        button: ['Make your pick', `${SITE}draft.html`],
      };
    }
    return {
      subject: `About ${nice} left on your draft pick`,
      heading: 'Your pick time is nearly up',
      lines: [`Hi ${first}, you have about <b>${esc(nice)}</b> left to pick in <b>${esc(d.draft)}</b> (pick ${d.pick} of ${d.of}).`, esc(fallback)],
      button: ['Make your pick', `${SITE}draft.html`],
    };
  }
  return null;
}

// ---------------------------------------------------------------- sending

function mailer() {
  return new SMTPClient({
    connection: { hostname: 'smtp.gmail.com', port: 465, tls: true, auth: { username: env('SMTP_USER'), password: env('SMTP_PASS') } },
  });
}

// Message parts as base64, wrapped at 76 characters. denomailer's own quoted-printable output shows up as stray "=20"
// in mail apps that don't decode it, so we send base64 instead.
const b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/.{1,76}/g, '$&\r\n').trim();
const parts = (text: string, html: string) => [
  { mimeType: 'text/plain; charset="utf-8"', content: b64(text), transferEncoding: 'base64' },
  { mimeType: 'text/html; charset="utf-8"', content: b64(html), transferEncoding: 'base64' },
];

async function send(client: SMTPClient, to: string, mail: Mail, unsub?: string) {
  const { html, text } = layout(mail, unsub);
  await client.send({
    from: `vLeague <${env('SMTP_USER')}>`,
    to,
    subject: mail.subject,
    mimeContent: parts(text, html),
    headers: unsub ? { 'List-Unsubscribe': `<${unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } : {},
  });
}

Deno.serve(async req => {
  const headers = { ...cors(req), 'Content-Type': 'application/json' };
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return reply({ error: 'Use POST.' }, 405);
  const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
  const body = await req.json().catch(() => ({}));

  // A test email for the signed-in caller (at most one a minute).
  if (body.test) {
    const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    const { data: who } = await admin.auth.getUser(jwt);
    if (!who?.user?.email) return reply({ error: 'Sign in first.' }, 401);
    const { data: role } = await admin.from('profiles').select('role').eq('id', who.user.id).maybeSingle();   // fans get no reminders, so no test either
    if (!['manager', 'office'].includes(role?.role)) return reply({ error: 'Reminder emails are for club managers.' }, 403);
    const minute = new Date().toISOString().slice(0, 16);
    const { error: dupe } = await admin.from('email_log').insert({ user_id: who.user.id, kind: 'test', key: minute });
    if (dupe) return reply({ error: 'One test email a minute. Try again shortly.' }, 429);
    const client = mailer();
    try {
      await send(client, who.user.email, {
        subject: 'vLeague test email', heading: 'Emails are working',
        lines: ['This is how vLeague reminders will look.'], button: ['Email settings', `${SITE}settings.html`],
      });
      return reply({ ok: true, to: who.user.email });
    } catch (e) {
      await admin.from('email_log').delete().eq('user_id', who.user.id).eq('kind', 'test').eq('key', minute);
      return reply({ error: 'The email didn’t send. Try again later.', detail: String(e).slice(0, 200) }, 502);
    } finally { await client.close(); }
  }

  // The scheduled run.
  if (!env('CRON_SECRET') || req.headers.get('x-cron-secret') !== env('CRON_SECRET')) return reply({ error: 'Not allowed.' }, 403);
  const { data: due, error } = await admin.rpc('due_emails');
  if (error) return reply({ error: error.message }, 500);
  if (!due?.length) return reply({ ok: true, sent: 0 });
  const season = await loadSeason(admin);
  const client = mailer();
  let sent = 0;
  const failed: string[] = [];
  try {
    for (const r of due as Row[]) {
      // Log first: if two runs overlap, only one gets the row.
      const { error: taken } = await admin.from('email_log').insert({ user_id: r.user_id, kind: r.kind, key: r.key });
      if (taken) continue;
      try {
        const mail = await compose(r, season, admin);
        if (!mail) continue;   // nothing worth sending (e.g. no results this week): stays logged, so not retried
        await send(client, r.email, mail, await unsubscribeUrl(r.user_id, r.kind));
        sent++;
      } catch (e) {
        await admin.from('email_log').delete().eq('user_id', r.user_id).eq('kind', r.kind).eq('key', r.key);
        failed.push(`${r.kind}: ${String(e).slice(0, 120)}`);
      }
    }
  } finally { await client.close(); }
  return reply({ ok: true, sent, failed });
});
