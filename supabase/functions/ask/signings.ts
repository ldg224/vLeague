// Signing, release and trade advice (rebuilt 25 Dec 2026). All the judging is done here and the AI only explains it: left to search the lists itself it
// calls an unused reserve "the weakest starter" and a small gain a must-buy.
//
// Score = what a player is worth on his ratings for his position (facts.ts worth) plus how far his match ratings sit above or below what is normal for that position.
// Checked on this season's matches: the averages of a player's odd and even matches agree at r = 0.44 over 4 or 5 games each, so form is real but noisy.
// It is shrunk by apps / (apps + 6): two good games barely count, eleven count for about two thirds.
// deno-lint-ignore-file no-explicit-any
import { best, cash, day, mean, ORDER, tally, worth } from './facts.ts';

const STEADY = 6, FORM = 1.5, CLEAR = 0.6, SMALL = 0.25;
const LEAST: Record<string, number> = { GK: 1, DEF: 4, MID: 3, FWD: 3 };   // the Office's least of each position (office_settings.pos_min)
const POS: Record<string, string> = { GK: 'goalkeepers', DEF: 'defenders', MID: 'midfielders', FWD: 'forwards' };
const PENALTY = [[25000, 21], [20000, 15], [15000, 10], [10000, 6], [5000, 3], [0, 1]];
const sum = (l: any[]) => l.reduce((n, p) => n + p.value, 0);
const nth = (n: number) => `${n}${[, 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th'}`;

function judge(d: any, hidden: Set<string>) {
  const pre = new Set(d.rounds.filter((r: any) => r.kind === 'preseason').map((r: any) => r.week));
  const played = d.fixtures.filter((f: any) => f.result && !pre.has(f.week) && !hidden.has(f.id)).sort((a: any, b: any) => +new Date(a.at) - +new Date(b.at));
  const T = tally(played), byId = new Map<string, any>(d.players.map((p: any) => [String(p.id), p])), all: Record<string, number[]> = {};
  for (const [id, t] of Object.entries(T)) { const p = byId.get(id); if (p) (all[p.pos] ||= []).push(...t.r); }
  const normal = (pos: string) => (all[pos]?.length ? mean(all[pos]) : 6.8);
  const score = (p: any) => { const r = T[p.id]?.r || []; return worth(p) + (r.length ? FORM * (mean(r) - normal(p.pos)) * r.length / (r.length + STEADY) : 0); };
  const top = (a: any, b: any) => score(b) - score(a);
  const squad = (code: string | null) => d.players.filter((p: any) => (p.club || null) === code).sort(best);
  // Who really plays: starts in the club's last five matches (45 minutes or more).
  const starts = (code: string) => {
    const games = played.filter((f: any) => [f.home, f.away].includes(code)).slice(-5), n: Record<string, number> = {};
    for (const f of games) for (const [id, s] of Object.entries<any>(f.result.players || {})) if (s.min >= 45 && byId.get(id)?.club === code) n[id] = (n[id] || 0) + 1;
    return { games: games.length, n };
  };
  return { T, byId, score, top, squad, starts, normal };
}

// How many of each position a club plays: the asker's saved sheet, else its last line-up, else 4-3-3.
function shapeOf(d: any, start: any, byId: Map<string, any>): { need: Record<string, number>; name: string } {
  const last = (d.lineups || []).filter((l: any) => l.club === start.club && !l.random).sort((a: any, b: any) => +new Date(d.rounds.find((r: any) => r.week === b.week)?.locks || 0) - +new Date(d.rounds.find((r: any) => r.week === a.week)?.locks || 0))[0];
  for (const s of [start.sheet, last]) {
    const n = /^\d(-\d){2,4}$/.test(s?.formation || '') ? s.formation.split('-').map(Number) : null;
    if (n && n.reduce((a: number, b: number) => a + b, 0) === 10) return { need: { GK: 1, DEF: n[0], MID: n.slice(1, -1).reduce((a: number, b: number) => a + b, 0), FWD: n.at(-1) }, name: s.formation };
  }
  return { need: { GK: 1, DEF: 4, MID: 3, FWD: 3 }, name: '4-3-3' };
}

const size = (g: number) => (g >= CLEAR ? 'a clear upgrade' : g >= SMALL ? 'a small upgrade' : g > -SMALL ? 'about the same' : 'weaker');
const points = (over: number) => (over <= 0 ? 0 : PENALTY.find(([n]) => over > n)![1]);

export function transferText(d: any, start: any, hidden: Set<string> = new Set()): string {
  const code = start?.club; if (!code || !d.office) return '';
  const { T, byId, score, top, squad, starts, normal } = judge(d, hidden), mine = squad(code), { need, name } = shapeOf(d, start, byId), use = starts(code);
  const cap = d.office.cap, limit = cap + (d.office.over_limit ?? 30000), bill = sum(mine) + (d.fees?.[code] || 0);
  const versus = (b: number) => (b === cap ? 'exactly at the cap' : b > cap ? `${cash(b - cap)} OVER the cap` : `${cash(cap - b)} under the cap`);
  const now = points(bill - cap), extra = (b: number) => Math.max(0, points(b - cap) - now);   // league points on top of what the bill already costs
  const cost = (b: number) => `bill ${cash(b)}, ${versus(b)}${b > cap ? ` (${extra(b) ? `${extra(b)} more league point${extra(b) === 1 ? '' : 's'} lost than now` : 'no more points lost than now'} if the season average ends there)` : ''}`;
  const fee = (p: any) => (start.releases != null && start.releases <= 0 ? Math.round(p.value * 0.1) : 0);   // no free releases left: 10% of his wage stays on the bill
  const allowed = (b: number) => b <= limit || b <= bill;   // the Office refuses the rest
  const about = (p: any) => {
    const t = T[p.id], extra = !t ? '' : p.pos === 'GK' ? `, ${t.sv} saves` : p.pos === 'DEF' ? `, ${t.tk} tackles, ${t.int} interceptions` : `, ${t.g} goals, ${t.a} assists, ${t.kp} key passes`;
    return `${p.name} (${p.off}/${p.def}, wage ${cash(p.value)}, ${t?.r.length ? `average rating ${mean(t.r).toFixed(1)} in ${t.apps} match${t.apps === 1 ? '' : 'es'}, latest ${t.r.slice(-3).map((x: number) => x.toFixed(1)).join(' then ')}${extra}` : 'no matches this season, so judged on ratings only'})`;
  };
  const gone = new Set((d.moves || []).filter((m: any) => m.kind === 'release' && m.from === code).map((m: any) => String(m.player)));   // released players can't be signed back
  const at = (pos: string) => mine.filter((p: any) => p.pos === pos).sort(top), xi = (pos: string) => at(pos).slice(0, need[pos]);
  const reserves = mine.filter((p: any) => !xi(p.pos).includes(p) && !use.n[p.id]);
  const out = [`WAGES: bill ${cash(bill)}, cap ${cash(cap)}: ${versus(bill)}. ${d.office.open ? `Transfer window open${d.office.closes ? ` until ${day({ at: d.office.closes })}` : ''}.` : `Transfer window closed${d.office.anytime ? ', but free agents can still be signed' : ''}.`} What counts is the average bill over league matches from 1 January, so a small overspend can be offset later.`,
    `HOW THIS IS JUDGED: ratings for the position plus form, where a few matches count for little. "Clear upgrade", "small upgrade" and "about the same" below are already worked out; use those words. Their formation is ${name}.`,
    'SQUAD CHECK, position by position'];
  const weakSpots: string[] = [], colds: string[] = [], changes: string[] = [];
  const findings: { g: number; pts: number; text: string }[] = [];
  for (const pos of ORDER) {
    if (!need[pos]) { out.push(`${pos}: not used in their formation.`); continue; }
    const own = at(pos), eleven = xi(pos), k = Math.min(need[pos], LEAST[pos]), line = (l: any[]) => mean(l.slice(0, k).map(score));   // as many as every club must have, so all clubs can be ranked
    if (own.length < need[pos]) weakSpots.push(`${POS[pos]} (short of players)`);
    if (own.length < need[pos]) out.push(`${pos}: SHORT, has ${own.length} and needs ${need[pos]}.`);
    const others = d.clubs.map((c: any) => ({ c: c.code, l: squad(c.code).filter((p: any) => p.pos === pos).sort(top).slice(0, k) })).filter((x: any) => x.l.length === k);
    const place = own.length >= need[pos] ? others.filter((x: any) => x.c !== code && line(x.l) > line(eleven) + 1e-9).length + 1 : 0;
    if (place > others.length * 2 / 3) weakSpots.push(`${POS[pos]} (${nth(place)} of ${others.length} clubs)`);
    const say = (p: any) => `${about(p)}, started ${use.n[p.id] || 0} of the last ${use.games}`;
    out.push(`${pos}: ${place ? `their best ${k} rank ${nth(place)} of ${others.length} clubs${place <= others.length / 3 ? ', a strength' : place > others.length * 2 / 3 ? ', a WEAK SPOT' : ', middling'}. ` : ''}Best first: ${own.map(say).join('; ') || 'nobody'}.`);
    // The bench first: it costs nothing.
    const regular = [...own].sort((a, b) => (use.n[b.id] || 0) - (use.n[a.id] || 0)).slice(0, need[pos]).filter(p => use.n[p.id]), worst = [...regular].sort(top).at(-1), sub = eleven.find((p: any) => !regular.includes(p));
    const isCold = (p: any) => T[p.id]?.r.length >= 5 && mean(T[p.id].r.slice(-3)) < normal(pos) - 0.6;
    if (worst && sub && !eleven.includes(worst) && score(sub) - score(worst) >= SMALL && !isCold(sub)) changes.push(`${sub.name} for ${worst.name}`);
    if (worst && sub && !eleven.includes(worst) && score(sub) - score(worst) >= SMALL) out.push(`  Already in the squad: ${sub.name} is ${size(score(sub) - score(worst))} on ${worst.name}, who has been starting${isCold(sub) ? `, on ratings; but ${sub.name} is out of form, so it is a close call` : ''}. Free to change.`);
    const cold = own.filter((p: any) => (regular.includes(p) || eleven.includes(p)) && isCold(p));
    colds.push(...cold.map((p: any) => `${p.name} (${pos}, last three ${T[p.id].r.slice(-3).map((x: number) => x.toFixed(1)).join(', ')})`));
    if (cold.length) out.push(`  Out of form lately: ${cold.map(p => `${p.name} (last three ${T[p.id].r.slice(-3).map((x: number) => x.toFixed(1)).join(', ')}; ${pos} average is ${normal(pos).toFixed(1)})`).join('; ')}.`);
    const weak = own.length >= need[pos] ? eleven.at(-1) : null, base = weak ? score(weak) : -Infinity;
    // Who makes way: the lowest-judged player there outside the XI, if the Office's least for the position still holds; otherwise the man he replaces.
    const spare = own.filter(p => !eleven.includes(p)).at(-1) || weak, dropped = (p: any) => (spare ? bill - spare.value + fee(spare) + p.value : bill + p.value), swapped = (p: any) => (spare ? bill - spare.value + p.value : bill + p.value);
    const deal = (p: any) => { const keep = bill + p.value, drop = dropped(p), g = score(p) - base; return `${weak ? `${size(g)} on ${weak.name}, ` : ''}${spare ? `releasing ${spare.name}${fee(spare) ? ` (no free releases left, so ${cash(fee(spare))} of his wage stays)` : ''}: ${cost(drop)}; ` : ''}releasing nobody: ${allowed(keep) ? cost(keep) : 'over the most the Office allows'}`; };
    const free = squad(null).filter((p: any) => p.pos === pos && !gone.has(String(p.id))).sort(top), good = free.filter((p: any) => (!weak || score(p) - base >= SMALL) && allowed(dropped(p)));
    out.push(`  Free agents: ${good.length ? good.slice(0, 3).map((p: any) => `${about(p)}: ${deal(p)}`).join(' | ') : 'nobody better than their XI'}.${good.length > 3 ? ` ${good.length - 3} more would also improve it.` : ''} All compared, best first: ${free.slice(0, 7).map((p: any) => { const r = T[p.id]?.r || []; return `${p.name} ${p.off}/${p.def} ${cash(p.value)} ${r.length ? `${mean(r).toFixed(1)} in ${r.length}` : 'no matches'}${weak ? ` (${size(score(p) - base)})` : ''}`; }).join(', ') || 'none'}.`);
    for (const p of good.slice(0, 1)) findings.push({ g: weak ? score(p) - base : 9, pts: extra(dropped(p)), text: `sign free agent ${p.name} (${pos})${weak ? `, ${size(score(p) - base)} on ${weak.name}` : ', they are short there'}, ${cost(dropped(p))}${spare ? ` after releasing ${spare.name}` : ''}` });
    // Other clubs' players: only ones who aren't regulars there, as nobody sells a regular cheaply.
    const targets = d.clubs.filter((c: any) => c.code !== code).flatMap((c: any) => { const u = starts(c.code), key = squad(c.code).filter((p: any) => p.pos === pos).sort(top).slice(0, need[pos]); return squad(c.code).filter((p: any) => p.pos === pos && !key.includes(p) && (u.n[p.id] || 0) <= u.games / 2).map((p: any) => ({ p, c })); })
      .filter((x: any) => weak && score(x.p) - base >= SMALL && allowed(swapped(x.p))).sort((a: any, b: any) => top(a.p, b.p)).slice(0, 2);
    if (targets.length) {
      out.push(`  Trade targets who aren't regulars at their club: ${targets.map(({ p, c }: any) => {
        const swap = reserves.filter((m: any) => { const theirs = squad(c.code).filter((x: any) => x.pos === m.pos).sort(top).slice(0, need[m.pos] || LEAST[m.pos]); return theirs.length && score(m) - score(theirs.at(-1)) >= SMALL; }).sort(top)[0];
        return `${about(p)} of ${c.name}: ${size(score(p) - base)} on ${weak.name}; if ${spare.name} makes way: ${cost(swapped(p))}${swap ? `; ${swap.name} would improve them, so offer him` : ''}`; }).join(' | ')}.`);
      findings.push({ g: score(targets[0].p) - base, pts: extra(swapped(targets[0].p)), text: `trade for ${targets[0].p.name} of ${targets[0].c.name} (${pos}), ${size(score(targets[0].p) - base)} on ${weak.name}, ${cost(swapped(targets[0].p))} if ${spare.name} makes way` });
    }
  }
  const ranked = findings.sort((a, b) => b.g - a.g), pick = (ok: (x: any) => boolean, n: number) => ranked.filter(ok).slice(0, n).map((x, i) => `${i + 1}. ${x.text}`).join('; ');
  const yes = pick(x => x.g >= CLEAR && !x.pts, 3), dear = pick(x => x.g >= CLEAR && x.pts > 0, 2), minor = pick(x => x.g < CLEAR && !x.pts, 2), no = pick(x => x.g < CLEAR && x.pts > 0, 2);
  out.push(`VERDICT ON WEAK SPOTS: ${weakSpots.length ? weakSpots.join(', ') : 'no position is weak compared with the other clubs'}. Regulars out of form: ${colds.join('; ') || 'nobody'}. Free changes from their own squad: ${changes.join('; ') || 'none needed'}.`);
  out.push(`VERDICT ON SIGNINGS: ${yes ? `worth doing: ${yes}.` : dear ? 'no clear upgrade comes free of points.' : 'nobody available is a clear upgrade, so there is no need to sign anyone.'}${dear ? ` Clear upgrades that would cost league points, so only if they save wages elsewhere: ${dear}.` : ''}${minor ? ` Small gains, optional: ${minor}.` : ''}${no ? ` Leave these out unless asked about them, as a small gain isn’t worth league points: ${no}.` : ''}`);
  if (reserves.length) out.push(`NOT USED in the last ${use.games} and not in their best XI, so the first to release or trade: ${reserves.sort(top).reverse().map((p: any) => `${p.name} (${p.pos}, ${cash(p.value)})`).join(', ')}. The Office keeps at least 1 GK, 4 DEF, 3 MID, 3 FWD and 11 players.`);
  return out.join('\n');
}

// A waiting offer in full: every player each way, what it does to the club's best XI, and the bill after it.
export function dealText(d: any, start: any, x: any, hidden: Set<string> = new Set()): string {
  const code = start.club, { T, byId, score, top, squad, starts } = judge(d, hidden), mine = x.from === code, { need } = shapeOf(d, start, byId), use = starts(code);
  const list = (l: any[]) => (l || []).map(id => byId.get(String(id))).filter(Boolean) as any[], out = list(mine ? x.give : x.get), into = list(mine ? x.get : x.give);
  const say = (l: any[]) => l.map(p => { const r = T[p.id]?.r || []; return `${p.name} (${p.pos}, ${p.off} offense, ${p.def} defense, wage ${cash(p.value)}, ${r.length ? `average rating ${mean(r).toFixed(1)} in ${r.length}` : 'no matches'}${p.club === code ? `, started ${use.n[p.id] || 0} of your last ${use.games}` : ''})`; }).join(' and ') || 'nobody';
  const before = squad(code), after = [...before.filter((p: any) => !out.includes(p)), ...into], bill = sum(before) + (d.fees?.[code] || 0), then = bill - sum(out) + sum(into), cap = d.office?.cap;
  const line = (l: any[], pos: string) => l.filter(p => p.pos === pos).sort(top).slice(0, need[pos]), short = ORDER.filter(pos => after.filter(p => p.pos === pos).length < Math.max(need[pos], LEAST[pos]));
  const change = ORDER.map(pos => ({ pos, g: line(after, pos).reduce((n, p) => n + score(p), 0) - line(before, pos).reduce((n, p) => n + score(p), 0) })), g = change.reduce((n, c) => n + c.g, 0);
  const word = (n: number) => (n >= CLEAR ? 'clearly stronger' : n >= SMALL ? 'slightly stronger' : n > -SMALL ? 'about the same' : n > -CLEAR ? 'slightly weaker' : 'clearly weaker');
  return `going out, ${out.length}: ${say(out)}; coming in, ${into.length}: ${say(into)}; effect on your best XI: ${short.length ? `leaves you short of ${short.map(p => POS[p]).join(' and ')}` : `${word(g)}${change.some(c => Math.abs(c.g) >= SMALL) ? ` (${change.filter(c => Math.abs(c.g) >= SMALL).map(c => `${POS[c.pos]} ${word(c.g)}`).join(', ')})` : ''}`}; your wage bill goes from ${cash(bill)} to ${cash(then)}${cap ? `, ${then > cap ? `${cash(then - cap)} over` : `${cash(cap - then)} under`} the cap` : ''}`;
}
