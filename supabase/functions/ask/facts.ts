// Turns ask_facts() (migration 0144) into the short text the AI answers from. Every sum is done here, never by the AI.
// `hidden`: fixture ids the asker hasn't opened yet (spoiler-free); they count as not played, as everywhere on the site.
// deno-lint-ignore-file no-explicit-any
import { bans, cupText, tacticWords } from './more.ts';
const SUMS = ['g', 'a', 'sh', 'xg', 'kp', 'tk', 'int', 'sv', 'yc', 'rc'];

export const day = (f: any) => new Date(f.at).toLocaleString('en-AU', { timeZone: 'Australia/Melbourne', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
// Best first within each position, so a pick from the top of the list is a sound one: defenders mostly on defense, forwards mostly on offense. A keeper's saving
// comes from defense alone (js/sim/hcl_sim/ratings.py); offense only touches his kicking, so it counts for nothing here.
export const ORDER = ['GK', 'DEF', 'MID', 'FWD'], WEIGHT: Record<string, number> = { GK: 0, DEF: 0.25, MID: 0.5, FWD: 0.75 };
export const worth = (p: any) => p.off * (WEIGHT[p.pos] ?? 0.5) + p.def * (1 - (WEIGHT[p.pos] ?? 0.5));
export const best = (a: any, b: any) => ORDER.indexOf(a.pos) - ORDER.indexOf(b.pos) || worth(b) - worth(a);

// Each player's season so far, over the given matches.
export function tally(played: any[]): Record<string, any> {
  const totals: Record<string, any> = {};
  for (const f of played) for (const [id, s] of Object.entries<any>(f.result.players || {})) {
    if (!s.min) continue;
    const t = totals[id] ||= { apps: 0, r: [], ...Object.fromEntries(SUMS.map(k => [k, 0])) };
    t.apps++; if (s.r != null) t.r.push(s.r);
    for (const k of SUMS) t[k] += s[k] || 0;
  }
  return totals;
}
export const mean = (l: number[]) => l.reduce((x, y) => x + y, 0) / l.length;
export const cash = (n: number) => `$${Math.round(n).toLocaleString('en-AU')}`;
export const form = (t: any) => mean(t.r);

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

  const totals = tally(played);
  const type = (f: any) => kind(f) + (f.cup ? ' + Summer Cup' : '');
  const player = (p: any) => {
    const s = totals[p.id], base = `${p.name}|${p.pos}|${p.off}|${p.def}|${p.value}`;
    if (!s) return base;
    const avg = s.r.length ? mean(s.r).toFixed(1) : '-';
    return `${base}|${s.apps}|${s.g}|${s.a}|${avg}|${s.r.slice(-3).join(' ')}|${s.sh}|${s.xg.toFixed(1)}|${s.kp}|${s.tk}|${s.int}|${s.sv}|${s.yc}|${s.rc}`;
  };
  return [
    `NOW: ${day({ at: now })} (Melbourne; all times below are too)`,
    '', 'CLUBS (code, name, nickname, manager)', ...d.clubs.map((c: any) => [c.code, c.name, c.short, c.manager].join(', ')),
    '', 'LEAGUE TABLE (position club played W-D-L goals-for:against points, last five oldest first)',
    ...rows.map((t, i) => `${i + 1} ${t.code} ${t.p} ${t.w}-${t.d}-${t.l} ${t.gf}:${t.ga} ${t.pts}pts ${t.form.slice(-5)}`),
    ...(d.points.length ? ['', 'POINTS ADDED OR TAKEN (already in the table)', ...d.points.map((a: any) => `${a.club} ${a.points}: ${a.reason}`)] : []),
    '', 'RESULTS (date, type, home score away; then goals as minute, scorer, club, assist; then the best player)', ...played.map((f: any) => `${day(f)} ${type(f)}: ${f.home} ${f.result.home}-${f.result.away} ${f.away} (${f.result.home === f.result.away ? 'draw' : `${f.result.home > f.result.away ? f.home : f.away} won`})${goals(f)}`),
    '', 'HEAD TO HEAD THIS SEASON (scores are winner first; same matches as above)', ...meetings(played, d.clubs.map((c: any) => c.code)),
    '', cupText(d, hidden), '', 'COMING UP', ...d.fixtures.filter((f: any) => new Date(f.at) > now && f.home && f.away).slice(0, 25).map((f: any) => `${day(f)} ${type(f)}: ${f.home} v ${f.away}`),
    '', 'PLAYERS BY CLUB (name|position|offense|defense|value|apps|goals|assists|average match rating|last 3 ratings|shots|xG|key passes|tackles|interceptions|saves|yellows|reds; no preseason games). Within a club, players are grouped by position with the strongest first.',
    ...[...d.clubs.map((c: any) => c.code), null].flatMap(code => [`[${code || 'FREE AGENTS'}]`, ...d.players.filter((p: any) => (p.club || null) === code).sort(best).map(player)]),
  ].join('\n');
}

export const goals = (f: any) => { const g = f.result.goals || []; return `${g.length ? `; goals: ${g.map((x: any) => `${x.min}' ${x.who} ${x.og ? 'own goal, for ' : ''}${x.team}${x.pen ? ' penalty' : ''}${x.by ? ` (${x.by})` : ''}`).join(', ')}` : ''}${f.result.players?.[f.result.motm]?.name ? `; best player ${f.result.players[f.result.motm].name}` : ''}`; };

// Who beat whom, said outright from each club's side: left to turn a score or a record round, the AI gets it backwards or invents a match.
function meetings(played: any[], codes: string[]): string[] {
  return codes.map(me => {
    const beat: string[] = [], lost: string[] = [], drew: string[] = [], met = new Set([me]);
    for (const f of played) {
      if (![f.home, f.away].includes(me)) continue;
      const [them, us, they] = f.home === me ? [f.away, f.result.home, f.result.away] : [f.home, f.result.away, f.result.home];
      met.add(them);
      if (us > they) beat.push(`${them} ${us}-${they}`); else if (us < they) lost.push(`${them} ${they}-${us}`); else drew.push(`${them} ${us}-${they}`);
    }
    const say = (l: string[]) => l.join(', ') || 'nobody', not = codes.filter(c => !met.has(c));
    return `${me}: clubs that beat ${me}: ${say(lost)} | clubs that drew with ${me}: ${say(drew)} | clubs ${me} beat: ${say(beat)} | not played: ${say(not)}`;
  });
}

// What line-up help rests on, worked out here because the AI gets it wrong: the club's next matches and its strongest XI on ratings, in the formation
// named in the question, else the saved sheet's, else 4-3-3.
export function clubText(d: any, start: any, question: string, now = new Date()): string {
  // Banned for the next match (never a friendly): left out of the XI.
  const code = start?.club; if (!code) return '';
  const ahead = d.fixtures.filter((f: any) => new Date(f.at) > now && f.home && f.away && [f.home, f.away].includes(code)), out = new Set((ahead[0] && bans(d).get(ahead[0].id) || []).map(b => b.id));
  const next = ahead.slice(0, 3)
    .map((f: any) => `${day(f)} ${f.home === code ? 'home to' : 'away at'} ${f.home === code ? f.away : f.home} (${d.rounds.find((r: any) => r.week === f.week)?.kind === 'friendly' ? 'friendly' : 'competitive'})`);
  const shape = [question.match(/\b\d(?:-\d){2,4}\b/)?.[0], start.sheet?.formation, '4-3-3'].find(s => /^\d(-\d){2,4}$/.test(s || '') && s.split('-').reduce((n: number, x: string) => n + +x, 0) === 10);
  const n = shape.split('-').map(Number), want: Record<string, number> = { GK: 1, DEF: n[0], MID: n.slice(1, -1).reduce((a: number, b: number) => a + b, 0), FWD: n.at(-1) };
  const squad = d.players.filter((p: any) => p.club === code && !out.has(String(p.id))).sort(best);
  const xi = ORDER.map(pos => `${pos}: ${squad.filter((p: any) => p.pos === pos).slice(0, want[pos]).map((p: any) => `${p.name} (${p.off}/${p.def})`).join(', ')}`);
  return `NEXT MATCH: ${next[0] || 'none set'}${next[1] ? `. After that: ${next.slice(1).join('; ')}` : ''}.\nSTRONGEST XI ON RATINGS in ${shape}, suspended players already left out (offense/defense): ${xi.join('; ')}.`;
}

// The next opponent in detail: recent results from their side, how they score and concede, and who to watch.
export function opponentText(d: any, start: any, hidden: Set<string> = new Set(), now = new Date()): string {
  const code = start?.club, f = code && d.fixtures.find((f: any) => new Date(f.at) > now && f.home && f.away && [f.home, f.away].includes(code)); if (!f) return '';
  const them = f.home === code ? f.away : f.home, pre = new Set(d.rounds.filter((r: any) => r.kind === 'preseason').map((r: any) => r.week));
  const played = d.fixtures.filter((f: any) => f.result && !pre.has(f.week) && !hidden.has(f.id)), T = tally(played);
  const games = played.filter((f: any) => [f.home, f.away].includes(them)).map((f: any) => ({ v: f.home === them ? f.away : f.home, us: f.home === them ? f.result.home : f.result.away, they: f.home === them ? f.result.away : f.result.home }));
  if (!games.length) return '';
  const per = (k: 'us' | 'they') => mean(games.map((g: any) => g[k])).toFixed(1);
  const squad = d.players.filter((p: any) => p.club === them && T[p.id]), seen = (p: any) => T[p.id].r.length >= 3;
  const line = (p: any) => `${p.name} ${p.pos} (${p.off}/${p.def}, average rating ${mean(T[p.id].r).toFixed(1)}, ${T[p.id].g} goals, ${T[p.id].a} assists in ${T[p.id].apps})`;
  const byForm = squad.filter(seen).sort((a: any, b: any) => mean(T[b.id].r) - mean(T[a.id].r)), scorers = squad.filter((p: any) => T[p.id].g).sort((a: any, b: any) => T[b.id].g - T[a.id].g);
  return `NEXT OPPONENT ${them}: last five, oldest first: ${games.slice(-5).map((g: any) => `${g.us > g.they ? 'beat' : g.us < g.they ? 'lost to' : 'drew with'} ${g.v} ${Math.max(g.us, g.they)}-${Math.min(g.us, g.they)}`).join(', ')}. Scores ${per('us')} and concedes ${per('they')} a match. Top scorers: ${scorers.slice(0, 2).map(line).join('; ') || 'none'}. In best form: ${byForm.slice(0, 2).map(line).join('; ')}. In worst form (attack them): ${byForm.slice(-2).map(line).join('; ')}.`;
}

// Who the asker should sign: each position's weakest starter, the free agents and other clubs' spare players who beat him, and what each swap does to the
// wage bill. The AI only explains these; left to search the player list itself it gives vague answers.
export function transferText(d: any, start: any, hidden: Set<string> = new Set(), now = new Date()): string {
  const code = start?.club; if (!code || !d.office) return '';
  const pre = new Set(d.rounds.filter((r: any) => r.kind === 'preseason').map((r: any) => r.week));
  const T = tally(d.fixtures.filter((f: any) => f.result && !pre.has(f.week) && !hidden.has(f.id)));
  const about = (p: any) => {
    const t = T[p.id];
    if (!t) return `${p.name} (${p.off}/${p.def}, wage ${cash(p.value)}, no matches recorded)`;
    const extra = p.pos === 'GK' ? `${t.sv} saves` : p.pos === 'DEF' ? `${t.tk} tackles, ${t.int} interceptions` : `${t.g} goals, ${t.a} assists, ${t.kp} key passes`;
    return `${p.name} (${p.off}/${p.def}, wage ${cash(p.value)}, ${t.apps} matches, average rating ${t.r.length ? mean(t.r).toFixed(1) : '-'}, ${extra})`;
  };
  const need: Record<string, number> = { GK: 1, DEF: 4, MID: 3, FWD: 3 };
  const at = (club: string | null, pos: string) => d.players.filter((p: any) => (p.club || null) === club && p.pos === pos).sort(best);
  const formOf = (p: any) => (T[p.id]?.r.length >= 3 ? mean(T[p.id].r) : 6.5);   // too few matches to judge: treated as average
  const squad = d.players.filter((p: any) => p.club === code), cap = d.office.cap, bill = squad.reduce((n: number, p: any) => n + p.value, 0) + (d.fees?.[code] || 0);
  const versus = (b: number) => (b > cap ? `${cash(b - cap)} OVER the cap` : `${cash(cap - b)} under the cap`);
  const out = [`WAGES: bill ${cash(bill)}, cap ${cash(cap)}: ${bill === cap ? 'exactly at the cap' : versus(bill)}. ${d.office.open ? `Transfer window open${d.office.closes ? ` until ${day({ at: d.office.closes })}` : ''}.` : `Transfer window closed${d.office.anytime ? ', but free agents can still be signed' : ''}.`} A club may go over the cap but its average over the season costs league points.`,
    'TRANSFER TARGETS, best first, worked out from ratings, form and wages (ratings are offense/defense):'];
  for (const pos of ORDER) {
    const mine = at(code, pos), weak = mine.slice(0, need[pos]).at(-1);
    if (!weak || mine.length < need[pos]) { out.push(`${pos}: SHORT, has ${mine.length} and needs ${need[pos]}. Free agents: ${at(null, pos).slice(0, 3).map(about).join('; ')}`); continue; }
    const swap = (p: any) => `${about(p)}${p.club ? ` of ${p.club}` : ''}: bill would be ${cash(bill - weak.value + p.value)}, ${versus(bill - weak.value + p.value)}`;
    const allowed = (p: any) => { const b = bill - weak.value + p.value; return b <= cap + (d.office.over_limit ?? 30000) || b <= bill; };   // the Office refuses the rest
    const upgrade = (l: any[]) => l.filter(p => allowed(p) && (pos !== 'GK' || worth(p) > worth(weak)) && worth(p) - worth(weak) + (formOf(p) - formOf(weak)) * 0.5 > 0.1)   // better on ratings and form together
      .sort((a, b) => (worth(b) + (formOf(b) - 6.5) * 0.5 - b.value / 10000) - (worth(a) + (formOf(a) - 6.5) * 0.5 - a.value / 10000));
    const free = upgrade(at(null, pos)).slice(0, 3), spare = upgrade(d.clubs.filter((c: any) => c.code !== code).flatMap((c: any) => at(c.code, pos).slice(need[pos]))).slice(0, 2);
    out.push(`${pos}: weakest starter is ${about(weak)}. Free agents who beat him, if swapped for him: ${free.map(swap).join('; ') || 'none worth it that the wage limit allows'}.${spare.length ? ` Trade targets (not in their own club's strongest side): ${spare.map(swap).join('; ')}.` : ''}`);
  }
  const bench = ORDER.flatMap(pos => at(code, pos).slice(need[pos]));
  if (bench.length) out.push(`OUTSIDE THEIR STRONGEST 4-3-3 (could be released or traded to free wages): ${bench.map(about).join('; ')}.`);
  return out.join('\n');
}

// The asker's own saved team sheet in words, or ''.
export function sheetText(d: any, start: any): string {
  const s = start?.sheet; if (!s) return '';
  const name = (id: any) => d.players.find((p: any) => String(p.id) === String(id))?.name;
  const xi = Object.entries(s.lineup || {}).map(([slot, id]) => name(id) && `${slot} ${name(id)}`).filter(Boolean);
  if (!xi.length) return '';
  const tactics = tacticWords(s.tactics);
  return `Their saved team sheet (only they can see this): ${s.formation}; ${xi.join(', ')}${name(s.captain) ? `; captain ${name(s.captain)}` : ''}${tactics ? `; tactics: ${tactics}` : ''}.`;
}
