// Season registrations (17 Dec 2026, migration 0132): the card on the league page's Overview for an account without a club (a fan), while the
// office has registrations open, or once they have sent one. The form opens in a dialog: name, club name, two club colours and a note. Saving goes
// through submit_registration(), which also changes a pending one; the office accepts or declines in the Editor (Sign-ups), and the answer and the
// office's note show here.
//   registerCard({ name, demo }) -> { show(slot) }: fills the slot (and keeps it up to date after a send)
import { db } from './auth.js';
import { esc } from './member.js';
import { icon } from './icons.js';

// The colours offered (a swatch grid rather than the browser's colour picker): strong football colours that read on a crest and a kit.
const COLOURS = [['#c62828', 'Red'], ['#7b1f2e', 'Maroon'], ['#e65100', 'Orange'], ['#f9a825', 'Gold'], ['#fdd835', 'Yellow'], ['#2e7d32', 'Green'],
  ['#00695c', 'Teal'], ['#4fc3f7', 'Sky blue'], ['#1565c0', 'Blue'], ['#0d1b4b', 'Navy'], ['#6a1b9a', 'Purple'], ['#d81b60', 'Pink'], ['#212121', 'Black'], ['#ffffff', 'White']];
const nameOf = hex => COLOURS.find(([h]) => h === hex)?.[1] || hex;

export function registerCard({ name = '', demo = false } = {}) {
  let slot = null, set = null, mine = null;

  async function load() {
    if (demo) { set = { open: true, season: 'Season 2', note: 'Season 2 starts in March 2027.' }; return; }
    const c = await db();
    const { data: s } = await c.from('registration_settings').select('open, season, note').eq('id', 1).maybeSingle();
    set = s || null;
    if (!set) return;
    const { data: r } = await c.from('registrations').select('*').eq('season', set.season).maybeSingle();
    mine = r || null;
  }

  const swatch = (field, [hex, label], on) => `<label class="rg-swatch" title="${esc(label)}"><input type="radio" name="${field}" value="${hex}"${on ? ' checked' : ''}><span style="--c:${hex}"><i></i><em class="sr-only">${esc(label)}</em></span></label>`;

  function paint() {
    if (!slot?.isConnected) return;
    const live = mine && mine.status !== 'withdrawn' ? mine : null;
    if (!set || (!set.open && !live)) { slot.innerHTML = ''; return; }
    const st = live?.status;
    const line = !live ? `Want to run a club in ${esc(set.season)}? Register and the league office will be in touch.`
      : st === 'pending' ? `<b>${esc(live.club_name)}</b> is registered. The league office will let you know.`
      : st === 'accepted' ? `You’re in: <b>${esc(live.club_name)}</b> is accepted for ${esc(set.season)}.`
      : `Your registration for <b>${esc(live.club_name)}</b> wasn’t accepted.`;
    const btn = !set.open || st === 'accepted' ? '' : `<button type="button" class="btn rg-open">${!live ? 'Register' : st === 'pending' ? 'Change' : 'Register again'}</button>`;
    slot.innerHTML = `<section class="lg-card rg-card" aria-label="${esc(set.season)} registrations">
      <span class="rg-ico" aria-hidden="true">${icon(st === 'accepted' ? 'check' : 'user-plus')}</span>
      <div class="rg-words"><h2>${st === 'accepted' ? `${esc(set.season)}` : `${esc(set.season)} registrations${set.open ? ' are open' : ''}`}</h2>
        <p>${line}</p>
        ${live?.office_note && st !== 'pending' ? `<p class="rg-note"><b>From the office:</b> ${esc(live.office_note)}</p>` : !live && set.note ? `<p class="rg-note">${esc(set.note)}</p>` : ''}</div>
      ${btn}</section>`;
    slot.querySelector('.rg-open')?.addEventListener('click', open);
  }

  function open() {
    const r = mine && mine.status !== 'withdrawn' ? mine : null;
    const dlg = document.createElement('dialog');
    dlg.className = 'rg-dialog';
    dlg.setAttribute('aria-labelledby', 'rg-title');
    dlg.innerHTML = `<form novalidate>
      <header><h2 id="rg-title">Register for ${esc(set.season)}</h2><button type="button" class="rg-x" data-close aria-label="Close">${icon('x')}</button></header>
      <div class="rg-body">
        <p class="rg-lead">Tell the league office who you are and the club you’d like to run. Your club’s crest, kit and squad come later, once you’re accepted.</p>
        <div class="rg-field"><label for="rg-name">Your name</label><input id="rg-name" name="manager_name" maxlength="40" autocomplete="name" value="${esc(r?.manager_name || name)}" required></div>
        <div class="rg-field"><label for="rg-club">Club name</label><input id="rg-club" name="club_name" maxlength="40" autocomplete="off" value="${esc(r?.club_name || '')}" placeholder="Such as Harbour City FC" required></div>
        <fieldset class="rg-field"><legend>Main colour <small>(optional)</small></legend><div class="rg-swatches">${COLOURS.map(c => swatch('colour', c, r?.colour === c[0])).join('')}</div></fieldset>
        <fieldset class="rg-field"><legend>Second colour <small>(optional)</small></legend><div class="rg-swatches">${COLOURS.map(c => swatch('colour2', c, r?.colour2 === c[0])).join('')}</div></fieldset>
        <div class="rg-field"><label for="rg-about">Anything else <small>(optional)</small></label><textarea id="rg-about" name="about" rows="3" maxlength="500" placeholder="Such as whether you played in Season 1">${esc(r?.about || '')}</textarea></div>
      </div>
      <footer>${r?.status === 'pending' ? '<button type="button" class="btn ghost small rg-withdraw">Withdraw</button>' : ''}<p class="rg-msg" role="status"></p><button type="submit" class="btn rg-send">${r?.status === 'pending' ? 'Save changes' : 'Send registration'}</button></footer></form>`;
    const form = dlg.querySelector('form'), msg = dlg.querySelector('.rg-msg'), send = dlg.querySelector('.rg-send');
    const say = (text, bad = false) => { msg.textContent = text; msg.classList.toggle('bad', bad); };
    dlg.addEventListener('close', () => { dlg.remove(); slot?.querySelector('.rg-open')?.focus({ preventScroll: true }); });
    dlg.addEventListener('click', e => { if (e.target === dlg || e.target.closest('[data-close]')) dlg.close(); });
    const done = (title, text) => {
      dlg.querySelector('.rg-body').innerHTML = `<div class="rg-done" tabindex="-1"><h3>${esc(title)}</h3><p>${text}</p></div>`;
      dlg.querySelector('footer').innerHTML = '<button type="button" class="btn" data-close>Done</button>';
      dlg.querySelector('.rg-done').focus();
    };
    dlg.querySelector('.rg-withdraw')?.addEventListener('click', async e => {
      e.currentTarget.disabled = true;
      const { error } = demo ? {} : await (await db()).rpc('withdraw_registration');
      if (error) { say(error.message, true); e.currentTarget.disabled = false; return; }
      mine = { ...mine, status: 'withdrawn' }; paint();
      done('Registration withdrawn', 'You can register again while registrations are open.');
    });
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData(form));
      if ((body.manager_name || '').trim().length < 2) { say('Enter your name.', true); form.manager_name.focus(); return; }
      if ((body.club_name || '').trim().length < 2) { say('Enter a club name.', true); form.club_name.focus(); return; }
      send.disabled = true; say('Sending…');
      const { data, error } = demo ? { data: { ...body, status: 'pending' } } : await (await db()).rpc('submit_registration', { p: body });
      send.disabled = false;
      if (error) { say(error.message, true); return; }
      mine = data; paint();
      done(r ? 'Changes saved' : 'Registration sent', `<b>${esc(data.club_name)}</b>${data.colour ? ` in ${esc(nameOf(data.colour).toLowerCase())}${data.colour2 ? ` and ${esc(nameOf(data.colour2).toLowerCase())}` : ''}` : ''}. The league office will let you know here.`);
    });
    document.body.append(dlg);
    dlg.showModal();
  }

  let loaded = null;
  return {
    show(el) {
      slot = el;
      (loaded ||= load().catch(() => { set = null; })).then(paint);
    },
  };
}
