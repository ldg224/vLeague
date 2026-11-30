// Editor -> Advent (S-53): how many clubs opened each door of the Advent calendar, and which ones. One row per door: the item behind it,
// "7 of 11" opened, and whether it's today's, gone or still to come; a row opens to list the clubs that opened it (with when) and the
// ones that didn't. Reads advent_state() (the office sees every door's item) and advent_opens (the office reads every club's rows, 0103).
//   adventEdView() -> the tab's shell;  mountAdventEd({ db, esc, explain, clubs, crest }) -> fills it in
import { ITEMS, adventDay, dayName } from './advent.js';

export const adventEdView = () => '<h1>Advent</h1><div id="ae-root"><p class="quiet">Loading…</p></div>';

const itemLabel = (item, amount) => item === 'coins' ? `${Number(amount || 0).toLocaleString('en-AU')} Coins` : ITEMS[item]?.name || item || '';
const at = t => new Date(t).toLocaleString('en-AU', { timeZone: 'Australia/Melbourne', weekday: 'short', hour: 'numeric', minute: '2-digit' });

// The doors with their counts: [{ day, item, amount, opened: [{ club, opened_at }] }]. Clubs no longer in the league are left out.
export function tally(doors, opens, clubs) {
  const live = new Set(clubs.map(c => c.code));
  return doors.map(d => ({ ...d, opened: opens.filter(o => o.day === d.day && live.has(o.club)).sort((a, b) => String(a.opened_at).localeCompare(String(b.opened_at))) }));
}

export async function mountAdventEd({ db, esc, explain, clubs, crest }) {
  const root = document.getElementById('ae-root');
  if (!root) return;
  const c = await db();
  const [a, b] = await Promise.all([c.rpc('advent_state'), c.from('advent_opens').select('club, day, opened_at')]);
  if (a.error || b.error) { root.innerHTML = `<p class="err">${esc(explain(a.error || b.error))}</p>`; return; }
  const live = clubs.filter(cl => cl.status !== 'withdrawn'), n = live.length, byCode = new Map(live.map(cl => [cl.code, cl]));
  const today = adventDay(), rows = tally(a.data || [], b.data || [], live);
  const name = code => esc(byCode.get(code)?.name || code);
  const who = code => `${crest(byCode.get(code)?.crest_path, code, 'ae-crest')}<span>${name(code)}</span>`;

  const row = d => {
    const k = d.opened.length, open = new Set(d.opened.map(o => o.club));
    const when = d.day === today ? 'Today' : d.day < today ? 'Closed' : `Opens ${dayName(d.day).slice(0, 3)} ${d.day} Dec`;
    const head = `<summary><span class="ae-door"><b>Door ${d.day}</b> <span>${esc(dayName(d.day).slice(0, 3))} ${d.day} Dec · ${esc(itemLabel(d.item, d.amount))}</span></span>
      <span class="ae-count${d.day === today ? ' is-today' : ''}"><b>${d.day > today ? '–' : `${k} of ${n}`}</b> <span>${when}</span></span></summary>`;
    if (d.day > today) return `<details class="dr-team ae-row">${head}<p class="ed-hint ae-body">Not open yet.</p></details>`;
    const missed = live.filter(cl => !open.has(cl.code)).map(cl => `<li>${who(cl.code)}</li>`).join('');
    return `<details class="dr-team ae-row"${d.day === today ? ' open' : ''}>${head}<div class="ae-body">
      <div><h3>Opened (${k})</h3>${k ? `<ul class="ae-list">${d.opened.map(o => `<li>${who(o.club)}<time>${esc(at(o.opened_at))}</time></li>`).join('')}</ul>` : '<p class="ed-hint">Nobody yet.</p>'}</div>
      <div><h3>${d.day === today ? 'Not yet' : 'Missed'} (${n - k})</h3>${missed ? `<ul class="ae-list">${missed}</ul>` : '<p class="ed-hint">Every club.</p>'}</div></div></details>`;
  };

  const t = rows.find(d => d.day === today);
  const lead = today < 1 ? 'The calendar opens on 1 December.' : today > 25 ? 'The calendar has finished.'
    : t ? `Today is door ${today} (${esc(itemLabel(t.item, t.amount))}): ${t.opened.length} of ${n} clubs have opened it. A door can only be opened on its own day.` : `Today is ${today} December: no door today.`;
  const past = rows.filter(d => d.day < today && d.day <= 24), total = past.reduce((s, d) => s + d.opened.length, 0);
  root.innerHTML = `<p class="ed-hint">${lead}${past.length ? ` Doors so far: ${total} of ${past.length * n} opened.` : ''}</p>
    <section class="ae-doors">${rows.map(row).join('')}</section>`;
}
