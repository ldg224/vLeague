// Season break friendlies (15 Dec 2026, the user): a festive banner on the Overview, between the tabs and the table, that opens a small form where a
// manager asks for a friendly on a day from 22 to 30 December. It goes to the league office through the `request-friendly` Edge Function; nothing is
// scheduled by itself, and the form says so. The banner is for managers and the office, and goes away once there is no day left to pick.
//   daysLeft(now) -> ['2026-12-22', ...]   the days that can still be asked for (from tomorrow, Melbourne time)   (pure, tested)
//   friendlies({ club, teams, crest, demo }) -> { show(el) }   show paints the banner into el; demo: made-up, nothing is sent
import { db } from './auth.js';
import { esc } from './member.js';
import { icon } from './icons.js';

export const OPEN = false;   // closed 16 Dec 2026 (the user: the friendlies are confirmed): no banner, no form. KEEP IN STEP with supabase/functions/request-friendly
export const FIRST = '2026-12-22', LAST = '2026-12-30';   // KEEP IN STEP with supabase/functions/request-friendly
const DAYS = Array.from({ length: 9 }, (_, i) => `2026-12-${22 + i}`);
const NAMED = { '2026-12-24': 'Christmas Eve', '2026-12-25': 'Christmas Day', '2026-12-26': 'Boxing Day' };
const fmt = (d, o) => new Intl.DateTimeFormat('en-AU', { timeZone: 'UTC', ...o }).format(new Date(`${d}T00:00:00Z`));
const dayText = d => `${fmt(d, { weekday: 'short' })} ${Number(d.slice(8))} Dec`;

export function daysLeft(now = new Date()) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Melbourne' }).format(now);
  return DAYS.filter(d => d > today);
}

// A string of lights along the banner's top edge: a wire that dips between pins, a bulb at the bottom of each dip.
const LIGHTS = `<span class="fr-lights" aria-hidden="true">${'<i></i>'.repeat(40)}</span>`;

export function friendlies({ club, teams = [], crest = () => '', demo = false, now = () => new Date() }) {
  let asked = [], slot = null;
  const name = code => teams.find(t => t.code === code)?.name || code;
  const askedText = () => asked.map(r => `${dayText(r.play_date)} v ${r.opponent ? name(r.opponent) : 'anyone'}`).join(' · ');
  const paint = () => {
    if (!slot?.isConnected) return;
    const html = OPEN && daysLeft(now()).length ? `<div class="fr-neon"><section class="fr-banner" aria-label="Season break friendlies">${LIGHTS}
      <div class="fr-words"><h2>Season break friendlies</h2><p>${asked.length ? `<b>You’ve asked for:</b> ${esc(askedText())}` : 'Fancy a game over the holidays? Pick a day from 22 to 30 December.'}</p></div>
      <button type="button" class="fr-open">${asked.length ? 'Request another' : 'Request a friendly'}</button></section></div>` : '';
    slot.innerHTML = html;
    slot.querySelector('.fr-open')?.addEventListener('click', open);
  };

  function open() {
    const left = daysLeft(now()), taken = new Set(asked.map(r => r.play_date));
    const others = teams.filter(t => t.code !== club?.code);
    const team = (t, field, on = false) => `<label class="fr-club"><input type="radio" name="${field}" value="${esc(t.code)}"${on ? ' checked' : ''}><span>${crest(t.code, 28)}<b>${esc(t.code)}</b><em class="sr-only">${esc(t.name)}</em></span></label>`;
    const dlg = document.createElement('dialog');
    dlg.className = 'fr-dialog';
    dlg.setAttribute('aria-labelledby', 'fr-title');
    dlg.innerHTML = `<form novalidate>
      <header>${LIGHTS}<h2 id="fr-title">Request a friendly</h2><button type="button" class="fr-x" data-close aria-label="Close">${icon('x')}</button></header>
      <div class="fr-body">
        <p class="fr-warn">${icon('triangle-alert')}<span><b>This is a request, not a booking.</b> A friendly isn’t guaranteed. The league office will let you know if it can go ahead.</span></p>
        ${club?.code ? `<div class="fr-field"><h3>Your team</h3><p class="fr-mine">${crest(club.code, 32)}<b>${esc(name(club.code))}</b></p></div>`
    : `<fieldset class="fr-field"><legend>Your team</legend><div class="fr-clubs">${teams.map(t => team(t, 'club')).join('')}</div></fieldset>`}
        <fieldset class="fr-field"><legend>Day</legend><div class="fr-days">${DAYS.map(d => { const off = !left.includes(d) || taken.has(d);
    return `<label class="fr-day"><input type="radio" name="date" value="${d}"${off ? ' disabled' : ''}><span><small>${fmt(d, { weekday: 'short' })}</small><b>${Number(d.slice(8))}</b><small>${taken.has(d) ? 'Requested' : NAMED[d] || 'Dec'}</small></span></label>`; }).join('')}</div></fieldset>
        <fieldset class="fr-field"><legend>Who would you like to play?</legend><div class="fr-clubs"><label class="fr-club any"><input type="radio" name="opponent" value="" checked><span><b>Anyone</b></span></label>${others.map(t => team(t, 'opponent')).join('')}</div></fieldset>
        <div class="fr-field"><label for="fr-note">Note <small>(optional)</small></label><textarea id="fr-note" name="note" rows="2" maxlength="300" placeholder="Such as a time that suits you"></textarea></div>
      </div>
      <footer><p class="fr-msg" role="status"></p><button type="submit" class="fr-send">Send request</button></footer></form>`;
    const form = dlg.querySelector('form'), msg = dlg.querySelector('.fr-msg'), send = dlg.querySelector('.fr-send');
    const say = (text, bad = false) => { msg.textContent = text; msg.classList.toggle('bad', bad); };
    dlg.addEventListener('close', () => { dlg.remove(); slot?.querySelector('.fr-open')?.focus({ preventScroll: true }); });
    dlg.addEventListener('click', e => { if (e.target === dlg || e.target.closest('[data-close]')) dlg.close(); });
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData(form));
      if (!club?.code && !body.club) return say('Pick your team.', true);
      if (!body.date) return say('Pick a day.', true);
      if (body.club && body.club === body.opponent) return say('Pick another club to play against.', true);
      if (club?.code) body.club = club.code;
      send.disabled = true;
      say('Sending…');
      try {
        if (!demo) {
          const { data, error } = await (await db()).functions.invoke('request-friendly', { body });
          const problem = error ? (await error.context?.json?.().catch(() => null))?.error || 'It didn’t send. Try again.' : data?.error;
          if (problem) { send.disabled = false; return say(problem, true); }
        }
      } catch { send.disabled = false; return say('It didn’t send. Try again.', true); }
      asked = [...asked, { play_date: body.date, opponent: body.opponent || null }].sort((a, b) => a.play_date.localeCompare(b.play_date));
      paint();
      dlg.querySelector('.fr-body').innerHTML = `<div class="fr-done" tabindex="-1"><h3>Request sent</h3><p><b>${esc(name(body.club))}</b> v <b>${esc(body.opponent ? name(body.opponent) : 'anyone')}</b>, ${dayText(body.date)}</p><p class="fr-soft">It isn’t guaranteed. The league office will let you know if it can go ahead.</p></div>`;
      dlg.querySelector('footer').innerHTML = '<button type="button" class="fr-send" data-close>Done</button>';
      dlg.querySelector('.fr-done').focus();
    });
    document.body.append(dlg);
    dlg.showModal();
  }

  // What this person has already asked for, so the banner says so and those days are off.
  if (OPEN && !demo && daysLeft(now()).length) {
    (async () => {
      const c = await db(), { data: who } = await c.auth.getSession();
      const { data } = await c.from('friendly_requests').select('play_date, opponent').eq('user_id', who.session.user.id).order('play_date');
      if (data?.length) { asked = data; paint(); }
    })().catch(() => {});   // the banner works without it
  }
  return { show(el) { slot = el; paint(); }, open };
}
