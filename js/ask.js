// S-60: the league bot. A round chat icon in the bottom right corner opens a chat at the side of the page (the whole screen on a phone). Questions go to the `ask` Edge
// Function, which answers from the league's data. The chat stays in this browser tab (sessionStorage) and is gone when the tab closes; the office can read every question and answer in Editor > League bot (0146), and the header says so.
//   mountAsk(options)   puts the icon on the page; the options go to openAsk
// It also designs kits (S-64, js/ask-kit.js): a plan with a Make it button, then the design on a player.
//   openAsk({ user, club, hidden, send })   user: the account's id, so another account on this browser never sees the chat; club: { code, name } or null;
//                                           hidden(): fixture ids this account hasn't opened (spoiler-free); send: replaces the real request (tests)
import { nameLinker } from './player-link.js';
import { loadPlayers } from './players-data.js';
import { esc } from './member.js';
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

export function openAsk({ user = '', club = null, hidden = () => [], send = request } = {}) {
  if (document.querySelector('.ask')) return;
  const KEY = `vleague-ask-${user}`;
  let chat = [], busy = false, painting = -1, link = html => html;   // names in an answer open the player's stats, once the players have loaded
  try { chat = JSON.parse(sessionStorage.getItem(KEY)) || []; } catch { /* storage blocked */ }
  // Kept for this tab. Pictures are big, so only the newest three designs are; an older one goes back to its plan, ready to make again.
  const save = () => {
    const art = chat.filter(m => m.kit?.art).map(m => m.kit);
    for (const keep of [3, 1, 0]) {
      const drop = new Set(art.slice(0, Math.max(0, art.length - keep)));
      try { sessionStorage.setItem(KEY, JSON.stringify(chat.slice(-40).map(m => (drop.has(m.kit) ? { ...m, kit: { ...m.kit, art: undefined } } : m)))); return; } catch { /* full or blocked: try with fewer */ }
    }
  };

  const dlg = document.createElement('dialog');
  dlg.className = 'ask';
  dlg.setAttribute('aria-labelledby', 'ask-title');
  dlg.innerHTML = `<header class="ask-head"><div><h2 id="ask-title">Ask the league</h2><p class="ask-left">The office can see this chat</p></div>
      <button type="button" class="ask-new" hidden>New chat</button>
      <button type="button" class="ask-x" aria-label="Close">${icon('x')}</button></header>
    <div class="ask-log" role="log" tabindex="0" aria-label="Chat"></div>
    <form class="ask-form"><label class="ask-box"><span class="ask-sr">Your question</span><textarea rows="1" maxlength="500" placeholder="Ask a question" enterkeyhint="send"></textarea></label>
      <button type="submit" class="ask-send">Ask</button></form>`;
  const log = dlg.querySelector('.ask-log'), form = dlg.querySelector('form'), box = dlg.querySelector('textarea'), go = dlg.querySelector('.ask-send'), fresh = dlg.querySelector('.ask-new'), left = dlg.querySelector('.ask-left');

  const bubble = (m, i) => `<div class="ask-m is-${m.role}">${m.role === 'user' ? `<p>${esc(m.text)}</p>` : m.kit ? format(m.text) + kitCard(m, i, { busy: painting === i, latest: i === chat.length - 1 }) : link(format(m.text))}</div>`;
  const draw = () => {
    fresh.hidden = !chat.length;
    log.innerHTML = chat.length ? chat.map(bubble).join('') + (busy && painting < 0 ? '<div class="ask-m is-model ask-wait" role="status">Checking the stats…</div>' : '')
      : `<p class="ask-intro">Stats, form, head to heads${club ? `, a new kit, or help with ${club.name ? `${esc(club.name)}’s` : 'your'} line-up` : ', or help with anything in the league'}.</p>
         <ul class="ask-starters">${STARTERS(club).map(q => `<li><button type="button" data-q="${esc(q)}"><span>${esc(q)}</span>${icon('chevron-right')}</button></li>`).join('')}</ul>`;
    mountKits(log, chat);
    // A long answer opens at its first line, not its last.
    const last = log.lastElementChild;
    if (chat.length) log.scrollTop = last.classList.contains('is-model') && !busy ? (last.previousElementSibling || last).offsetTop - 16 : log.scrollHeight;
  };
  loadPlayers().then(list => { link = nameLinker(list); if (dlg.isConnected && !busy && chat.length) { const at = log.scrollTop; draw(); log.scrollTop = at; } }).catch(() => {});
  const fit = () => { box.style.height = 'auto'; box.style.height = `${Math.min(box.scrollHeight, 120)}px`; };

  async function ask(q) {
    q = q.trim();
    if (!q || busy) return;
    const history = chat.filter(m => m.role !== 'error').slice(-12).map(({ role, text }) => ({ role, text }));
    busy = true; go.disabled = true;
    chat.push({ role: 'user', text: q });
    box.value = ''; fit(); draw();
    const r = await send({ question: q, history, hidden: hidden(), kits: true });
    busy = false; go.disabled = false;
    if (Number.isFinite(r?.left)) left.textContent = `Office can see this · ${r.left} left`;
    if (r?.answer) chat.push({ role: 'model', text: r.answer, ...(r.kit ? { kit: { ...r.kit, was: r.kit.change ? was(lastDesign(chat)) : undefined } } : {}) });
    else { chat.pop(); draw(); box.value ||= q; fit(); }   // the question goes back in the box, ready to try again
    save(); draw();
    if (!r?.answer) log.insertAdjacentHTML('beforeend', `<p class="ask-err" role="alert">${esc(r?.error || 'It didn’t send. Try again.')}</p>`);
    log.scrollTop = r?.answer ? log.scrollTop : log.scrollHeight;
  }

  const was = k => (k?.prompt ? { prompt: k.prompt, seed: k.seed } : undefined);

  // Paints a planned design. The card says how it went; a failed one keeps its button.
  async function make(i) {
    const m = chat[i];
    if (busy || !m?.kit || m.kit.art) return;
    busy = true; painting = i; go.disabled = true; draw(); log.querySelector('.ask-kit-wait')?.scrollIntoView({ block: 'nearest' });
    const r = await send({ kit: { slot: m.kit.slot, brief: m.kit.brief, was: m.kit.was } });
    let error = r?.error || (r?.image ? '' : 'It didn’t send. Try again.');
    if (r?.image) try { Object.assign(m.kit, { art: await finishArt(r.image), prompt: r.prompt, seed: r.seed }); } catch (e) { error = e.message; }
    busy = false; painting = -1; go.disabled = false;
    if (Number.isFinite(r?.kitsLeft)) left.textContent = `Office can see this · ${r.kitsLeft} design${r.kitsLeft === 1 ? '' : 's'} left`;
    save(); draw();
    const card = log.children[i];
    if (error) card?.insertAdjacentHTML('beforeend', `<p class="ask-err" role="alert">${esc(error)}</p>`);
    card?.scrollIntoView({ block: 'nearest' });
  }

  form.addEventListener('submit', e => { e.preventDefault(); ask(box.value); });
  box.addEventListener('input', fit);
  box.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); ask(box.value); } });
  log.addEventListener('click', e => {
    const b = e.target.closest('button'), d = b?.dataset || {};
    if (d.q) ask(d.q);
    else if (d.make) make(+d.make);
    else if (d.save) download(chat[+d.save].kit, club?.code);
    else if (d.wear) { try { handOver(chat[+d.wear].kit); location.href = 'kits.html'; } catch { b.closest('.ask-m').insertAdjacentHTML('beforeend', '<p class="ask-err" role="alert">This browser can’t pass the design on. Download it, then upload it in Kits.</p>'); } }
  });
  fresh.addEventListener('click', () => { if (busy) return; chat = []; save(); draw(); box.focus(); });
  dlg.querySelector('.ask-x').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  draw();
  dlg.showModal();
  if (matchMedia('(hover: hover)').matches) box.focus(); else log.focus();   // a phone's keyboard stays down until the box is tapped
  return { ask, make };
}
