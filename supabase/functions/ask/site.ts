// Everything else a manager can look up on the site (25 Dec 2026, 0149): how to do things, records, moves, wage bills, line-ups, news, Goal of the Week and Stakes,
// plus full match-by-match detail for any club or player named in the chat. Other clubs' tactics, items, offers and picks are never here.
// deno-lint-ignore-file no-explicit-any
import { best, cash, day, goals, mean, ORDER, tally } from './facts.ts';
import { bans } from './more.ts';

// Checked against the pages themselves (js/frame.js TABS, js/settings.js, js/office.js, js/club.js, js/kits.js, js/stakes.js). Change it when they change.
export const GUIDE = `HOW TO DO THINGS ON THE SITE
- League page tabs: Overview, Table, Fixtures, Stats, Seasons (past champions), News. Advent shows until 25 December, Stakes while it is on, Vote while Goal of the Week voting is open, Draft while a draft is on. The buttons at the top right open Club, Office and Settings.
- Pick a team: Club page. Set the starting XI, captain, penalty, free-kick and corner takers, tactics, kit and an item, then submit it for the round. It saves as you go, but a saved sheet that isn't submitted doesn't count: a random XI plays. You can submit again until the lock. Other managers can see a submitted XI and formation on the match page, but not its tactics.
- Move a player on the pitch: open Starting XI on the Club page and drag him. Any formation of ten outfield players works.
- Sign: Office, Market tab. Release: Office, Squad tab. Trade: Office, Trade tab: pick a club, choose players both ways, send the offer; offers to you are there to accept, reject or counter. Clubs shows any club's squad and wage bill; History shows every move.
- Kits: Club page, Kit, then Design kits. Home, away, goalkeeper and special kits. Leave the kit on Automatic to wear the away kit when colours clash.
- Watch a match: open it from Fixtures. It plays live from kick-off; the full match and highlights are there afterwards, with Facts, Lineup, Stats and Head-to-Head tabs.
- Hide results until you've watched: Settings, Display, Hide results.
- Site slow or stuttering: Settings, Display, Lite mode. Theme, text size and 12 or 24-hour clock are there too.
- Emails (line-up reminders, line-ups out, weekly round-up, news): Settings, Emails. Name, email address, password and signing out: Settings, Account.
- Report a bug or suggest something: "Suggest changes" at the bottom of any page.
- Player and club details: tap a player's name anywhere, or a club's crest for its page with squad, fixtures and honours.
- This chat: 30 questions a day each; New chat clears it.
STAKES: a game with pretend Coins, worth nothing outside the league. Over or under on a player's number in a match, or who wins. Picks can be taken back until the round's first game starts. If a player doesn't play, the Coins come back.
MATCH RATINGS run from 1 to 10 for how a player did in that match; offense and defense are his fixed ability.`;

const STAT: Record<string, string> = { sv: 'saves', pas: 'passes', sot: 'shots on target', tk: 'tackles', g: 'goals', sh: 'shots' };
const pick = (d: any, id: any) => d.players.find((p: any) => String(p.id) === String(id));
const nm = (d: any, id: any) => pick(d, id)?.name || 'a player';
const club = (d: any, code: any) => d.clubs.find((c: any) => c.code === code)?.name || code || '';
const weeks = (d: any, k: string) => new Set(d.rounds.filter((r: any) => r.kind === k).map((r: any) => r.week));
const line = (d: any, l: any) => { const xi = Object.entries(l.lineup || {}).map(([slot, id]) => [slot, pick(d, id)]).filter(([, p]) => p) as [string, any][]; return `${l.formation}${l.random ? ' (random XI, none submitted)' : ''}: ${xi.map(([slot, p]) => `${slot} ${p.name}`).join(', ')}${l.captain && pick(d, l.captain) ? `; captain ${nm(d, l.captain)}` : ''}`; };
const score = (f: any) => `${f.home} ${f.result.home}-${f.result.away} ${f.away}`;

// League-wide: records, every club's averages, bans, moves, wage bills, news, votes and open Stakes.
export function siteText(d: any, hidden: Set<string> = new Set(), now = new Date()): string {
  const pre = weeks(d, 'preseason'), lg = new Set(d.rounds.filter((r: any) => r.table).map((r: any) => r.week)), out: string[] = [];
  const done = d.fixtures.filter((f: any) => f.result && !hidden.has(f.id) && !pre.has(f.week)), games = done.filter((f: any) => lg.has(f.week) && !f.stage);
  if (games.length) {
    const avg = (c: string, k: string, other = false) => mean(games.filter((f: any) => [f.home, f.away].includes(c) && f.result.stats?.home).map((f: any) => Number(f.result.stats[(f.home === c) !== other ? 'home' : 'away']?.[k]) || 0));
    out.push('CLUB AVERAGES A LEAGUE MATCH (shots, on target, xG, xG allowed, possession %, pass accuracy %, corners, fouls, offsides) then home W-D-L, away W-D-L, clean sheets, matches without scoring, current run',
      ...d.clubs.filter((c: any) => games.some((f: any) => [f.home, f.away].includes(c.code))).map((c: any) => {
        const mine = games.filter((f: any) => [f.home, f.away].includes(c.code)).map((f: any) => ({ h: f.home === c.code, a: f.home === c.code ? f.result.home : f.result.away, b: f.home === c.code ? f.result.away : f.result.home }));
        const rec = (l: any[]) => `${l.filter(x => x.a > x.b).length}-${l.filter(x => x.a === x.b).length}-${l.filter(x => x.a < x.b).length}`, r = (x: any) => (x.a > x.b ? 'won' : x.a < x.b ? 'lost' : 'drew');
        let run = 0; while (run < mine.length && r(mine.at(-1 - run)) === r(mine.at(-1))) run++;
        let unbeaten = 0; while (unbeaten < mine.length && r(mine.at(-1 - unbeaten)) !== 'lost') unbeaten++;
        return `${c.code} ${['shots', 'shots_on_target'].map(k => avg(c.code, k).toFixed(1)).join(', ')}, ${avg(c.code, 'xg').toFixed(1)}, ${avg(c.code, 'xg', true).toFixed(1)}, ${avg(c.code, 'possession').toFixed(0)}, ${avg(c.code, 'pass_accuracy').toFixed(0)}, ${['corners', 'fouls', 'offsides'].map(k => avg(c.code, k).toFixed(1)).join(', ')}; home ${rec(mine.filter((x: any) => x.h))}, away ${rec(mine.filter((x: any) => !x.h))}; ${mine.filter((x: any) => !x.b).length} clean sheets; ${mine.filter((x: any) => !x.a).length} without scoring; ${r(mine.at(-1))} last ${run}${unbeaten > run ? `, unbeaten in ${unbeaten}` : ''}`;
      }));
    const gap = (f: any) => Math.abs(f.result.home - f.result.away), sum = (f: any) => f.result.home + f.result.away, topOf = (k: (f: any) => number) => { const m = Math.max(...games.map(k)); return games.filter((f: any) => k(f) === m).slice(0, 4).map((f: any) => `${score(f)} (${day(f)})`).join(', '); };
    const hats = done.flatMap((f: any) => Object.entries<any>(f.result.players || {}).filter(([, s]) => s.g >= 3).map(([id, s]) => `${nm(d, id)} ${s.g} in ${score(f)}`));
    const marks = done.flatMap((f: any) => Object.entries<any>(f.result.players || {}).filter(([, s]) => s.r).map(([id, s]) => ({ id, r: s.r, f }))).sort((a: any, b: any) => b.r - a.r).slice(0, 5);
    out.push('', 'RECORDS THIS SEASON', `Biggest league wins: ${topOf(gap)}`, `Most goals in a league match: ${topOf(sum)}`, `Hat-tricks or more: ${hats.join('; ') || 'none'}`, `Best match ratings: ${marks.map((m: any) => `${nm(d, m.id)} ${m.r} in ${score(m.f)}`).join('; ')}`);
  }
  const shapes: Record<string, string[]> = {};   // each club's newest line-up that isn't random
  for (const c of d.clubs) { const l = (d.lineups || []).filter((x: any) => x.club === c.code && !x.random).map((x: any) => ({ x, f: d.fixtures.find((f: any) => f.week === x.week && [f.home, f.away].includes(c.code)) })).filter((x: any) => x.f && !hidden.has(x.f.id)).sort((a: any, b: any) => +new Date(b.f.at) - +new Date(a.f.at))[0]; if (l) (shapes[l.x.formation] ||= []).push(c.code); }
  out.push('', `FORMATIONS IN EACH CLUB'S LAST LINE-UP: ${Object.entries(shapes).sort((a, b) => b[1].length - a[1].length).map(([k, l]) => `${k} ${l.length} (${l.join(', ')})`).join('; ')}`);
  const ban = bans(d), coming = [...ban].flatMap(([id, l]) => { const f = d.fixtures.find((x: any) => x.id === id); return f && new Date(f.at) > now ? l.map(b => `${b.name} (${pick(d, b.id)?.club || 'free agent'}), misses ${f.home} v ${f.away} ${day(f)}: ${b.why}`) : []; });
  out.push('', `EVERYONE SUSPENDED NOW: ${coming.join('; ') || 'nobody'}`);
  const later = d.rounds.filter((r: any) => r.locks && new Date(r.locks) > now && (r.name || r.byes?.length)).map((r: any) => `${r.name || 'round'} locks ${day({ at: r.locks })}${r.byes?.length ? `, bye: ${r.byes.join(', ')}` : ''}`);
  if (later.length) out.push(`NAMED ROUNDS AND BYES TO COME: ${later.join('; ')}`);
  if (d.postponed?.length) out.push(`POSTPONED: ${d.postponed.map((f: any) => `${f.home} v ${f.away}`).join(', ')}`);
  const cap = d.office?.cap || 0, bill = (c: string) => d.players.filter((p: any) => p.club === c).reduce((n: number, p: any) => n + p.value, 0) + (d.fees?.[c] || 0);
  out.push('', `WAGE BILLS AND SQUAD SIZE (cap ${cash(cap)}; the average that costs points counts league matches from 1 January)`, d.clubs.map((c: any) => { const b = bill(c.code), x = (d.caps || []).find((k: any) => k.club === c.code); return `${c.code} ${cash(b)} (${b > cap ? `${cash(b - cap)} over` : `${cash(cap - b)} under`}), ${d.players.filter((p: any) => p.club === c.code).length} players${x?.played ? `, average ${cash(Math.abs(x.avg_over))} ${x.avg_over > 0 ? 'over' : 'under'}, penalty so far ${x.points}` : ''}`; }).join('; '));
  out.push('', 'LATEST MOVES, newest first', ...(d.moves || []).slice(-30).reverse().map((m: any) => `- ${day({ at: m.at })}: ${nm(d, m.player)} ${m.kind === 'release' ? `released by ${m.from}` : m.kind === 'trade' ? `traded from ${m.from} to ${m.to}` : `signed by ${m.to}`}`));
  out.push('', 'GROUNDS AND MOTTOS', d.clubs.map((c: any) => `${c.code}: ${c.stadium || 'no ground set'}${c.motto ? `, "${c.motto.replace(/^"|"$/g, '')}"` : ''}`).join('; '));
  out.push('', 'LEAGUE NEWS, newest first (written by the office)', ...(d.news || []).map((n: any) => `- ${day({ at: n.at })}: ${n.title}. ${String(n.body || '').replace(/\s+/g, ' ')}`));
  out.push('', `GOAL OF THE WEEK: ${(d.gotw || []).map((g: any) => `${d.rounds.find((r: any) => r.week === g.week)?.name || `week ${g.week}`} (${g.status}): ${(g.finalists || []).map((x: any) => `${x.who} ${x.team} ${x.minute}' in ${x.home} v ${x.away}${x.votes != null ? `, ${x.votes} votes` : ''}`).join('; ')}`).join(' | ') || 'no round has been put to a vote yet this season'}`);
  const s = d.stakes;
  if (s) out.push('', `STAKES ${s.on ? 'open' : 'closed'}: ${s.start} Coins to start, ${s.daily} more a day, a right over or under pays ${Number(s.pays)} times the stake, smallest stake ${s.min}; lines appear ${s.days} days before a round.`,
    s.lines?.length ? `Open lines: ${s.lines.map((l: any) => { const f = d.fixtures.find((x: any) => x.id === l.fixture); return l.kind === 'result' ? `${f?.home} v ${f?.away}: home ${Math.round(l.ph * 100)}% pays ${Number(l.mh)}, draw ${Math.round(l.pd * 100)}% pays ${Number(l.md)}, away ${Math.round(l.pa * 100)}% pays ${Number(l.ma)}` : `${nm(d, l.player)} ${STAT[l.stat] || l.stat} over or under ${Number(l.line)} in ${f?.home} v ${f?.away}`; }).join('; ')}` : 'No lines are open right now.');
  return out.join('\n');
}

// A waiting offer in full: every player each way with ratings, form and wage, and the bill after it.
function deal(d: any, code: string, x: any, hidden: Set<string>): string {
  const T = tally(d.fixtures.filter((f: any) => f.result && !hidden.has(f.id) && !weeks(d, 'preseason').has(f.week))), mine = x.from === code;
  const list = (l: any[]) => (l || []).map(id => pick(d, id)).filter(Boolean) as any[], out = list(mine ? x.give : x.get), into = list(mine ? x.get : x.give);
  const say = (l: any[]) => l.map(p => { const r = T[p.id]?.r || []; return `${p.name} (${p.pos}, ${p.off} offense, ${p.def} defense, wage ${cash(p.value)}, average rating ${r.length ? mean(r).toFixed(1) : 'none yet'})`; }).join(' and ') || 'nobody';
  const sum = (l: any[]) => l.reduce((n, p) => n + p.value, 0), bill = sum(d.players.filter((p: any) => p.club === code)) + (d.fees?.[code] || 0), after = bill - sum(out) + sum(into), cap = d.office?.cap;
  return `going out, ${out.length}: ${say(out)}; coming in, ${into.length}: ${say(into)}; your wage bill goes from ${cash(bill)} to ${cash(after)}${cap ? `, ${after > cap ? `${cash(after - cap)} over` : `${cash(cap - after)} under`} the cap` : ''}`;
}

// The asker's own Stakes, offers, waiting moves and private posts. Only ever their own (ask_start).
export function ownText(d: any, start: any, hidden: Set<string> = new Set()): string {
  const o = start?.own; if (!o) return '';
  const names = (l: any[]) => (l || []).map(id => nm(d, id)).join(', ') || 'nobody', out: string[] = [];
  out.push(`THEIR STAKES: ${o.coins ?? d.stakes?.start ?? 0} Coins. Latest picks: ${(o.picks || []).map((p: any) => `${p.player && p.stat ? `${nm(d, p.player)} ${p.side} ${Number(p.line)} ${STAT[p.stat] || p.stat}` : `${p.side === 'home' ? p.home : p.side === 'away' ? p.away : p.side} in ${p.home} v ${p.away}`}, stake ${p.stake}, ${p.status}${p.status === 'won' ? ` (paid ${p.payout})` : ''}`).join('; ') || 'none'}.`);
  if (o.board?.length) out.push(`STAKES LEADERBOARD: ${o.board.map((b: any) => `${b.rank} ${b.name} ${b.coins} (${b.won} of ${b.settled} right)`).join('; ')}`);
  if (start.club) out.push(`THEIR TRADE OFFERS (private to the two clubs): ${(o.offers || []).map((x: any) => `${day({ at: x.at })} ${x.from === start.club ? `to ${club(d, x.to)}: you give ${names(x.give)}, you get ${names(x.get)}` : `from ${club(d, x.from)}: you get ${names(x.give)}, you give ${names(x.get)}`}, ${x.status}${x.status === 'pending' ? ` (${deal(d, start.club, x, hidden)})` : ''}`).join('; ') || 'none'}.`,
    `THEIR MOVES WAITING: ${(o.queue || []).map((q: any) => `${q.kind}${q.player ? ` ${nm(d, q.player)}` : ''}`).join('; ') || 'none'}.`);
  if (o.posts?.length) out.push(`POSTS SENT ONLY TO THEIR CLUB (you can't see what they say; they read them in News): ${o.posts.map((p: any) => `${p.title}, ${day({ at: p.at })}`).join('; ')}`);
  return out.join('\n');
}

// Match-by-match detail for the clubs and players named in the chat (their own club and next opponent's line-ups always).
export function namedDetail(d: any, start: any, text: string, hidden: Set<string> = new Set(), now = new Date()): string {
  const plain = (s: string) => ` ${String(s || '').toLowerCase().normalize('NFD').replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ')} `, t = plain(text), out: string[] = [];
  const GENERIC = new Set(['fc', 'club', 'united', 'athletic', 'the', 'society', 'come', 'lucky', 'lads']);
  const named = d.clubs.filter((c: any) => [c.code, c.name, c.short, c.manager, ...plain(`${c.name} ${c.short}`).trim().split(' ').filter(w => w.length > 3 && !GENERIC.has(w))].some(w => w && t.includes(plain(w)) || (w && w.length > 4 && t.includes(plain(w).trimEnd() + 's ')))).map((c: any) => c.code);
  const pre = weeks(d, 'preseason'), fr = weeks(d, 'friendly'), done = d.fixtures.filter((f: any) => f.result && !hidden.has(f.id));
  const next = d.fixtures.find((f: any) => new Date(f.at) > now && f.home && f.away && [f.home, f.away].includes(start?.club)), foe = next && (next.home === start.club ? next.away : next.home);
  const sent = (d.submitted || []).filter((l: any) => next && l.week === next.week && [start.club, foe].includes(l.club));
  if (next) out.push(`LINE-UPS SUBMITTED FOR THEIR NEXT MATCH (${next.home} v ${next.away}; anyone can see these on the match page): ${[start.club, foe].map(c => { const l = sent.find((x: any) => x.club === c); return `${c} ${l ? line(d, l) : 'not submitted yet'}`; }).join(' | ')}`);
  for (const c of [...new Set([foe, ...named].filter(Boolean))].slice(0, 4)) {
    const ls = (d.lineups || []).filter((l: any) => l.club === c && !d.fixtures.some((f: any) => f.week === l.week && hidden.has(f.id) && [f.home, f.away].includes(c)));
    out.push(`LAST LINE-UPS OF ${c}: ${ls.map((l: any) => { const f = d.fixtures.find((x: any) => x.week === l.week && [x.home, x.away].includes(c)); return `${f ? `${day(f)} v ${f.home === c ? f.away : f.home}, ` : ''}${line(d, l)}`; }).join(' | ') || 'none'}`);
  }
  const S = (s: any) => `shots ${s.shots} (${s.shots_on_target} on target), xG ${Number(s.xg).toFixed(1)}, possession ${Math.round(s.possession)}%, passes ${s.passes} at ${Math.round(s.pass_accuracy)}%, corners ${s.corners}, fouls ${s.fouls}, saves ${s.saves}`;
  const pair = new Set([...named, ...(start?.club ? [start.club] : [])]);
  const both = named.length ? done.filter((f: any) => pair.has(f.home) && pair.has(f.away)) : [], recent = [...new Set([...both.slice(-4), ...[...named, start?.club].filter(Boolean).slice(0, 3).flatMap((c: string) => done.filter((f: any) => [f.home, f.away].includes(c)).slice(-2))])] as any[];
  if (recent.length) out.push('MATCHES IN DETAIL', ...recent.sort((a, b) => +new Date(a.at) - +new Date(b.at)).map(f => {
    const cards = (f.result.cards || []).map((c: any) => `${c.name} ${c.card.replace('_', ' ')} ${c.minute || ''}'`).join(', ');
    return `- ${day(f)}${pre.has(f.week) ? ' preseason' : fr.has(f.week) ? ' friendly' : ''} ${score(f)}${goals(f)}${f.result.stats?.home ? `; ${f.home}: ${S(f.result.stats.home)}; ${f.away}: ${S(f.result.stats.away)}` : ''}${cards ? `; cards ${cards}` : ''}`;
  }));
  // Players: every match for up to three of them.
  const words = new Set(t.trim().split(' ')), last = (p: any) => plain(p.name).trim().split(' ').at(-1)!, same = (w: string) => d.players.filter((p: any) => last(p) === w).length;
  const who = d.players.filter((p: any) => plain(p.name).trim().split(' ').every(w => words.has(w)) || (last(p).length > 3 && words.has(last(p)) && same(last(p)) === 1)).slice(0, 3), T = tally(done.filter((f: any) => !pre.has(f.week)));
  for (const p of who) {
    const log = done.filter((f: any) => f.result.players?.[p.id]?.min).slice(-14).map((f: any) => { const s = f.result.players[p.id]; return `${day(f).split(',').slice(0, 2).join(',')} ${score(f)}: rated ${s.r ?? '-'}, ${s.min} min${['g', 'a', 'sh', 'sot', 'kp', 'pas', 'dr', 'tk', 'int', 'clr', 'blk', 'sv', 'yc', 'rc'].filter(k => s[k]).map(k => `, ${s[k]} ${({ g: 'goals', a: 'assists', sh: 'shots', sot: 'on target', kp: 'key passes', pas: 'passes', dr: 'dribbles', tk: 'tackles', int: 'interceptions', clr: 'clearances', blk: 'blocks', sv: 'saves', yc: 'yellow', rc: 'red' } as any)[k]}`).join('')}`; });
    const moved = (d.moves || []).filter((m: any) => String(m.player) === String(p.id)).map((m: any) => `${day({ at: m.at })} ${m.kind === 'release' ? `released by ${m.from}` : m.kind === 'trade' ? `traded from ${m.from} to ${m.to}` : `signed by ${m.to}`}`);
    const mates = d.players.filter((x: any) => x.pos === p.pos).sort(best), rank = mates.findIndex((x: any) => x.id === p.id) + 1;
    out.push(`MATCH BY MATCH, ${p.name}: ${log.join(' | ') || 'no matches'}. Ability rank ${rank} of ${mates.length} ${ORDER.includes(p.pos) ? p.pos : 'players'}${T[p.id] ? '' : ', no matches outside preseason'}.${moved.length ? ` Moves: ${moved.join('; ')}.` : ''}`);
  }
  return out.join('\n');
}
