// The parts of the league bot's facts added after reading its first questions (25 Dec 2026): how the league and the tactics work, form and value lists,
// squad strength, bans, and the asker's own matches, items and squad compared with the league. As in facts.ts, every sum and ranking is done here, never by the AI.
// deno-lint-ignore-file no-explicit-any
import { best, cash, day, form, mean, ORDER, tally, worth } from './facts.ts';

// The settings as the Tactics screen names them (js/pitch.js TACTICS and js/club.js word()): managers see words there, never numbers.
const DIALS: [string, string, string, string][] = [['tempo', 'Tempo', 'slow', 'fast'], ['pressing', 'Pressing', 'low', 'high'], ['width', 'Width', 'narrow', 'wide'], ['line_height', 'Defensive line', 'deep', 'high'], ['directness', 'Passing', 'short', 'direct']];
export const tacticWords = (t: any) => DIALS.filter(([k]) => typeof t?.[k] === 'number').map(([k, label, lo, hi]) => `${label} ${t[k] === 0.5 ? 'balanced' : t[k] < 0.5 ? (t[k] <= 0.1 ? `very ${lo}` : lo) : t[k] >= 0.9 ? `very ${hi}` : hi}`).join(', ');

// What each item does: js/advent.js ITEMS and js/sim/hcl_sim/items.py.
const ITEMS: Record<string, [string, string]> = {
  sports_drink: ['Sports drink', 'one player +0.5 offense and defense for the match'],
  keeper_gloves: ['Keeper’s gloves', 'the goalkeeper +1 defense for the match'],
  golden_boots: ['Golden boots', 'one forward or midfielder +1 offense for the match'],
  golden_captain: ['Golden Captain', 'the captain +2 offense and defense, everyone else +0.5; the biggest lift of any item; can’t be used with a Boosted Captain'],
  oranges: ['Half-time oranges', 'the whole team +0.2 in the second half'],
  team_talk: ['Team talk', 'the whole team +0.3 for the last 15 minutes, only while losing'],
  deadball_socks: ['Dead-ball socks', 'better penalties and direct free kicks for the match'],
};

// Checked against the engine (js/sim/hcl_sim: tactics.shape_target, engine._update_targets, decisions, ratings). Change it when the engine changes.
export const HOW = `HOW THE MATCH ENGINE USES RATINGS
- Offense drives finishing, dribbling, passing, vision, crossing and attacking movement. Defense drives tackling, marking, strength and most of heading. Pace and stamina come from both.
- Goalkeepers: saving comes from DEFENSE only. A keeper's offense affects only his kicking, so it is close to worthless: never call a keeper better because of offense.
- A player out of position gets a lower match rating.
HOW THE TACTICS WORK (Office and match engine; each has five steps, named on the Tactics screen as below)
- Tempo (very slow, slow, balanced, fast, very fast): faster means players spend less time on the ball before they pass, run or shoot.
- Pressing (very low, low, balanced, high, very high): how far up the pitch the nearest player goes to close down the ball. From high upwards a second player joins him anywhere in that zone.
- Width (very narrow to very wide): how far apart the team spreads, with and without the ball. Wide players also push further forward.
- Defensive line (very deep, deep, balanced, high, very high): moves the whole team up or down the pitch. Higher squeezes the opponent's space but leaves more room behind; deeper protects that room but lets them come on.
- Passing (very short, short, balanced, direct, very direct): direct favours passes forward, short favours keeping it square and back.
- Late in a match a losing side automatically pushes up and speeds up, and a side protecting a lead drops off.
- Ready-made styles: Balanced, Possession, High press, Counter, Park the bus. HINT you may give: in this engine, brave set-ups tend to do better than cautious ones, and sitting deep is rarely the cure for conceding. How set-ups perform is something the office keeps to itself.
HOW THE LEAGUE WORKS
- Team sheets are picked and submitted on the Club page, and lock before kick-off (usually an hour). No sheet submitted means a random XI. A sheet with 7 to 10 players picked plays with just those (a goalkeeper is always found); with fewer than 7 the empty spots are filled automatically.
- Matches kick off at the published time. The pre-match show (warm-ups, line-ups, anthem) runs in the two and a half minutes before it. Stakes picks close 3 minutes before kick-off.
- A red card or two yellows bans a player from his next match, and the ban follows him if he moves. Friendlies give no bans and none are served in them.
- One item per match. Items and Boosted Captains can't be used in friendlies. A Boosted Captain gives the captain +1 offense and defense and teammates -0.5.
- Signings, releases and trades are made in the Office. The Market there is free agents only; a player at another club needs a trade. Trades go through only while the transfer window is open. Released players can't be signed back. Four releases a season are free, then each costs 10% of the player's wage on the bill.
- Being over the wage cap on average over league matches from 1 January costs points at the end of the regular season: $1 to $5,000 over is 1 point; $5,001 to $10,000 is 3; $10,001 to $15,000 is 6; $15,001 to $20,000 is 10; $20,001 to $25,000 is 15; $25,001 to $30,000 is 21. Nobody may go more than $30,000 over.
- The top six reach the finals.`;

const isKind = (d: any, k: string) => { const s = new Set(d.rounds.filter((r: any) => r.kind === k).map((r: any) => r.week)); return (f: any) => s.has(f.week); };
const seen = (d: any, hidden: Set<string>) => { const pre = isKind(d, 'preseason'); return d.fixtures.filter((f: any) => f.result && !pre(f) && !hidden.has(f.id)); };
const league = (d: any, hidden: Set<string>) => { const t = new Set(d.rounds.filter((r: any) => r.table).map((r: any) => r.week)); return seen(d, hidden).filter((f: any) => t.has(f.week) && !f.stage); };
const side = (f: any, code: string) => (f.home === code ? ['home', 'away'] : ['away', 'home']);
const place = (n: number) => `${n}${[, 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th'}`;

// Each club's strongest 4-3-3, as one number for attack and one for defence.
const NEED: Record<string, number> = { GK: 1, DEF: 4, MID: 3, FWD: 3 };
function strengths(d: any): any[] {
  return d.clubs.map((c: any) => {
    const squad = d.players.filter((p: any) => p.club === c.code).sort(best), xi = ORDER.flatMap(pos => squad.filter((p: any) => p.pos === pos).slice(0, NEED[pos]));
    const pick = (l: string[], k: string) => mean(xi.filter((p: any) => l.includes(p.pos)).map((p: any) => p[k]));
    const att = pick(['MID', 'FWD'], 'off'), def = pick(['GK', 'DEF', 'MID'], 'def');
    return { code: c.code, att, def, all: (att + def) / 2, n: squad.length };
  }).sort((a: any, b: any) => b.all - a.all);
}

// League-wide lists: leaders, value for money, squad strength.
export function standoutText(d: any, hidden: Set<string> = new Set()): string {
  const T = tally(seen(d, hidden)), who = (p: any) => `${p.name} (${p.club || 'free agent'})`, all = d.players.filter((p: any) => T[p.id]);
  const top = (label: string, get: (p: any) => number, show = (n: number) => String(n), from = all) => `${label}: ${from.filter((p: any) => get(p) > 0).sort((a: any, b: any) => get(b) - get(a)).slice(0, 8).map((p: any) => `${who(p)} ${show(get(p))}`).join(', ')}`;
  const steady = all.filter((p: any) => T[p.id].r.length >= 5), avg = (p: any) => mean(T[p.id].r);
  // Value for money: average rating above what players on the same wage usually get (a straight line through the league).
  const mw = mean(steady.map((p: any) => p.value)), mr = mean(steady.map(avg)), slope = steady.reduce((n: number, p: any) => n + (p.value - mw) * (avg(p) - mr), 0) / (steady.reduce((n: number, p: any) => n + (p.value - mw) ** 2, 0) || 1);
  const extra = (p: any) => avg(p) - (mr + slope * (p.value - mw));
  const value = (l: any[]) => l.slice().sort((a, b) => extra(b) - extra(a)).slice(0, 6).map(p => `${who(p)} ${p.pos} ${cash(p.value)}, average rating ${avg(p).toFixed(1)} (${extra(p).toFixed(1)} more than usual for that wage)`).join('; ');
  return ['LEADERS (all matches but preseason)', top('Goals', p => T[p.id].g), top('Assists', p => T[p.id].a), top('Average match rating, 5 or more matches', avg, n => n.toFixed(1), steady), top('Saves', p => T[p.id].sv), top('Key passes', p => T[p.id].kp), top('Tackles plus interceptions', p => T[p.id].tk + T[p.id].int),
    '', 'BEST VALUE FOR MONEY (average rating against wage, 5 or more matches)', `At clubs: ${value(steady.filter((p: any) => p.club))}`, `Free agents: ${value(steady.filter((p: any) => !p.club)) || 'none'}`,
    '', 'SQUAD STRENGTH RIGHT NOW, after every signing (average of each club’s strongest 4-3-3 on ratings; attack = offense of midfield and forwards, defence = defense of keeper, defenders and midfield)',
    ...strengths(d).map((s, i) => `${i + 1} ${s.code} attack ${s.att.toFixed(1)}, defence ${s.def.toFixed(1)}`)].join('\n');
}

// Who misses which match: as suspensions() in js/simulate.js (one competitive match for a red card or two yellows; the ban follows the player).
export function bans(d: any): Map<string, { id: string; name: string; why: string }[]> {
  const out = new Map(), pre = isKind(d, 'preseason'), fr = isKind(d, 'friendly'), t = (x: string) => +new Date(x);
  const games = d.fixtures.filter((f: any) => !fr(f)), at = (id: string, team: string, from: number, to: number) => (d.moves || []).filter((m: any) => String(m.player) === id && t(m.at) > from && t(m.at) <= to).reduce((_: any, m: any) => m.to, team);
  for (const f of games) for (const c of f.result?.cards || []) {
    if (!['red', 'second_yellow'].includes(c.card)) continue;
    const g = games.find((g: any) => t(g.at) > t(f.at) && pre(g) === pre(f) && [g.home, g.away].includes(at(String(c.player), c.team, t(f.at), t(g.at)) || '-'));
    if (g) out.set(g.id, [...(out.get(g.id) || []), { id: String(c.player), name: c.name, why: `${c.card === 'red' ? 'red card' : 'two yellows'} v ${f.home === c.team ? f.away : f.home}` }]);
  }
  return out;
}

// The Summer Cup groups, by the site's rules (js/summer-cup.js): points, then the matches between the level clubs, goal difference, goals. And past champions.
export function cupTables(d: any, hidden: Set<string> = new Set()): Record<string, any[]> {
  const out: Record<string, any[]> = {};
  for (const g of d.cup_groups || []) (out[g.grp] ||= []).push(g.club);
  for (const k of Object.keys(out)) {
    const games = seen(d, hidden).filter((f: any) => f.cup && !f.stage && out[k].includes(f.home) && out[k].includes(f.away));
    const row = (c: string, only: string[]) => games.filter((f: any) => [f.home, f.away].includes(c) && only.includes(f.home) && only.includes(f.away)).reduce((r: any, f: any) => {
      const [u, o] = side(f, c), a = f.result[u], b = f.result[o]; return { club: c, p: r.p + 1, pts: r.pts + (a > b ? 3 : a === b ? 1 : 0), gd: r.gd + a - b, gf: r.gf + a };
    }, { club: c, p: 0, pts: 0, gd: 0, gf: 0 });
    const rows = out[k].map(c => row(c, out[k]));
    out[k] = rows.map(r => ({ ...r, h: row(r.club, rows.filter(x => x.pts === r.pts).map(x => x.club)) })).sort((a, b) => b.pts - a.pts || b.h.pts - a.h.pts || b.h.gd - a.h.gd || b.h.gf - a.h.gf || b.gd - a.gd || b.gf - a.gf);
  }
  return out;
}
export function cupText(d: any, hidden: Set<string> = new Set()): string {
  const when = (f: any) => day(f), ko = (cup: boolean, s: string) => d.fixtures.filter((f: any) => Boolean(f.cup) === cup && f.stage === s).map(when).join(' and ') || 'date not set';
  const by: Record<string, string[]> = {};
  for (const h of d.honours || []) (by[`${h.league} ${h.season}, ${h.comp}`] ||= []).push(`${h.place === 'winner' ? 'won by' : 'runner-up'} ${h.club ? d.clubs.find((c: any) => c.code === h.club)?.name || h.club : `${h.past}${h.manager ? ` (${h.manager})` : ''}`}`);
  return ['SUMMER CUP GROUPS SO FAR (best first; the three group winners and the best runner-up on points a match go through)', ...Object.entries(cupTables(d, hidden)).map(([g, rows]) => `Group ${g}: ${rows.map((r, i) => `${i + 1} ${r.club} ${r.pts}pts from ${r.p}, goal difference ${r.gd}`).join('; ')}`),
    `Cup semi-finals: ${ko(true, 'SF')}. Cup final: ${ko(true, 'GF')}. They don't count for the league.`,
    `LEAGUE FINALS: elimination finals 3rd v 6th and 4th v 5th (${ko(false, 'EF')}); semi-finals 1st and 2nd v the winners (${ko(false, 'SF')}); final (${ko(false, 'GF')}).`,
    'PAST CHAMPIONS (oldest first; the current season is the first of vLeague)', ...Object.entries(by).map(([k, l]) => `${k}: ${l.join(', ')}`)].join('\n');
}

// The asker's club against the league, its last matches with the tactics used, its bans, items and Boosted Captains.
export function reviewText(d: any, start: any, hidden: Set<string> = new Set(), now = new Date()): string {
  const code = start?.club; if (!code) return '';
  const fr = isKind(d, 'friendly'), out: string[] = [];
  // One line per measure, best club first, so "what is my main problem" has an answer.
  const games = league(d, hidden), rows = d.clubs.map((c: any) => {
    const mine = games.filter((f: any) => [f.home, f.away].includes(c.code) && f.result.stats?.home), sum = (who: 0 | 1, k: string) => mean(mine.map((f: any) => Number(f.result.stats[side(f, c.code)[who]]?.[k]) || 0));
    const goals = (who: 0 | 1) => mean(mine.map((f: any) => f.result[side(f, c.code)[who]]));
    return { code: c.code, n: mine.length, gf: goals(0), ga: goals(1), sf: sum(0, 'shots'), sa: sum(1, 'shots'), xf: sum(0, 'xg'), xa: sum(1, 'xg'), ps: sum(0, 'possession') };
  }).filter((r: any) => r.n);
  const me = rows.find((r: any) => r.code === code);
  if (me) {
    const rank = (k: string, high: boolean) => rows.filter((r: any) => (high ? r[k] > me[k] : r[k] < me[k])).length + 1;
    const M: [string, string, boolean][] = [['goals scored', 'gf', true], ['goals conceded', 'ga', false], ['shots taken', 'sf', true], ['shots faced', 'sa', false], ['xG created', 'xf', true], ['xG allowed', 'xa', false]];
    const ranked = M.map(([label, k, high]) => ({ label, v: me[k], r: rank(k, high) }));
    const s = strengths(d), sq = s.findIndex(x => x.code === code) + 1, low = Math.max(...ranked.map(x => x.r)), high = Math.min(...ranked.map(x => x.r));
    const luck = (got: number, x: number, more: string, less: string) => (got - x > 0.3 ? more : got - x < -0.3 ? less : 'about what the chances deserved');
    out.push(`THEIR LEAGUE MATCHES COMPARED (average a match, rank of ${rows.length}, 1st is best): ${ranked.map(x => `${x.label} ${x.v.toFixed(1)} (${place(x.r)})`).join(', ')}, possession ${me.ps.toFixed(0)}%. Squad strength: ${place(sq)} of ${s.length}.`,
      `${low > rows.length / 2 ? 'Weakest area' : 'No real weak area; their lowest, still in the better half of the league, is'}: ${ranked.filter(x => x.r === low).map(x => `${x.label} (${place(x.r)} of ${rows.length})`).join(' and ')}. Best area: ${ranked.filter(x => x.r === high).map(x => x.label).join(' and ')}. Finishing: ${luck(me.gf, me.xf, 'scoring more than the chances were worth', 'scoring fewer than the chances were worth, so poor finishing or bad luck')}. Goals conceded: ${luck(me.ga, me.xa, 'more than the chances allowed were worth, so goalkeeping or bad luck', 'fewer than the chances allowed were worth, so good goalkeeping or good luck')}.`);
  }
  const sheets = new Map<number, any>((start.log || []).map((s: any) => [s.week, s])), last = seen(d, hidden).filter((f: any) => [f.home, f.away].includes(code)).slice(-8).reverse();
  if (last.length) out.push('THEIR LAST MATCHES, newest first, with the tactics they used (only they see this; a few matches never prove a setting works)', ...last.map((f: any) => {
    const [u, o] = side(f, code), s = sheets.get(f.week), a = f.result.stats?.[u], b = f.result.stats?.[o], gf = f.result[u], ga = f.result[o], item = Object.keys(s?.items || {})[0];
    return `- ${day(f)}${fr(f) ? ' friendly' : ''} ${gf > ga ? 'beat' : gf < ga ? 'lost to' : 'drew with'} ${f[o]} ${Math.max(gf, ga)}-${Math.min(gf, ga)}${a && b ? `; shots ${a.shots} for, ${b.shots} against; xG ${Number(a.xg).toFixed(1)} for, ${Number(b.xg).toFixed(1)} against; possession ${Math.round(a.possession)}%` : ''}${s ? `; ${s.random ? 'random XI (no sheet submitted)' : `${s.formation}: ${tacticWords(s.tactics)}`}${s.boost ? '; Boosted Captain' : ''}${ITEMS[item] ? `; ${ITEMS[item][0]}` : ''}` : ''}`;
  }));
  // The same matches sorted by setting, so a match is never quoted as proof of a setting it wasn't played with.
  const by = (k: string, label: string, lo: string, hi: string) => {
    const at = (ok: (v: number) => boolean) => last.filter((f: any) => { const s = sheets.get(f.week); return s && !s.random && typeof s.tactics?.[k] === 'number' && ok(s.tactics[k]); })
      .map((f: any) => { const [u, o] = side(f, code), gf = f.result[u], ga = f.result[o]; return `${day(f)} ${gf > ga ? 'beat' : gf < ga ? 'lost to' : 'drew with'} ${f[o]} ${Math.max(gf, ga)}-${Math.min(gf, ga)}`; }).join(', ') || 'none';
    return `- ${label} ${hi} or very ${hi}: ${at(v => v > 0.5)}. Balanced: ${at(v => v === 0.5)}. ${lo[0].toUpperCase()}${lo.slice(1)} or very ${lo}: ${at(v => v < 0.5)}.`;
  };
  if (last.some((f: any) => sheets.get(f.week))) out.push('THEIR MATCHES BY SETTING (the same matches)', ...DIALS.map(([k, label, lo, hi]) => by(k, label, lo, hi)));

  const B = bans(d), ahead = d.fixtures.filter((f: any) => new Date(f.at) > now && f.home && f.away && [f.home, f.away].includes(code)), real = ahead.filter((f: any) => !fr(f));
  const say = (f: any, club: string) => (B.get(f.id) || []).filter(b => d.players.find((p: any) => String(p.id) === b.id)?.club === club).map(b => `${b.name} (${b.why})`).join(', ') || 'nobody';
  if (real[0]) {
    const f = real[0], them = f.home === code ? f.away : f.home;
    out.push(`SUSPENDED for their next competitive match (${day(f)} ${f.home === code ? 'home to' : 'away at'} ${them}): theirs ${say(f, code)}; ${them}’s ${say(f, them)}.${ahead[0] !== f ? ' Their next match is a friendly, where nobody is suspended.' : ''}`);
  }
  const locks = ahead[0] && d.rounds.find((r: any) => r.week === ahead[0].week)?.locks;
  if (locks) out.push(`Team sheet for their next match locks ${day({ at: locks })}.`);

  const have = Object.entries<number>(start.items || {}).filter(([k, n]) => n > 0 && ITEMS[k]);
  out.push(`ITEMS THEY HAVE LEFT (only they see this): ${have.map(([k, n]) => `${ITEMS[k][0]} x${n} (${ITEMS[k][1]})`).join('; ') || 'none'}. Boosted Captains left: ${start.boosts ?? 0}.`);
  if (start.releases != null) out.push(`Free releases they have left this season: ${start.releases}.`);
  const power = strengths(d).map(s => s.code);
  if (real.length) out.push(`MATCHES WHERE AN ITEM CAN BE USED, next first (friendlies left out), with the opponent’s squad strength rank: ${real.slice(0, 8).map((f: any) => { const o = f.home === code ? f.away : f.home; return `${day(f)} ${f.home === code ? 'home to' : 'away at'} ${o} (${place(power.indexOf(o) + 1)} strongest)`; }).join('; ')}. Their own squad is ${place(power.indexOf(code) + 1)} strongest.`);
  return out.join('\n');
}

// Any player named in the question or the last few messages, side by side, so a comparison never rests on the AI reading the long list.
export function namedText(d: any, text: string, hidden: Set<string> = new Set()): string {
  const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^a-z\s]/g, ''), words = new Set(plain(text).split(/\s+/)), T = tally(seen(d, hidden));
  const last = (p: any) => plain(p.name).split(' ').at(-1)!, count = (w: string) => d.players.filter((p: any) => last(p) === w).length;
  const hit = d.players.filter((p: any) => { const n = plain(p.name).split(' '); return n.every(w => words.has(w)) || (words.has(last(p)) && last(p).length > 3 && count(last(p)) === 1); }).slice(0, 8);
  if (!hit.length) return '';
  return `PLAYERS NAMED IN THE CHAT\n${hit.map((p: any) => { const t = T[p.id]; return `- ${p.name}, ${p.pos}, ${p.club || 'free agent'}, offense ${p.off}, defense ${p.def}${p.pos === 'GK' ? ' (only defense matters for a keeper)' : ''}, wage ${cash(p.value)}${t ? `, ${t.apps} matches, average rating ${t.r.length ? form(t).toFixed(1) : '-'}, ${p.pos === 'GK' ? `${(t.sv / t.apps).toFixed(1)} saves a match` : `${t.g} goals, ${t.a} assists, ${t.tk} tackles, ${t.int} interceptions`}` : ', no matches recorded'}`; }).join('\n')}`;
}
