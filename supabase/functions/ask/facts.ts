// Turns ask_facts() (migration 0144) into the short text the AI answers from. Every sum is done here, never by the AI.
// `hidden`: fixture ids the asker hasn't opened yet (spoiler-free); they count as not played, as everywhere on the site.
// deno-lint-ignore-file no-explicit-any
const SUMS = ['g', 'a', 'sh', 'xg', 'kp', 'tk', 'int', 'sv', 'yc', 'rc'];

export function digest(d: any, hidden: Set<string> = new Set(), now = new Date()): string {
  const rounds = new Map(d.rounds.map((r: any) => [r.week, r]));
  const kind = (f: any) => { const r: any = rounds.get(f.week); return r?.table && !f.stage ? 'league' : r?.kind || 'other'; };
  const played = d.fixtures.filter((f: any) => f.result && kind(f) !== 'preseason' && !hidden.has(f.id));

  const table: Record<string, any> = Object.fromEntries(d.clubs.map((c: any) => [c.code, { code: c.code, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, red: 0, yellow: 0, form: '' }]));
  for (const f of played.filter((f: any) => kind(f) === 'league')) {
    for (const [me, gf, ga] of [[f.home, f.result.home, f.result.away], [f.away, f.result.away, f.result.home]]) {
      const t = table[me]; if (!t) continue;
      const o = gf > ga ? 'w' : gf < ga ? 'l' : 'd';
      t.p++; t.gf += gf; t.ga += ga; t[o]++; t.pts += { w: 3, d: 1, l: 0 }[o]; t.form += o.toUpperCase();
    }
    for (const c of f.result.cards || []) if (table[c.team]) table[c.team][c.card === 'yellow' ? 'yellow' : 'red']++;
  }
  for (const a of d.points) if (table[a.club]) table[a.club].pts += a.points;
  const rows = Object.values(table).sort((a, b) => b.pts - a.pts || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf || a.ga - b.ga || a.red - b.red || a.yellow - b.yellow || a.code.localeCompare(b.code));

  const totals: Record<string, any> = {};
  for (const f of played) for (const [id, s] of Object.entries<any>(f.result.players || {})) {
    if (!s.min) continue;
    const t = totals[id] ||= { apps: 0, r: [], ...Object.fromEntries(SUMS.map(k => [k, 0])) };
    t.apps++; if (s.r != null) t.r.push(s.r);
    for (const k of SUMS) t[k] += s[k] || 0;
  }
  const day = (f: any) => new Date(f.at).toLocaleString('en-AU', { timeZone: 'Australia/Melbourne', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const type = (f: any) => kind(f) + (f.cup ? ' + Summer Cup' : '');
  const player = (p: any) => {
    const s = totals[p.id], base = `${p.name}|${p.pos}|${p.off}|${p.def}|${p.value}`;
    if (!s) return base;
    const avg = s.r.length ? (s.r.reduce((x: number, y: number) => x + y, 0) / s.r.length).toFixed(1) : '-';
    return `${base}|${s.apps}|${s.g}|${s.a}|${avg}|${s.r.slice(-3).join(' ')}|${s.sh}|${s.xg.toFixed(1)}|${s.kp}|${s.tk}|${s.int}|${s.sv}|${s.yc}|${s.rc}`;
  };
  return [
    `NOW: ${day({ at: now })} (Melbourne; all times below are too)`,
    '', 'CLUBS (code, name, nickname, manager)', ...d.clubs.map((c: any) => [c.code, c.name, c.short, c.manager].join(', ')),
    '', 'LEAGUE TABLE (position club played W-D-L goals-for:against points, last five oldest first)',
    ...rows.map((t, i) => `${i + 1} ${t.code} ${t.p} ${t.w}-${t.d}-${t.l} ${t.gf}:${t.ga} ${t.pts}pts ${t.form.slice(-5)}`),
    ...(d.points.length ? ['', 'POINTS ADDED OR TAKEN (already in the table)', ...d.points.map((a: any) => `${a.club} ${a.points}: ${a.reason}`)] : []),
    '', 'RESULTS (date, type, home score away)', ...played.map((f: any) => `${day(f)} ${type(f)}: ${f.home} ${f.result.home}-${f.result.away} ${f.away}`),
    '', 'COMING UP', ...d.fixtures.filter((f: any) => new Date(f.at) > now && f.home && f.away).slice(0, 25).map((f: any) => `${day(f)} ${type(f)}: ${f.home} v ${f.away}`),
    '', 'PLAYERS BY CLUB (name|position|offense|defense|value|apps|goals|assists|average match rating|last 3 ratings|shots|xG|key passes|tackles|interceptions|saves|yellows|reds; no preseason games)',
    ...[...d.clubs.map((c: any) => c.code), null].flatMap(code => [`[${code || 'FREE AGENTS'}]`, ...d.players.filter((p: any) => (p.club || null) === code).map(player)]),
  ].join('\n');
}

// The asker's own saved team sheet in words, or ''.
export function sheetText(d: any, start: any): string {
  const s = start?.sheet; if (!s) return '';
  const name = (id: any) => d.players.find((p: any) => String(p.id) === String(id))?.name;
  const xi = Object.entries(s.lineup || {}).map(([slot, id]) => name(id) && `${slot} ${name(id)}`).filter(Boolean);
  if (!xi.length) return '';
  const tactics = Object.entries(s.tactics || {}).filter(([, v]) => typeof v === 'number').map(([k, v]) => `${k.replace('_', ' ')} ${v}`);
  return `Their saved team sheet (only they can see this): ${s.formation}; ${xi.join(', ')}${name(s.captain) ? `; captain ${name(s.captain)}` : ''}${tactics.length ? `; tactics from 0 (low) to 1 (high): ${tactics.join(', ')}` : ''}.`;
}
