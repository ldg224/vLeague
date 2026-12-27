// The kit designer (S-64) in Node with a pretend Supabase, Gemini and Cloudflare; no picture is ever made.   node supabase/tests/ask/kitart.mjs <file saved by run.py --facts>
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const { facts, start } = JSON.parse(readFileSync(process.argv[2], 'utf8'));
let handler; const env = { SUPABASE_URL: 'http://db', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service', GEMINI_API_KEY: 'gkey' };
globalThis.Deno = { env: { get: k => env[k] }, serve: h => { handler = h; } };
const PNG = 'iVBORw0KGgo=', J = (x, status = 200) => new Response(JSON.stringify(x), { status });
const say = parts => J({ candidates: [{ content: { parts } }] }), json = x => say([{ text: JSON.stringify(x) }]);
const good = { chat: () => say([{ text: 'Oscar.' }]), write: () => json({ refuse: '', prompt: 'Premium sportswear textile print, gold bolts.' }), look: () => json({ garment: false, person: false, bad: false }), paint: () => J({ result: { image: PNG } }), start: () => J({ user: 'u1', club: 'TUR', use: 7, left: 14, team: { name: 'Turtles', colour: '#38bdf8', colour2: '#ffffff' }, kits: [{ slot: 'home', colours: ['#38bdf8'] }, { slot: 'away', colours: ['#11202a'] }] }) };
const TURTLES = () => ({ code: 'TUR', name: 'Turtles', colour: '#13f6d0', colour2: '#ffffff', kits: [{ slot: 'home', name: 'Primary', pattern: 'custom', colours: ['#38bdf8'], art: 'tur/home-1.jpg', look: 'Blue water with faint sea turtles.' }, { slot: 'gk', name: '', pattern: 'hoops', colours: ['#facc15', '#0a0a0a', '#0a0a0a'], art: null, look: null }] });
let on, seen, clubs = [TURTLES()];
const reset = (o = {}) => { on = { ...good, ...o }; seen = { log: [], undo: [], paint: [], write: [], look: [], chat: [], start: [], learn: [], kept: [], pics: [] }; };
globalThis.fetch = async (url, o = {}) => {
  url = String(url);
  if (url.includes('kit_art_start')) { seen.start.push(o); return on.start(); }
  if (url.includes('kit_art_uses')) { seen.undo.push([o.method, url.split('?')[1]]); return new Response(null, { status: 204 }); }
  if (url.includes('ask_log')) { seen.log.push(JSON.parse(o.body)); return new Response(null, { status: 201 }); }
  if (url.includes('ask_start')) return J(start);
  if (url.includes('ask_facts')) return J(facts);
  if (url.includes('kit_facts')) return on.kits ? on.kits() : J([...clubs, { ...TURTLES(), code: start.club }]);
  if (url.includes('kit_looks')) { seen.kept.push(...JSON.parse(o.body)); return new Response(null, { status: 201 }); }
  if (url.includes('/storage/')) { seen.pics.push(url); return new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/jpeg' } }); }
  if (url.includes('api.cloudflare.com')) { seen.paint.push({ url, ...Object.fromEntries(o.body), auth: o.headers.Authorization }); return on.paint(seen.paint.length); }
  const b = JSON.parse(o.body), s = b.system_instruction.parts[0].text, kind = s.startsWith('You write the prompt') ? 'write' : s.startsWith('This should be flat') ? 'look' : s.startsWith('These pictures') ? 'learn' : 'chat';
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
assert.equal(seen.start[0].headers.Authorization, 'Bearer me', 'counted as the caller'); assert.match(seen.write[0].contents[0].parts[0].text, /CLUB: Turtles\n/); assert.match(seen.write[0].contents[0].parts[0].text, /Signature colours: blue, turquoise, white\.[^]*- Home \("Primary"\): Blue water with faint sea turtles\.[^]*- Goalkeeper: hoops in yellow, black$/, 'told what the club looks like');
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

// The club's own look (0153): the chat knows it, a new kit picture is described once and kept, and a photo is left out.
const { colourName, lookText } = await import('../../functions/ask/kitart.ts');
for (const [hex, name] of [['#ffa200', 'orange'], ['#fff705', 'bright yellow'], ['#011e44', 'navy'], ['#821518', 'dark red'], ['#13f6d0', 'turquoise'], ['#e5e7eb', 'light grey'], ['#0a0a0a', 'black'], ['nope', '']]) assert.equal(colourName(hex), name, hex);
assert.equal(lookText(null), ''); assert.match(lookText({ colour: '#ffa200', colour2: '#fff705', kits: [{ slot: 'home', art: 'a', look: '' }] }), /Signature colours: orange, bright yellow\.\nNo kits to go by/, 'a photo is left out');
const { motifs, signature } = await import('../../functions/ask/kitart.ts');
assert.deepEqual(signature([['home', 'Gold, black, and orange. A fiery stadium with lightning and a golden figure shooting red lasers'], ['away', 'Gold, black, and blue. A starry sky'], ['special', 'Black and golden, stormy']], ['orange', 'bright yellow']), ['gold', 'black'], 'what the kits share beats the club colours');
assert.deepEqual(signature([['home', 'two halves in navy, dark red'], ['away', 'Black and yellow web'], ['gk', 'a fade in yellow, dark green']], ['navy', 'dark red']), ['navy', 'dark red'], 'kits with nothing in common: the club colours');
assert.deepEqual(motifs([['home', 'Gold and black. A stadium with lightning and roaring lions'], ['away', 'Gold and black. Sharks and a glowing Earth'], ['special', 'Gold and black. A stormy sky with lightning and roaring lions']]).sort(), ['lightning', 'lion', 'roaring'], 'what most kits share, not what one has');
assert.deepEqual(motifs([['home', 'Blue water with turtles']]), [], 'one kit shares nothing');
// Colours that aren't theirs never get through, whatever the model says (27 Dec 2026: Neegy got blue).
const { keepTo, planned } = await import('../../functions/ask/kitart.ts'), says = (brief, colours) => [{ functionCall: { name: 'design_kit', args: { slot: 'away', brief, change: false, colours } } }], GB = ['gold', 'black'];
assert.equal(planned(says('Gold lion with bright blue details', 'club'), GB, 'like mine').brief, 'Gold lion with gold details');
assert.equal(planned(says('Gold lion with bright blue details', 'club'), GB, 'like mine but with blue').brief, 'Gold lion with bright blue details', 'they asked for blue');
assert.equal(planned(says('Red and green snowflakes', 'theme'), GB, 'christmas').brief, 'Red and green snowflakes'); assert.equal(planned(says('Pink zebra', 'asked'), GB, 'pink zebra').brief, 'Pink zebra');
assert.equal(keepTo('Navy and dark blue waves, white foam, yellow sun', ['royal blue']), 'Navy and dark blue waves, white foam, royal blue sun'); assert.equal(keepTo('Blue sky', []), 'Blue sky'); assert.equal(keepTo('Deep red', ['black', 'gold']), 'gold', 'never swapped for a neutral when there is a colour');
reset({ write: () => json({ refuse: '', prompt: 'A large glowing blue Earth and gold stars on black.' }) }); await post({ kit: plan }); assert.equal(seen.paint[0].prompt, 'A large glowing gold Earth and gold stars on black.', 'the painter keeps to the plan’s colours');
const later = Date.now; let skip = 0; Date.now = () => later() + skip;   // past the few minutes the kits stay in memory
reset({ chat: call(plan) }); skip += 9e5; await post({ question: 'make me an away kit like mine', kits: true });
let told = seen.chat[0].system_instruction.parts[0].text; assert.match(told, /THEIR CLUB'S LOOK \(for kit designs\)\nSignature colours: blue, turquoise, white/); assert.match(told, /Blue water with faint sea turtles/); assert.equal(seen.learn.length, 0, 'already described');
const fresh = () => { const c = TURTLES(); c.kits.push({ slot: 'special', name: '', pattern: 'custom', colours: ['#000000'], art: 'tur/special-9.jpg', look: null }); return J([{ ...c, code: 'TUR' }, { ...structuredClone(c), code: start.club }]); };
const learnt = () => json([{ slot: 'special', look: 'Black and gold with lightning.' }]);
reset({ kits: fresh, learn: learnt }); skip += 9e5; await post({ question: 'who is best?', kits: true }); assert.equal(seen.learn.length, 0, 'an ordinary question never waits for this');
await post({ question: 'make me a kit', kits: true }); assert.equal(seen.learn.length, 1); assert.equal(seen.pics.length, 1); assert.match(seen.pics[0], /\/kits\/tur\/special-9\.jpg$/);
assert.deepEqual(seen.kept, [{ club: start.club, slot: 'special', art_path: 'tur/special-9.jpg', look: 'Black and gold with lightning.' }]); assert.match(seen.chat.at(-1).system_instruction.parts[0].text, /- Special: Black and gold with lightning\./);
await post({ question: 'another kit', kits: true }); assert.equal(seen.learn.length, 1, 'described once');
reset({ kits: fresh, learn: () => J({}, 500) }); skip += 9e5; r = await post({ kit: plan }); assert.equal(r.status, 200, 'a kit that can’t be described doesn’t stop a design'); assert.equal(seen.kept.length, 0, 'and is tried again next time');
reset({ kits: () => J({}, 500) }); skip += 9e5; r = await post({ kit: plan }); assert.equal(r.status, 200); assert.match(seen.write[0].contents[0].parts[0].text, /Signature colours: sky blue, white/, 'the club colours still get through');
assert.equal((await post({ question: 'who is best?', kits: true })).status, 200, 'nor does it stop an answer');
console.log('kit designer: all checks passed');
