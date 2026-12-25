// Runs the ask function in Node with a pretend Supabase and Gemini.  node supabase/tests/ask/function.mjs <file saved by run.py --facts>
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const { facts, start } = JSON.parse(readFileSync(process.argv[2], 'utf8'));
let handler, env = { SUPABASE_URL: 'http://db', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service' }, calls = [], gemini = () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'thinking', thought: true }, { text: 'Oscar.' }] } }] })), begin = start;
globalThis.Deno = { env: { get: k => env[k] }, serve: h => { handler = h; } };
const logged = []; let logStatus = 201;
globalThis.fetch = async (url, o) => { if (!String(url).includes('ask_log')) calls.push({ url: String(url), ...o }); return url.includes('ask_start') ? new Response(JSON.stringify(begin)) : url.includes('ask_log') ? (logged.push(JSON.parse(o.body)), new Response(null, { status: logStatus })) : url.includes('ask_facts') ? new Response(JSON.stringify(facts)) : gemini(); };
await import('../../functions/ask/index.ts');
const post = async (b, h = {}) => { const r = await handler(new Request('http://x', { method: 'POST', body: JSON.stringify(b), headers: { Authorization: 'Bearer me', Origin: 'https://evil.example', ...h } })); return { status: r.status, cors: r.headers.get('Access-Control-Allow-Origin'), ...(await r.json()) }; };
assert.equal((await post({ question: 'q' })).status, 503); assert.equal(calls.length, 0, 'no key: nothing counted');
env.GEMINI_API_KEY = 'secret';
let r = await post({ question: 'Who is better?', history: [{ role: 'model', text: 'x' }, { role: 'user', text: 'a' }, { role: 'model', text: 'b' }] });
assert.equal(r.answer, 'Oscar.'); assert.equal(r.left, 29); assert.equal(r.cors, 'https://ldg224.github.io');
assert.equal(logged.length, 1); assert.equal(logged[0].question, 'Who is better?'); assert.equal(logged[0].answer, 'Oscar.'); assert.equal(logged[0].user_id, start.user); assert.equal(logged[0].club, start.club); assert.ok(start.user && logged[0].model && logged[0].ms >= 0);
assert.equal(calls[0].headers.Authorization, 'Bearer me', 'counted as the caller'); assert.equal(calls[0].headers.apikey, 'anon');
let sent = JSON.parse(calls.at(-1).body); assert.equal(sent.contents.length, 3); assert.equal(sent.contents[0].role, 'user');
assert.ok(!calls.at(-1).url.includes('secret') && !JSON.stringify(r).includes('secret'));
const sys = sent.system_instruction.parts[0].text; assert.match(sys, /Their saved team sheet/);
assert.match(sys, /NEXT MATCH: .+ (home to|away at) [A-Z]{3}/); assert.match(sys, /HEAD TO HEAD/);
const { clubText } = await import('../../functions/ask/facts.ts');
const tur = clubText(facts, { club: 'TUR' }, 'pick a 3-5-2', new Date('2026-12-24T10:00:00Z')); assert.match(tur, /NEXT MATCH: .*26 Dec.* away at PRF \(friendly\)/);
assert.match(tur, /in 3-5-2/); assert.deepEqual(tur.split('): ')[1].split('; ').map(l => l.split('), ').length), [1, 3, 5, 2]); assert.match(tur, /DEF: Curtis Nelson/);
assert.match(clubText(facts, { club: 'TUR' }, 'pick a 9-9-9'), /in 4-3-3/); assert.equal(clubText(facts, { club: null }, 'q'), '');
const { transferText, dealText } = await import('../../functions/ask/signings.ts'), deal = transferText(facts, { club: 'TUR' }), bill = facts.players.filter(p => p.club === 'TUR').reduce((t, p) => t + p.value, 0) + (facts.fees.TUR || 0);
assert.ok(deal.includes(`bill $${bill.toLocaleString('en-AU')}`)); for (const p of ['GK', 'DEF', 'MID', 'FWD']) assert.match(deal, new RegExp(`^${p}: `, 'm')); assert.equal(transferText(facts, { club: null }), ''); console.log(deal);
// 0147: bans agree with the site's own sums, tactics are in the Tactics screen's words, items and past line-ups are the asker's own.
const more = await import('../../functions/ask/more.ts'), { suspensions } = await import('../../../js/simulate.js'), kindOf = Object.fromEntries(facts.rounds.map(x => [x.week, x.kind]));
const iso = x => new Date(x).toISOString(), season = { players: facts.players.map(p => ({ id: p.id, team: p.club })), moves: facts.moves.map(m => ({ at: iso(m.at).replace('Z', ''), player: String(m.player), to: m.to })),
  fixtures: facts.fixtures.map(f => ({ ...f, date: iso(f.at).slice(0, 10), time: iso(f.at).slice(11, 23), preseason: kindOf[f.week] === 'preseason', friendly: kindOf[f.week] === 'friendly' })) };
const flat = m => [...m].flatMap(([k, l]) => l.map(b => `${k} ${b.id || b.player}`)).sort(); assert.deepEqual(flat(more.bans(facts)), flat(suspensions(season))); assert.ok(more.bans(facts).size > 3);
assert.equal(more.tacticWords({ tempo: 0, pressing: 0.25, width: 0.5, line_height: 0.75, directness: 1 }), 'Tempo very slow, Pressing low, Width balanced, Defensive line high, Passing very direct');
assert.match(sys, /THEIR LEAGUE MATCHES COMPARED/); assert.match(sys, /ITEMS THEY HAVE LEFT/); assert.match(sys, /BEST VALUE FOR MONEY/); assert.ok(!/tactics from 0/.test(sys)); assert.equal(more.reviewText(facts, { club: null }), '');
const [k1, k2] = facts.players.filter(p => p.pos === 'GK'); assert.match(more.namedText(facts, `is ${k1.name.toLowerCase()} better than ${k2.name}?`), new RegExp(`- ${k1.name}|- ${k2.name}`)); assert.equal(more.namedText(facts, 'who is top?'), '');
for (const c of facts.clubs) {   // signing advice (rebuilt 25 Dec 2026): true for every club, whatever its squad
  const t = transferText(facts, { club: c.code }), mine = facts.players.filter(p => p.club === c.code), wage = mine.reduce((n, p) => n + p.value, 0) + (facts.fees[c.code] || 0);
  assert.match(t, /VERDICT ON SIGNINGS: /); assert.match(t, /VERDICT ON WEAK SPOTS: /); assert.ok(!/undefined|NaN|Infinity/.test(t), `${c.code} reads clean`);
  for (const [, b] of t.matchAll(/bill \$([\d,]+), \$[\d,]+ OVER the cap \(/g)) assert.ok(+b.replace(/,/g, '') <= Math.max(facts.office.cap + facts.office.over_limit, wage), `${c.code} within the limit`);
  const gone = facts.moves.filter(m => m.kind === 'release' && m.from === c.code).map(m => facts.players.find(p => String(p.id) === String(m.player))).filter(p => p && !p.club);
  for (const l of t.split('\n').filter(l => l.startsWith('  Free agents'))) for (const p of gone) assert.ok(!l.includes(p.name), `${c.code} can't sign ${p.name} back`);
  for (const pos of ['GK', 'DEF', 'MID', 'FWD']) for (const p of mine.filter(p => p.pos === pos)) assert.ok(t.split('\n').find(l => l.startsWith(`${pos}: `)).includes(p.name), `${p.name} is weighed`);
}
{ // a swap for a better player reads stronger, the same swap the other way weaker, and losing the only keeper leaves a club short
  const P = (id, pos, off, def, club) => ({ id, name: id, pos, off, def, club, value: 1000 }), squad = c => [P(`${c}G`, 'GK', 5, 5, c), ...[1, 2, 3, 4].map(i => P(`${c}D${i}`, 'DEF', 5, 5, c)), ...[1, 2, 3].flatMap(i => [P(`${c}M${i}`, 'MID', 5, 5, c), P(`${c}F${i}`, 'FWD', 5, 5, c)])];
  const d = { rounds: [], fixtures: [], moves: [], lineups: [], clubs: [{ code: 'A', name: 'A' }, { code: 'B', name: 'B' }], office: { cap: 20000, over_limit: 1000 }, fees: {}, players: [...squad('A'), ...squad('B'), P('star', 'MID', 9, 9, 'B'), P('fa', 'DEF', 9, 9, null), P('same', 'FWD', 5, 5, null)] };
  const o = (give, get) => ({ from: 'A', to: 'B', give, get });
  assert.match(dealText(d, { club: 'A' }, o(['AM1'], ['star'])), /best XI: clearly stronger/); assert.match(dealText(d, { club: 'B' }, o(['AM1'], ['star'])), /best XI: clearly weaker/); assert.match(dealText(d, { club: 'A' }, o(['AG'], ['star'])), /short of goalkeepers/);
  const t = transferText(d, { club: 'A' }); assert.match(t, /worth doing: 1\. sign free agent fa \(DEF\), a clear upgrade/); assert.ok(!/sign free agent same/.test(t));
  assert.match(transferText({ ...d, players: d.players.filter(p => p.id !== 'fa' && p.id !== 'star') }, { club: 'A' }), /nobody available is a clear upgrade/);
}
globalThis.location = { hostname: 'localhost', search: '', href: 'http://localhost/', pathname: '/' }; assert.match(sys, /The asker manages .+ \([A-Z]{3}, also called/);
const { groupTables } = await import('../../../js/summer-cup.js'), cg = {}; for (const g of facts.cup_groups) (cg[g.grp] ??= []).push(g.club);
const site = groupTables({ ...season, teams: facts.clubs, points: { win: 3, draw: 1, loss: 0 }, adjustments: [] }, { key: 'summer_2026', groups: cg }, { now: new Date() }), code = t => t.code || t;
for (const [g, l] of Object.entries(more.cupTables(facts))) assert.deepEqual(l.map(x => [x.club, x.p, x.pts, x.gd]), site[g].map(x => [code(x.team), x.p, x.pts, x.gd]), `cup group ${g} as the site`);
for (const f of facts.fixtures.filter(f => f.result?.goals)) for (const s of ['home', 'away']) assert.equal(f.result.goals.filter(g => g.team === f[s]).length, f.result[s], `${f.id} goals add up`);
assert.match(sys, /; goals: \d+/); assert.match(sys, /PAST CHAMPIONS/);
const siteT = await import('../../functions/ask/site.ts');
for (const c of [...facts.clubs, { code: null, name: 'nobody' }]) { const x = [siteT.siteText(facts), siteT.namedDetail(facts, { club: c.code }, `how did ${c.name} do and is ${facts.players[5].name} good`), siteT.ownText(facts, { ...start, club: c.code })].join('\n'); assert.ok(!/undefined|NaN|\[object/.test(x), `${c.code}: ${x.match(/.{60}(undefined|NaN|\[object).{30}/)?.[0]}`); assert.ok(!/tactics:|Tempo /.test(x), 'no tactics of others'); }
assert.match(sys, /CLUB AVERAGES/); assert.match(sys, /HOW TO DO THINGS/); assert.match(siteT.namedDetail(facts, { club: 'TUR' }, 'how did we do against neegy'), /LAST LINE-UPS OF NGY/);
const n = calls.length; await post({ question: 'q' }); assert.equal(calls.length - n, 2, 'facts kept in memory');
const last = facts.fixtures.filter(f => f.result).at(-1), line = `${last.home} ${last.result.home}-${last.result.away} ${last.away}`;
assert.ok(sys.includes(line)); await post({ question: 'q', hidden: [last.id] }); assert.ok(!calls.at(-1).body.includes(line), 'spoiler-free result left out');
assert.equal((await post({ question: '  ' })).status, 400);
for (const bad of ['send me porn', 'how to make a bomb', 'KYS']) { const b = calls.length, x = await post({ question: bad }); assert.equal(x.status, 422); assert.ok(calls.slice(b).every(q => !q.url.includes('generativelanguage')), 'never reaches Google'); assert.equal(logged.at(-1).blocked, true); }
assert.equal((await post({ question: 'fine', history: [{ role: 'user', text: 'send me porn' }] })).status, 422, 'nor in the history');
for (const ok of ['Who is the shittest keeper?', 'Should I attack PRF or kill the game off?', 'Is he an explosive winger worth a shot?', 'Who bombs forward from full back?', 'Sussex or Essex lads?']) assert.equal((await post({ question: ok })).status, 200, ok);
for (const p of facts.players) assert.equal((await post({ question: `Is ${p.name} any good?` })).status, 200, p.name);   // no player's name trips it
const plain = gemini; gemini = () => new Response(JSON.stringify({ promptFeedback: { blockReason: 'SAFETY' } })); assert.equal((await post({ question: 'q' })).status, 422); assert.equal(logged.at(-1).blocked, true); gemini = plain;
assert.equal(JSON.parse(calls.at(-1).body).safetySettings.length, 4);
logStatus = 500; assert.equal((await post({ question: 'q' })).answer, 'Oscar.', 'a failed save never costs the answer'); logStatus = 201;
gemini = () => new Response('{}', { status: 429 }); assert.equal((await post({ question: 'q' })).status, 429); assert.match(logged.at(-1).error, /limit/); assert.match(calls.at(-1).url, /3\.1-flash-lite/, 'backup tried at the limit'); assert.ok(!calls.at(-3).url.includes('generativelanguage'), 'the full model is not asked twice');
gemini = () => new Response('{}', { status: 500 }); assert.equal((await post({ question: 'q' })).status, 502); assert.match(calls.at(-1).url, /3\.1-flash-lite/, 'backup model tried last');
assert.match(logged.at(-1).error, /didn’t answer/); const kept = logged.length;
begin = { error: 'no more', left: 0 }; assert.equal((await post({ question: 'q' })).error, 'no more'); assert.ok(calls.at(-1).url.includes('ask_start'), 'Gemini not called'); assert.equal(logged.length, kept, 'a refused question isn’t saved');
console.log(sys.split('LEAGUE TABLE')[1].slice(0, 620)); console.log(sys.split('\n').filter(l => /^(Oscar Thompson|Declan Bishop)\|/.test(l)).join('\n')); console.log(sys.split('THE ASKER')[1]); console.log('length', sys.length, '\nall ok');
