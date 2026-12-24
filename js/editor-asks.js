// Editor -> League bot (S-60, migration 0146): every question managers asked the league bot and what it said, newest first, so weak answers can be found.
// Reads only; the ask function writes the log.
//   asksView() -> the tab's shell;  mountAsks({ db, esc, explain, clubs }) -> fills it in
import { nameLinker } from './player-link.js';
import { loadPlayers } from './players-data.js';
import { format } from './ask.js';

const PAGE = 50;
export const asksView = () => '<h1>League bot</h1><div id="ask-ed"><p class="quiet">Loading…</p></div>';
const when = iso => new Date(iso).toLocaleString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export async function mountAsks({ db, esc, explain, clubs = [] }) {
  const root = document.getElementById('ask-ed');
  if (!root) return;
  const c = await db();
  const link = nameLinker(await loadPlayers().catch(() => []));
  let rows = [], total = 0, club = '';
  const nameOf = code => (code ? clubs.find(x => x.code === code)?.name || code : 'League office');

  const load = async (more = false) => {
    let q = c.from('ask_log').select('id, club, question, answer, error, blocked, ms, asked_at', { count: 'exact' });
    if (club) q = club === 'office' ? q.is('club', null) : q.eq('club', club);
    if (more && rows.length) q = q.lt('id', rows.at(-1).id);
    const { data, error, count } = await q.order('id', { ascending: false }).limit(PAGE);
    if (error) throw new Error(explain(error));
    total = (more ? rows.length : 0) + (count || 0);
    rows = more ? [...rows, ...data] : data;
  };
  const row = r => `<li class="ak-row"><p class="su-sub">${esc(nameOf(r.club))} · ${when(r.asked_at)}${r.ms ? ` · ${(r.ms / 1000).toFixed(1)} s` : ''}</p>
      <p class="ak-q">${esc(r.question)}</p>
      <div class="ak-a">${r.answer ? link(format(r.answer)) : `<p><span class="ed-pill warn">${r.blocked ? 'Blocked' : 'No answer'}</span> ${esc(r.error || '')}</p>`}</div></li>`;
  const draw = (msg = '') => {
    root.innerHTML = `<section class="nw-card su-card"><h2>Questions <span class="ed-count-dim">${total}</span></h2>
      <p class="quiet">What managers asked the league bot and what it said, newest first. Only the office sees this. Saved from 24 December 2026.</p>
      <div class="su-set"><label>Club<select name="club"><option value="">All clubs</option>${clubs.map(x => `<option value="${esc(x.code)}"${x.code === club ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}<option value="office"${club === 'office' ? ' selected' : ''}>League office</option></select></label></div>
      ${rows.length ? `<ul class="su-list">${rows.map(row).join('')}</ul>` : `<p class="quiet">${club ? 'No questions from this club yet.' : 'No questions yet.'}</p>`}
      ${rows.length < total ? '<div class="ed-actions"><button class="btn ghost small" type="button" data-more>Show older</button></div>' : ''}
      <p class="ed-msg bad" role="alert">${esc(msg)}</p></section>`;
  };
  const go = async more => { try { await load(more); draw(); } catch (x) { draw(x.message); } };
  root.addEventListener('change', e => { if (e.target.name === 'club') { club = e.target.value; go(false); } });
  root.addEventListener('click', e => { const b = e.target.closest('[data-more]'); if (b) { b.disabled = true; go(true); } });
  await go(false);
}
