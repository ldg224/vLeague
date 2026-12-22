// The words the reminder emails share: what a round is called, when it locks, and who still has to pick a team.
// Plain JS with no imports, so tests/reminder-words.test.mjs can run it. roundLabel must agree with roundLabels in js/roster.js (the test checks that).
export const TZ = 'Australia/Melbourne';

const finalCode = r => (/grand/i.test(r.name || '') ? 'GF' : /elimination/i.test(r.name || '') ? 'EF' : /semi/i.test(r.name || '') ? 'SF' : /third/i.test(r.name || '') ? 'TP' : r.kind === 'finals' ? 'SF' : null);

// What the site calls a week: "Round 10", "Round 11 · Festive Round", "Round P1 · …" or a final's name. Weeks count from preseason, rounds don't.
export function roundLabel(rounds, week) {
  let count = 0, pre = 0;
  for (const r of [...(rounds || [])].sort((a, b) => a.week - b.week)) {
    const name = r.name || null;
    let label;
    if (r.kind === 'preseason') { pre++; label = name ? `Round P${pre} · ${name}` : `Round P${pre}`; }
    else if (r.kind === 'friendly') label = name || 'Friendly';
    else {
      const fin = r.numbered === false || r.kind === 'finals' ? finalCode(r) : null;
      if (fin) label = name || ({ GF: 'Grand Final', EF: 'Elimination finals', TP: 'Third place final' })[fin] || 'Semi-finals';
      else {
        const numbered = r.numbered !== false;
        if (numbered) count++;
        const base = numbered ? `Round ${r.number_override ?? count}` : 'Special round';
        label = name ? (numbered ? `${base} · ${name}` : name) : base;
      }
    }
    if (r.week === week) return label;
  }
  return 'your next match';
}

const day = d => new Date(d).toLocaleDateString('en-CA', { timeZone: TZ });
const time = d => new Date(d).toLocaleString('en-AU', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }).replace(/\s+/g, ' ');
const weekday = d => new Date(d).toLocaleString('en-AU', { timeZone: TZ, weekday: 'short' });
export const dayTime = d => `${weekday(d)} ${time(d)}`;
// "today 1:00 pm", "tomorrow 1:00 pm", or "Wed 1:00 pm" further off, by the date in Melbourne.
export function relWhen(iso, now = Date.now()) {
  const [y, m, dd] = day(now).split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1, dd + 1)).toISOString().slice(0, 10);
  const on = day(iso);
  return on === day(now) ? `today ${time(iso)}` : on === next ? `tomorrow ${time(iso)}` : dayTime(iso);
}

// The office's email about clubs with no team sheet yet. `clubs` are names; `season` has teams, fixtures and rounds.
export function officeDigest(d, season, now = Date.now()) {
  const clubs = d.clubs || [], label = roundLabel(season?.rounds, d.week), locks = relWhen(d.locks_at, now);
  const code = new Map((season?.teams || []).map(t => [t.name, t.code])), name = new Map((season?.teams || []).map(t => [t.code, t.name]));
  const rows = clubs.map(c => {
    const me = code.get(c), f = me && (season?.fixtures || []).find(x => x.week === d.week && !x.postponed && (x.home === me || x.away === me));
    if (!f) return c;
    const [opp, words] = f.home === me ? [f.away, f.away_label] : [f.home, f.home_label];
    return `${c} (v ${opp ? name.get(opp) || opp : words || 'To be decided'}${f.starts_at ? `, ${dayTime(f.starts_at)}` : ''})`;
  });
  const one = clubs.length === 1;
  return {
    subject: one ? `${clubs[0]} haven’t picked a team: locks ${locks}` : `${clubs.length} clubs haven’t picked a team for ${label}: locks ${locks}`,
    heading: `${label}: line-ups lock ${locks}`,
    lead: one ? 'This club hasn’t submitted a team yet:' : 'These clubs haven’t submitted a team yet:',
    rows,
    end: 'Any club without a team when line-ups lock gets a random XI.',
  };
}
