// Editor -> Sign-ups (17 Dec 2026, migration 0132): open sign-ups and season registrations.
//   - Registrations: the switch that opens them (registration_settings: open, the season's name, a note shown above the form)
//   - every registration for that season, newest first, with Accept / Decline and a note the person sees (office_decide_registration)
//   - the fan accounts: everyone who made their own account (office_fans), with their email and when they joined
// Accepting doesn't make a club: that happens when the new season is set up.
//   signupsView() -> the tab's shell;  mountSignups({ db, esc, explain }) -> fills it in
export const signupsView = () => '<h1>Sign-ups</h1><div id="su-ed"><p class="quiet">Loading…</p></div>';

const STATUS = { pending: ['Waiting', 'warn'], accepted: ['Accepted', 'approved'], declined: ['Declined', ''], withdrawn: ['Withdrawn', ''] };
const day = iso => new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });

export async function mountSignups({ db, esc, explain }) {
  const root = document.getElementById('su-ed');
  if (!root) return;
  const c = await db();
  let S = null, regs = [], fans = [], msg = '', bad = false;

  const load = async () => {
    const [s, f] = await Promise.all([c.from('registration_settings').select('*').eq('id', 1).maybeSingle(), c.rpc('office_fans')]);
    if (s.error) throw new Error(explain(s.error));
    S = s.data;
    const r = await c.from('registrations').select('*').eq('season', S.season).order('created_at', { ascending: false });
    regs = r.data || []; fans = f.error ? [] : f.data || [];
  };
  const emailOf = id => fans.find(x => x.id === id)?.email || '';

  const reg = r => {
    const [label, cls] = STATUS[r.status] || [r.status, ''];
    const dot = hex => hex ? `<i class="su-dot" style="--c:${esc(hex)}"></i>` : '';
    return `<li class="su-row" data-id="${r.id}">
      <div class="su-main"><p class="su-club">${dot(r.colour)}${dot(r.colour2)}<b>${esc(r.club_name)}</b> <span class="ed-pill ${cls}">${label}</span></p>
        <p class="su-sub">${esc(r.manager_name)}${emailOf(r.user_id) ? ` · ${esc(emailOf(r.user_id))}` : ''} · sent ${day(r.updated_at)}</p>
        ${r.about ? `<p class="su-about">${esc(r.about)}</p>` : ''}
        ${r.office_note ? `<p class="su-about"><b>Your note:</b> ${esc(r.office_note)}</p>` : ''}</div>
      ${r.status === 'withdrawn' ? '' : `<div class="su-act">
        <input class="su-note" maxlength="300" placeholder="Note for them (optional)" aria-label="Note for ${esc(r.manager_name)}">
        <div class="ed-actions">${r.status !== 'accepted' ? '<button class="btn small" type="button" data-v="accepted">Accept</button>' : ''}
          ${r.status !== 'declined' ? '<button class="btn ghost small" type="button" data-v="declined">Decline</button>' : ''}
          ${r.status !== 'pending' ? '<button class="btn ghost small" type="button" data-v="pending">Back to waiting</button>' : ''}</div></div>`}
    </li>`;
  };

  const draw = () => {
    const waiting = regs.filter(r => r.status === 'pending').length;
    root.innerHTML = `<section class="nw-card su-card"><h2>Registrations</h2>
        <p class="quiet">While open, anyone signed in without a club sees a card on the league page to register, and the sign-in page says so.</p>
        <form class="su-set" novalidate>
          <label class="su-switch"><input type="checkbox" name="open"${S.open ? ' checked' : ''}><span>Registrations are ${S.open ? 'open' : 'closed'}</span></label>
          <label>Season<input name="season" maxlength="40" value="${esc(S.season)}"></label>
          <label>Note above the form <small>(optional)</small><input name="note" maxlength="300" value="${esc(S.note || '')}" placeholder="Such as when the season starts"></label>
          <div class="ed-actions"><button class="btn small" type="submit">Save</button></div>
        </form>
        <p class="ed-msg${bad ? ' bad' : ''}" role="status">${esc(msg)}</p></section>
      <section class="nw-card su-card"><h2>${esc(S.season)} <span class="ed-count-dim">${regs.length}</span>${waiting ? ` <span class="ed-count">${waiting} waiting</span>` : ''}</h2>
        ${regs.length ? `<ul class="su-list">${regs.map(reg).join('')}</ul>` : '<p class="quiet">No registrations yet.</p>'}</section>
      <section class="nw-card su-card"><h2>Fan accounts <span class="ed-count-dim">${fans.length}</span></h2>
        <p class="quiet">People who made their own account. They can follow the league and watch matches; they can’t pick teams or see anything private.</p>
        ${fans.length ? `<ul class="su-list">${fans.map(f => `<li class="su-row"><div class="su-main"><p class="su-club"><b>${esc(f.display_name || f.email.split('@')[0])}</b>${f.confirmed ? '' : ' <span class="ed-pill">Not confirmed</span>'}</p>
          <p class="su-sub">${esc(f.email)} · joined ${day(f.created_at)}${f.last_sign_in ? ` · last in ${day(f.last_sign_in)}` : ''}</p></div></li>`).join('')}</ul>` : '<p class="quiet">No fan accounts yet.</p>'}</section>`;
  };

  const say = (t, b = false) => { msg = t; bad = b; };
  root.addEventListener('submit', async e => {
    if (!e.target.classList.contains('su-set')) return;
    e.preventDefault();
    const f = new FormData(e.target);
    const { error } = await c.from('registration_settings').update({ open: f.get('open') === 'on', season: String(f.get('season') || '').trim() || S.season, note: String(f.get('note') || '').trim() || null, updated_at: new Date().toISOString() }).eq('id', 1);
    say(error ? explain(error) : 'Saved.', Boolean(error));
    await load().catch(() => {}); draw();
  });
  root.addEventListener('click', async e => {
    const b = e.target.closest('[data-v]'); if (!b) return;
    const row = b.closest('.su-row'); b.disabled = true;
    const { error } = await c.rpc('office_decide_registration', { rid: Number(row.dataset.id), verdict: b.dataset.v, note: row.querySelector('.su-note')?.value || null });
    say(error ? explain(error) : { accepted: 'Accepted.', declined: 'Declined.', pending: 'Back to waiting.' }[b.dataset.v], Boolean(error));
    await load().catch(() => {}); draw();
  });

  try { await load(); draw(); } catch (x) { root.innerHTML = `<p class="ed-msg bad">${esc(x.message)}</p>`; }
}
