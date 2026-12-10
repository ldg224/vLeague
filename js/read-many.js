// Sends the database reads a page makes at the same moment as one request (read_many(), migration 0124) instead of dozens. Every request
// is logged, the logs are limited, and one round trip is quicker too. js/auth.js gives readMany() to the Supabase client as its fetch, so
// pages keep using db().from(...) as normal.
// Only plain reads by a signed-in person are combined. Anything else (writes, counts, .single(), or(), joins), and any read that fails in
// a batch, is sent the normal way, so errors and results are the same as before.

const WAIT = 12, MOST = 50;   // milliseconds to gather reads; reads in one request
const NAME = /^[a-z_][a-z0-9_]*$/;
const OPS = ['eq', 'neq', 'gt', 'gte', 'lt', 'lte'];

// A PostgREST address as a read for read_many(), or null if it isn't a plain one.
export function parseRead(address) {
  const url = new URL(address), table = url.pathname.match(/\/rest\/v1\/([^/]+)$/)?.[1];
  if (!table || !NAME.test(table)) return null;
  const read = { t: table, c: null, w: [], o: [] };
  for (const [key, value] of url.searchParams) {
    if (key === 'select') {
      if (value === '*') continue;
      read.c = value.split(',');
      if (!read.c.every(x => NAME.test(x))) return null;
    } else if (key === 'order') {
      for (const term of value.split(',')) {
        const [col, ...rest] = term.split('.');
        if (!NAME.test(col) || !rest.every(x => ['asc', 'desc', 'nullsfirst', 'nullslast'].includes(x))) return null;
        read.o.push([col, rest.includes('desc') ? 'desc' : 'asc', rest.includes('nullsfirst') ? 'first' : rest.includes('nullslast') ? 'last' : null]);
      }
    } else if (key === 'limit' || key === 'offset') {
      if (!/^\d{1,9}$/.test(value)) return null;
      read[key === 'limit' ? 'l' : 'f'] = Number(value);
    } else {
      if (!NAME.test(key) || ['or', 'and', 'not', 'columns', 'on_conflict'].includes(key)) return null;
      const dot = value.indexOf('.'), op = value.slice(0, dot), v = value.slice(dot + 1);
      if (OPS.includes(op)) read.w.push([key, op, v]);
      else if (op === 'is' && ['null', 'true', 'false'].includes(v)) read.w.push([key, 'is', v]);
      else if (value === 'not.is.null') read.w.push([key, 'is', 'not null']);
      else if (op === 'in' && /^\([^()"\\]+\)$/.test(v)) read.w.push([key, 'in', v.slice(1, -1).split(',')]);
      else return null;
    }
  }
  return read;
}

// base: the project's address; anonKey: a request carrying only this is a signed-out one, which is never combined.
export function readMany(base, anonKey, send = (...a) => fetch(...a)) {
  let queue = new Map(), timer = null, off = false;

  async function flush() {
    const batch = [...queue.values()];
    queue = new Map(); timer = null;
    const groups = new Map();   // by who's asking, so a sign-in or sign-out part way through can't mix two people's reads
    for (const x of batch) { const list = groups.get(x.auth) || []; groups.set(x.auth, list); list.push(x); }
    for (const list of groups.values()) for (let i = 0; i < list.length; i += MOST) run(list.slice(i, i + MOST));
  }

  async function run(list) {
    let rows = null;
    try {
      const res = await send(`${base}/rest/v1/rpc/read_many`, { method: 'POST',
        headers: { apikey: list[0].apikey, Authorization: list[0].auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ reads: list.map(x => x.read) }) });
      if (res.ok) rows = await res.json();
      else if (res.status === 404) off = true;   // the database doesn't have it: stop trying until the next page load
    } catch { /* each read is sent on its own below */ }
    list.forEach((x, i) => {
      if (Array.isArray(rows?.[i])) { const body = JSON.stringify(rows[i]); x.waiting.forEach(w => w.resolve(new Response(body, { status: 200, headers: { 'Content-Type': 'application/json' } }))); }
      else x.waiting.forEach(w => send(w.input, w.init).then(w.resolve, w.reject));
    });
  }

  return (input, init = {}) => {
    const alone = () => send(input, init);
    if (off || typeof input !== 'string' && !(input instanceof URL) || (init.method || 'GET') !== 'GET' || init.signal) return alone();
    const address = String(input);
    if (!address.startsWith(`${base}/rest/v1/`)) return alone();
    const h = new Headers(init.headers), auth = h.get('Authorization') || '', accept = h.get('Accept') || 'application/json';
    if (!auth || auth === `Bearer ${anonKey}` || h.get('Prefer') || h.get('Range') || !/^(application\/json|\*\/\*)$/.test(accept)) return alone();
    let read = null;
    try { read = parseRead(address); } catch { /* not an address we know */ }
    if (!read) return alone();
    return new Promise((resolve, reject) => {
      const key = `${auth} ${address}`, x = queue.get(key) || { read, auth, apikey: h.get('apikey') || anonKey, waiting: [] };   // the same read twice at once is asked once
      x.waiting.push({ input, init, resolve, reject });
      queue.set(key, x);
      timer ??= setTimeout(flush, WAIT);
    });
  };
}
