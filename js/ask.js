// S-60: the league bot. A round chat icon in the bottom right corner opens a chat at the side of the page (the whole screen on a phone). Questions go to the `ask` Edge
// Function, which answers from the league's data. Chats are kept on the account (js/ask-chats.js, 0154), listed beside the chat with a title each; the office can read every question and answer in Editor > League bot (0146), and the header says so.
//   mountAsk(options)   puts the icon on the page; the options go to openAsk
// It also designs kits (S-64, js/ask-kit.js): a plan with a Make it button, then the design on a player.
//   openAsk({ user, club, hidden, send, store })   user: the account's id, so another account on this browser never gets the open chat; club: { code, name } or null;
//                                           hidden(): fixture ids this account hasn't opened (spoiler-free); send, store: replace the real request and the saved chats (tests)
import { nameLinker } from './player-link.js';
import { loadPlayers } from './players-data.js';
import { esc } from './member.js';
import { chatStore } from './ask-chats.js';
import { icon } from './icons.js';
import { db } from './auth.js';
import { download, finishArt, handOver, kitCard, lastDesign, mountKits } from './ask-kit.js';

const STARTERS = club => [...(club ? ['Who should I start in my next match?', 'How is my club doing?', 'Design me a new away kit'] : ['Who is in the best form?']), 'Who are the top scorers?', 'Which free agents are worth signing?'];

// The bot's light formatting: **bold** and "- " lists. Everything is escaped first.
export function format(text) {
  const line = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  let html = '', list = false;
  for (const raw of String(text).split('\n')) {
    const s = raw.trim(), item = s.match(/^[-*•]\s+(.*)/);
    if (list && !item) { html += '</ul>'; list = false; }
    if (item) { if (!list) { html += '<ul>'; list = true; } html += `<li>${line(item[1])}</li>`; } else if (s) html += `<p>${line(s)}</p>`;
  }
  return html + (list ? '</ul>' : '');
}

async function request(body) {
  try {
    const { data, error } = await (await db()).functions.invoke('ask', { body });
    if (!error) return data;
    return (await error.context?.json?.().catch(() => null)) || { error: 'It didn’t send. Try again.' };
  } catch { return { error: 'It didn’t send. Try again.' }; }
}

export function mountAsk(options) {
  if (document.querySelector('.ask-open')) return;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'ask-open';
  b.title = 'Ask the league';
  b.setAttribute('aria-label', 'Ask the league');
  b.setAttribute('aria-haspopup', 'dialog');
  b.innerHTML = icon('message-circle');
  b.addEventListener('click', () => openAsk(options));
  document.body.append(b);
}

// A chat's title, made from its first question (no request to the model).
export function chatTitle(q) {
  const flat = String(q).replace(/\s+/g, ' ').trim();
  let t = flat.replace(/^(?:(?:hey|hi|hello|ok|okay|so)\b[,!]?\s*)?(?:(?:can|could|will|would) you\s+)?(?:please\s+)?/i, '').replace(/[\s?.!,;:]+$/, '') || flat;
  if (t.length > 40) t = `${t.slice(0, 41).replace(/\s+\S*$/, '').slice(0, 40)}…`;
  return t.charAt(0).toUpperCase() + t.slice(1);
}

// What's saved of a chat: the last 40 messages, with the pictures of the newest two designs, fewer if it won't fit.
function slim(msgs) {
  const last = msgs.slice(-40), art = last.map(m => m.kit).filter(k => k?.art);
  for (const keep of [2, 1, 0]) {
    const drop = new Set(art.slice(0, Math.max(0, art.length - keep)));
    const out = last.map(m => (drop.has(m.kit) ? { ...m, kit: { ...m.kit, art: undefined } } : m));
    if (!keep || new TextEncoder().encode(JSON.stringify(out)).length < 550000) return out;
  }
}

const day = at => {
  const d = new Date(at), now = new Date(), ago = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 86400000);
  return ago <= 0 ? 'Today' : ago === 1 ? 'Yesterday' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
};

export function openAsk({ user = '', club = null, hidden = () => [], send = request, store = chatStore } = {}) {
  if (document.querySelector('.ask')) return;
  const KEY = `vleague-ask-${user}`;   // the tab remembers which chat was open; the chats themselves are saved to the account
  const remember = id => { try { if (id) sessionStorage.setItem(KEY, id); else sessionStorage.removeItem(KEY); } catch {} };
  const blank = () => ({ id: crypto.randomUUID(), title: '', msgs: [], updated: Date.now() });
  const chats = new Map();   // msgs is null until that chat is opened
  let cur = blank(), busy = null, painting = -1, listed = null, editing = null, link = html => html;   // busy: the chat waiting on a reply; names in an answer open the player's stats, once the players have loaded

  const dlg = document.createElement('dialog');
  dlg.className = 'ask';
  dlg.setAttribute('aria-labelledby', 'ask-title');
  dlg.innerHTML = `<nav class="ask-side" id="ask-side" aria-label="Your chats"><button type="button" class="ask-new">${icon('plus')}<span>New chat</span></button><div class="ask-list"></div></nav>
    <div class="ask-veil"></div>
    <div class="ask-main"><header class="ask-head"><button type="button" class="ask-menu" aria-expanded="false" aria-controls="ask-side">${icon('panel-left')}<span>Chats</span></button>
        <div><h2 id="ask-title">Ask the league</h2><p class="ask-left">The office can see this chat</p></div>
        <button type="button" class="ask-x" aria-label="Close">${icon('x')}</button></header>
      <div class="ask-log" role="log" tabindex="0" aria-label="Chat"></div>
      <form class="ask-form"><label class="ask-box"><span class="ask-sr">Your question</span><textarea rows="1" maxlength="500" placeholder="Ask a question" enterkeyhint="send"></textarea></label>
        <button type="submit" class="ask-send">Ask</button></form></div>`;
  const $ = s => dlg.querySelector(s);
  const log = $('.ask-log'), form = $('.ask-form'), box = $('textarea'), go = $('.ask-send'), left = $('.ask-left'), list = $('.ask-list'), main = $('.ask-main'), menu = $('.ask-menu');

  const bubble = (m, i, all) => `<div class="ask-m is-${m.role}">${m.role === 'user' ? `<p>${esc(m.text)}</p>` : m.kit ? format(m.text) + kitCard(m, i, { busy: busy === cur && painting === i, latest: i === all.length - 1 }) : link(format(m.text))}</div>`;
  const failed = text => log.insertAdjacentHTML('beforeend', `<p class="ask-err" role="alert">${esc(text)}</p>`);
  const draw = () => {
    const msgs = cur.msgs;
    go.disabled = !!busy || !msgs;
    if (!msgs) {
      log.innerHTML = cur.error ? `<p class="ask-err" role="alert">${esc(cur.error)}</p><button type="button" class="ask-retry" data-retry="1">Try again</button>` : '<p class="ask-intro" role="status">Opening chat…</p>';
      return;
    }
    log.innerHTML = msgs.length ? msgs.map(bubble).join('') + (busy === cur && painting < 0 ? '<div class="ask-m is-model ask-wait" role="status">Checking the stats…</div>' : '')
      : `<p class="ask-intro">Stats, form, head to heads${club ? `, a new kit, or help with ${club.name ? `${esc(club.name)}’s` : 'your'} line-up` : ', or help with anything in the league'}.</p>
         <ul class="ask-starters">${STARTERS(club).map(q => `<li><button type="button" data-q="${esc(q)}"><span>${esc(q)}</span>${icon('chevron-right')}</button></li>`).join('')}</ul>`;
    mountKits(log, msgs);
    if (cur.error) failed(cur.error);
    // A long answer opens at its first line, not its last.
    const last = log.lastElementChild;
    log.scrollTop = !msgs.length ? 0 : last.classList.contains('is-model') && busy !== cur ? (last.previousElementSibling || last).offsetTop - 16 : log.scrollHeight;
  };

  const chatRow = c => {
    const on = c.id === cur.id, edit = editing?.id === c.id ? editing.mode : '';
    const body = edit === 'rename'
      ? `<form class="ask-rename"><label><span class="ask-sr">Chat title</span><input maxlength="80" value="${esc(c.title)}" enterkeyhint="done" required></label>
           <div class="ask-acts"><button type="submit">Save</button><button type="button" data-cancel="1">Cancel</button></div></form>`
      : `<button type="button" class="ask-open-chat" data-open="${esc(c.id)}"${on ? ' aria-current="true"' : ''}><span>${esc(c.title)}</span><small>${day(c.updated)}</small></button>`
        + (edit === 'delete' ? `<p class="ask-sure">Delete this chat? The office keeps its record of the questions.</p><div class="ask-acts"><button type="button" class="ask-yes" data-yes="1">${icon('trash-2')}<span>Delete</span></button><button type="button" data-cancel="1">Cancel</button></div>`
          : on ? `<div class="ask-acts"><button type="button" data-rename="1">${icon('pencil')}<span>Rename</span></button><button type="button" data-delete="1">${icon('trash-2')}<span>Delete</span></button></div>` : '');
    return `<li class="ask-chat${on ? ' is-cur' : ''}" data-id="${esc(c.id)}">${body}</li>`;
  };
  const drawSide = (focus, force) => {
    if (!force && list.querySelector('.ask-rename')) return;   // never redraw under someone's typing
    const rows = [...chats.values()].filter(c => c.title).sort((a, b) => b.updated - a.updated);
    list.innerHTML = (rows.length ? `<ul>${rows.map(chatRow).join('')}</ul>` : '')
      + (listed === false ? '<p class="ask-none" role="alert">Your saved chats didn’t load. Close this and open it again.</p>'
        : rows.length ? '' : `<p class="ask-none">${listed ? 'No saved chats yet. Ask a question and it’s kept here.' : 'Loading your chats…'}</p>`);
    if (focus) list.querySelector(focus)?.focus();
  };

  // The drawer on a narrow screen; a wide one always shows the list.
  const wide = matchMedia('(min-width: 900px)');
  const drawer = open => {
    dlg.classList.toggle('is-side', open);
    main.inert = open;
    menu.setAttribute('aria-expanded', open);
    if (open) $('.ask-new').focus();
  };
  const onWide = () => drawer(false);
  wide.addEventListener('change', onWide);

  // Saves go one after another, so an older one never lands on top of a newer one.
  const persist = c => {
    c.saving = (c.saving || Promise.resolve()).then(async () => {
      if (c.gone || !c.msgs?.length) return;
      try { await store.save({ id: c.id, title: c.title, messages: slim(c.msgs) }); }
      catch { if (c === cur && dlg.isConnected) failed('This chat didn’t save. It will try again after your next question.'); }
    });
    return c.saving;
  };

  async function load(c) {
    c.error = ''; if (c === cur) draw();
    try {
      const msgs = await store.load(c.id);
      if (msgs) c.msgs = msgs;
      else { chats.delete(c.id); if (c === cur) start(); drawSide(); return; }   // deleted somewhere else
    } catch { c.error = 'This chat didn’t load.'; }
    if (c === cur) draw();
  }

  function show(c) {
    if (editing) { editing = null; }
    cur = c;
    remember(chats.has(c.id) ? c.id : '');
    box.value = c.draft || ''; c.draft = ''; fit();
    if (!c.msgs) load(c); else draw();
    c.error = '';
    drawSide(null, true);
  }
  const start = () => show(blank());

  const fit = () => { box.style.height = 'auto'; box.style.height = `${Math.min(box.scrollHeight, 120)}px`; };

  async function ask(q) {
    q = q.trim();
    const c = cur;
    if (!q || busy || !c.msgs) return;
    const history = c.msgs.filter(m => m.role !== 'error').slice(-12).map(({ role, text }) => ({ role, text }));
    if (!c.msgs.length) { c.title ||= chatTitle(q); c.updated = Date.now(); chats.set(c.id, c); remember(c.id); }
    busy = c; c.error = '';
    c.msgs.push({ role: 'user', text: q });
    box.value = ''; fit(); draw(); drawSide();
    const r = await send({ question: q, history, hidden: hidden(), kits: true });
    busy = null; go.disabled = !cur.msgs;
    if (Number.isFinite(r?.left)) left.textContent = `Office can see this · ${r.left} left`;
    if (c.gone) return;
    const error = r?.answer ? '' : r?.error || 'It didn’t send. Try again.';
    if (!error) {
      c.msgs.push({ role: 'model', text: r.answer, ...(r.kit ? { kit: { ...r.kit, was: r.kit.change ? was(lastDesign(c.msgs)) : undefined } } : {}) });
      c.updated = Date.now(); persist(c);
    } else c.msgs.pop();
    // The reply waits in its own chat. A question that failed goes back in the box, ready to try again.
    if (c !== cur) { if (error) Object.assign(c, { draft: q, error }); drawSide(); return; }
    if (error && !c.msgs.length) { chats.delete(c.id); remember(''); }
    draw(); drawSide();
    if (error) { box.value ||= q; fit(); failed(error); log.scrollTop = log.scrollHeight; }
  }

  const was = k => (k?.prompt ? { prompt: k.prompt, seed: k.seed } : undefined);

  // Paints a planned design. The card says how it went; a failed one keeps its button.
  async function make(i) {
    const c = cur, m = c.msgs?.[i];
    if (busy || !m?.kit || m.kit.art) return;
    busy = c; painting = i; draw(); log.querySelector('.ask-kit-wait')?.scrollIntoView({ block: 'nearest' });
    const r = await send({ kit: { slot: m.kit.slot, brief: m.kit.brief, was: m.kit.was } });
    let error = r?.error || (r?.image ? '' : 'It didn’t send. Try again.');
    if (r?.image) try { Object.assign(m.kit, { art: await finishArt(r.image), prompt: r.prompt, seed: r.seed }); } catch (e) { error = e.message; }
    busy = null; painting = -1; go.disabled = !cur.msgs;
    if (Number.isFinite(r?.kitsLeft)) left.textContent = `Office can see this · ${r.kitsLeft} design${r.kitsLeft === 1 ? '' : 's'} left`;
    if (c.gone) return;
    if (m.kit.art) persist(c);
    if (c !== cur) return;
    draw();
    const card = log.children[i];
    if (error) card?.insertAdjacentHTML('beforeend', `<p class="ask-err" role="alert">${esc(error)}</p>`);
    card?.scrollIntoView({ block: 'nearest' });
  }

  async function rename(c, title) {
    title = title.replace(/\s+/g, ' ').trim().slice(0, 80);
    editing = null;
    const before = c.title;
    if (title) c.title = title;
    drawSide('[aria-current]', true);
    if (c.title === before) return;
    try { await c.saving; await store.rename(c.id, c.title); }
    catch { c.title = before; drawSide(); failed('The new title didn’t save. Try again.'); drawer(false); }
  }

  async function remove(c) {
    c.gone = true; editing = null; chats.delete(c.id);
    if (busy === c) { busy = null; painting = -1; }
    if (c === cur) start(); else drawSide(null, true);
    $('.ask-new').focus();
    try { await c.saving; await store.remove(c.id); }
    catch { c.gone = false; chats.set(c.id, c); drawSide(); failed('That chat wasn’t deleted. Try again.'); drawer(false); }
  }

  form.addEventListener('submit', e => { e.preventDefault(); ask(box.value); });
  box.addEventListener('input', fit);
  box.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); ask(box.value); } });
  log.addEventListener('click', e => {
    const b = e.target.closest('button'), d = b?.dataset || {};
    if (d.q) ask(d.q);
    else if (d.retry) load(cur);
    else if (d.make) make(+d.make);
    else if (d.save) download(cur.msgs[+d.save].kit, club?.code);
    else if (d.wear) { try { handOver(cur.msgs[+d.wear].kit); location.href = 'kits.html'; } catch { b.closest('.ask-m').insertAdjacentHTML('beforeend', '<p class="ask-err" role="alert">This browser can’t pass the design on. Download it, then upload it in Kits.</p>'); } }
  });
  list.addEventListener('click', e => {
    const b = e.target.closest('button'), d = b?.dataset || {}, c = chats.get(b?.closest('.ask-chat')?.dataset.id);
    if (!c) return;
    if (d.open) { if (c !== cur) show(c); drawer(false); if (!wide.matches) log.focus(); else drawSide('[aria-current]', true); }
    else if (d.rename) { editing = { id: c.id, mode: 'rename' }; drawSide('input', true); list.querySelector('input')?.select(); }
    else if (d.delete) { editing = { id: c.id, mode: 'delete' }; drawSide('[data-cancel]', true); }
    else if (d.cancel) { editing = null; drawSide('[aria-current]', true); }
    else if (d.yes) remove(c);
  });
  list.addEventListener('submit', e => { e.preventDefault(); const c = chats.get(e.target.closest('.ask-chat').dataset.id); if (c) rename(c, e.target.querySelector('input').value); });
  $('.ask-new').addEventListener('click', () => { start(); drawer(false); box.focus(); });
  menu.addEventListener('click', () => drawer(true));
  $('.ask-veil').addEventListener('click', () => { drawer(false); menu.focus(); });
  $('.ask-x').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (editing) { e.preventDefault(); editing = null; drawSide('[aria-current]', true); }
    else if (dlg.classList.contains('is-side')) { e.preventDefault(); drawer(false); menu.focus(); }
  });
  dlg.addEventListener('close', () => { wide.removeEventListener('change', onWide); dlg.remove(); });
  document.body.append(dlg);

  let kept = '';
  try { kept = sessionStorage.getItem(KEY) || ''; } catch {}
  if (/^[0-9a-f-]{36}$/.test(kept)) { cur = { id: kept, title: '', msgs: null, updated: 0 }; chats.set(kept, cur); load(cur); } else draw();
  drawSide();
  store.list().then(rows => {
    for (const r of rows) {
      const c = chats.get(r.id);
      if (c) Object.assign(c, { title: r.title, updated: Date.parse(r.updated_at) });
      else chats.set(r.id, { id: r.id, title: r.title, msgs: null, updated: Date.parse(r.updated_at) });
    }
    listed = true; drawSide();
  }).catch(() => { listed = false; drawSide(); });
  loadPlayers().then(players => { link = nameLinker(players); if (dlg.isConnected && busy !== cur && cur.msgs?.length) { const at = log.scrollTop; draw(); log.scrollTop = at; } }).catch(() => {});

  dlg.showModal();
  if (matchMedia('(hover: hover)').matches) box.focus(); else log.focus();   // a phone's keyboard stays down until the box is tapped
  return { ask, make };
}
