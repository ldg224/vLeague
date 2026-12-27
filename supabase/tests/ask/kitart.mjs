// The kit designer (S-64) in Node with a pretend Supabase, Gemini and Cloudflare; no picture is ever made.   node supabase/tests/ask/kitart.mjs <file saved by run.py --facts>
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const { facts, start } = JSON.parse(readFileSync(process.argv[2], 'utf8'));
let handler; const env = { SUPABASE_URL: 'http://db', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service', GEMINI_API_KEY: 'gkey' };
globalThis.Deno = { env: { get: k => env[k] }, serve: h => { handler = h; } };
const PNG = 'iVBORw0KGgo=', J = (x, status = 200) => new Response(JSON.stringify(x), { status });
const say = parts => J({ candidates: [{ content: { parts } }] }), json = x => say([{ text: JSON.stringify(x) }]);
const good = { chat: () => say([{ text: 'Oscar.' }]), write: () => json({ refuse: '', prompt: 'Premium sportswear textile print, gold bolts.' }), look: () => json({ garment: false, person: false, bad: false }), paint: () => J({ result: { image: PNG } }), start: () => J({ user: 'u1', club: 'TUR', use: 7, left: 14, team: { name: 'Turtles', colour: '#38bdf8', colour2: '#ffffff' }, kits: [{ slot: 'home', colours: ['#38bdf8'] }, { slot: 'away', colours: ['#11202a'] }] }) };
let on, seen;
const reset = (o = {}) => { on = { ...good, ...o }; seen = { log: [], undo: [], paint: [], write: [], look: [], chat: [], start: [] }; };
globalThis.fetch = async (url, o = {}) => {
  url = String(url);
  if (url.includes('kit_art_start')) { seen.start.push(o); return on.start(); }
  if (url.includes('kit_art_uses')) { seen.undo.push([o.method, url.split('?')[1]]); return new Response(null, { status: 204 }); }
  if (url.includes('ask_log')) { seen.log.push(JSON.parse(o.body)); return new Response(null, { status: 201 }); }
  if (url.includes('ask_start')) return J(start);
  if (url.includes('ask_facts')) return J(facts);
  if (url.includes('api.cloudflare.com')) { seen.paint.push({ url, ...Object.fromEntries(o.body), auth: o.headers.Authorization }); return on.paint(seen.paint.length); }
  const b = JSON.parse(o.body), s = b.system_instruction.parts[0].text, kind = s.startsWith('You write the prompt') ? 'write' : s.startsWith('This should be flat') ? 'look' : 'chat';
  seen[kind].push(b); return on[kind](seen[kind].length);
};
await import('../../functions/ask/index.ts');
const post = async b => { const r = await handler(new Request('http://x', { method: 'POST', body: JSON.stringify(b), headers: { Authorization: 'Bearer me' } })); return { status: r.status, ...(await r.json()) }; };
const call = args => () => say([{ functionCall: { name: 'design_kit', args } }]), plan = { slot: 'away', brief: 'Black with gold lightning', change: false };

// Not switched on (no Cloudflare key), or a page that doesn't ask for it: the chat is exactly as before.
reset({ chat: call(plan) }); let r = await post({ question: 'make me a kit', kits: true });
assert.ok(!r.kit && !seen.chat[0].tools && !/design_kit/.test(JSON.stringify(seen.chat[0])));
assert.equal((await post({ kit: plan })).status, 503); assert.equal(seen.start.length, 0, 'nothing counted');
env.CLOUDFLARE_AI_TOKEN = 'cfkey'; env.CLOUDFLARE_ACCOUNT_ID = 'acc';
reset(); r = await post({ question: 'who is best?' }); assert.equal(r.answer.replace(/ 🍆$/, ''), 'Oscar.'); assert.ok(!seen.chat[0].tools && !/design_kit/.test(JSON.stringify(seen.chat[0])));

// The plan: shown with its button, saved for the office, nothing painted.
reset({ chat: call(plan) }); r = await post({ question: 'make me an away kit, black with gold lightning', kits: true });
assert.deepEqual(r.kit, plan); assert.match(r.answer, /\*\*Away kit:\*\* Black with gold/); assert.equal(seen.chat[0].tools[0].functionDeclarations[0].name, 'design_kit'); assert.equal(seen.paint.length, 0); assert.equal(seen.log[0].answer, r.answer);
for (const bad of [{ slot: 'socks', brief: 'x' }, { slot: 'away', brief: ' ' }, {}]) { reset({ chat: call(bad) }); assert.ok(!(await post({ question: 'kit', kits: true })).kit); }
reset(); r = await post({ question: 'who is best?', kits: true }); assert.ok(r.answer.startsWith('Oscar.') && !r.kit);

// Make it.
reset(); r = await post({ kit: plan });
assert.equal(r.status, 200); assert.equal(r.image, `data:image/png;base64,${PNG}`); assert.equal(r.kitsLeft, 14); assert.ok(Number.isInteger(r.seed) && r.prompt); assert.equal(seen.undo.length, 0);
assert.match(seen.paint[0].url, /flux-2-klein-4b$/); assert.equal(seen.paint[0].width, '1024'); assert.equal(seen.paint[0].height, '688'); assert.equal(seen.paint[0].auth, 'Bearer cfkey'); assert.ok(!Object.keys(seen.paint[0]).some(k => k.startsWith('input_image')), 'no other kit is sent');
assert.equal(seen.start[0].headers.Authorization, 'Bearer me', 'counted as the caller'); assert.match(seen.write[0].contents[0].parts[0].text, /Turtles.*#38bdf8/s); assert.match(seen.write[0].contents[0].parts[0].text, /OTHER KITS: Home #38bdf8$/, 'not the kit being replaced');
assert.equal(seen.log[0].question, 'Kit design, Away: Black with gold lightning'); assert.equal(seen.log[0].user_id, 'u1'); assert.ok(!/cfkey|gkey|service/.test(JSON.stringify(r)));

// A change keeps the seed and hands over the earlier prompt.
reset(); r = await post({ kit: { ...plan, was: { prompt: 'old words', seed: 42 } } }); assert.equal(r.seed, 42); assert.equal(seen.paint[0].seed, '42'); assert.match(seen.write[0].contents[0].parts[0].text, /EARLIER PROMPT: old words/);

// It came out as a shirt: one more go with a new seed; twice and it isn't counted.
reset({ look: n => json({ garment: n === 1, person: false, bad: false }) }); r = await post({ kit: plan }); assert.equal(r.status, 200); assert.equal(seen.paint.length, 2); assert.notEqual(seen.paint[0].seed, seen.paint[1].seed); assert.equal(seen.undo.length, 0);
const failed = async (o, status, words, blocked = false, b = plan) => { reset(o); const x = await post({ kit: b }); assert.equal(x.status, status, JSON.stringify(x)); assert.match(x.error, words); assert.equal(x.kitsLeft, 15); assert.deepEqual(seen.undo, [['DELETE', 'id=eq.7']]); assert.equal(seen.log[0].blocked, blocked); assert.ok(!x.image); };
await failed({ look: () => json({ garment: true, person: false, bad: false }) }, 502, /whole shirt/); assert.equal(seen.paint.length, 2);
await failed({ look: () => json({ garment: false, person: false, bad: true }) }, 502, /different idea/);
await failed({ write: () => json({ refuse: 'I can’t draw real people. How about a lion?', prompt: '' }) }, 422, /real people/); assert.equal(seen.paint.length, 0);
await failed({ write: () => J({}, 500) }, 502, /didn’t come through/); assert.equal(seen.paint.length, 0);
await failed({ paint: () => J({ errors: [{ code: 3036 }] }, 429) }, 429, /all of today/);
await failed({ paint: () => J({}, 500) }, 502, /didn’t come through/);
await failed({}, 422, /can’t help/, true, { ...plan, brief: 'naked people' }); assert.equal(seen.write.length + seen.paint.length, 0, 'never sent on');
await failed({}, 422, /can’t help/, true, { ...plan, was: { prompt: 'nude', seed: 1 } });
reset({ look: () => J({}, 500) }); assert.equal((await post({ kit: plan })).status, 200, 'the check being down doesn’t lose the design');
reset({ start: () => J({ error: 'That is your 15 kit designs for today. Make more tomorrow.', left: 0 }) }); r = await post({ kit: plan }); assert.equal(r.status, 429); assert.equal(r.kitsLeft, 0); assert.equal(seen.write.length + seen.undo.length, 0);
reset(); assert.equal((await post({ kit: { slot: 'away' } })).status, 400); assert.equal(seen.start.length, 0);
console.log('kit designer: all checks passed');
