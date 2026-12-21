// The live match trial (live.html, link only, 21 Dec 2026). The office opens a match between two clubs and shares the link; each club's manager
// joins from it and changes tactics, formation, player instructions and substitutions while the match is being played. Anyone else signed in watches.
// It is a trial: nothing is saved and nothing counts. js/live-room.js runs the room, js/live-play.js draws the pitch, js/sim/hcl_sim/live.py plays it.
//   live.html            the office picks the clubs
//   live.html?room=abc   the match
// On localhost only: ?preview&mine=TUR&office (js/shell.js), which keeps the room inside this browser; add &net to use the real channel.
import { enterPlace } from './shell.js';
import { esc, safeColour, crestUrl } from './member.js';
import { icon } from './icons.js';
import { enableSelectMenus } from './select-menu.js';
import { onColour, barPair } from './club-colour.js';
import { TACTICS, STEPS, PRESETS, POS_ORDER } from './pitch.js';
import { connect, Host, newRoom } from './live-room.js';
import { LivePitch, clockText } from './live-play.js';
import { db } from './auth.js';
import { paint as put, quietly } from './paint.js';

const SUBS = 5;   // KEEP IN STEP with MAX_SUBS in js/sim/hcl_sim/live.py
const SHAPES = ['4-3-3', '4-4-2', '4-2-3-1', '3-5-2', '3-4-3', '4-1-4-1', '4-4-1-1', '5-3-2', '5-4-1', '4-2-4'];
const TOLD = [['', 'No instruction', 'Plays his position'], ['forward', 'Get forward', 'Stands further up when you have the ball'],
  ['back', 'Stay back', 'Holds his place when you have the ball'], ['careful', 'Go in softer', 'Fewer fouls and cards, but fewer tackles']];
const PACES = [15, 20, 30, 45];
const STAT_ROWS = [['possession', 'Possession', '%'], ['xg', 'Expected goals (xG)', ''], ['shots', 'Shots', ''], ['shots_on_target', 'Shots on target', ''],
  ['pass_accuracy', 'Pass accuracy', '%'], ['corners', 'Corners', ''], ['fouls', 'Fouls', ''], ['offsides', 'Offsides', '']];
const BACK = ['GK', 'LB', 'LWB', 'LCB', 'CB', 'RCB', 'RB', 'RWB'];
const rank = p => (BACK.indexOf(p.slot) + 1 || (/ST|W$/.test(p.slot) ? 30 : /AM/.test(p.slot) ? 20 : 10));   // goalkeeper first, forwards last

const q = new URLSearchParams(location.search);
const ctx = await enterPlace('live');
if (ctx) start(ctx).catch(e => { console.error(e); document.getElementById('main').innerHTML = `<p class="quiet">${esc(e.message)}</p>`; });

async function start({ me, club, season, main }) {
  main.removeAttribute('aria-busy');
  if (!season) throw new Error('The league data didn’t load. Refresh the page to try again.');
  const local = me.user.id === 'preview' && !q.has('net');
  const office = me.profile?.role === 'office';
  const { data: clubRows } = await (await db()).from('clubs').select('code, crest_path');
  const crestOf = Object.fromEntries((clubRows || []).map(c => [c.code, c.crest_path]));
  const player = new Map(season.players.map(p => [String(p.id), p]));
  const team = code => season.teams.find(t => t.code === code) || { code, name: code, colour: '#1565c0' };
  const name = id => player.get(String(id))?.name || 'Unknown player';
  const surname = id => { const w = name(id).trim().split(/\s+/); return w.length > 1 ? w.slice(1).join(' ') : w[0]; };
  const crest = (code, size) => {
    const c = safeColour(team(code).colour), path = crestOf[code];
    return `<span class="crest${path ? '' : ' none'}" style="--s:${size}px;--c:${c};--on:${onColour(c)}">${path ? `<img src="${esc(crestUrl(path))}" alt="">` : `<i>${esc(code)}</i>`}</span>`;
  };

  if (q.get('room')) { await match(q.get('room'), null); return; }
  if (!office) {
    main.innerHTML = '<section class="lg-card"><div class="lg-card-head"><h2>No match open</h2></div><p class="quiet">Open the link the league office sent you to join a live match.</p></section>';
    return;
  }
  setUp();

  // ---------- the office picks the match ----------
  function setUp() {
    const teams = season.teams.filter(t => !t.withdrawn);
    const opts = pick => teams.map(t => `<option value="${esc(t.code)}"${t.code === pick ? ' selected' : ''}>${esc(t.name)}</option>`).join('');
    const mine = teams.some(t => t.code === club?.code) ? club.code : teams[0]?.code, other = teams.find(t => t.code !== mine)?.code;
    main.innerHTML = `<section class="lg-card lv-setup"><div class="lg-card-head"><h2>Open a live match</h2></div>
      <form><div class="lv-fields">
        <label>Home<select name="home">${opts(mine)}</select></label>
        <label>Away<select name="away">${opts(other)}</select></label>
        <label>Length<select name="minutes">${PACES.map(v => `<option value="${v}"${v === 20 ? ' selected' : ''}>${v} minutes</option>`).join('')}</select></label></div>
        <p class="lv-note">A trial match. Nothing is saved: no result, no cards, no stats. The match is played on this device, so keep this page open until full time.</p>
        <p class="lv-err" role="alert"></p>
        <button class="btn" type="submit">Open the match</button></form></section>`;
    enableSelectMenus(main);
    const form = main.querySelector('form'), err = main.querySelector('.lv-err');
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const f = new FormData(form), home = f.get('home'), away = f.get('away'), btn = form.querySelector('.btn');
      if (home === away) { err.textContent = 'Pick two different clubs.'; return; }
      err.textContent = ''; btn.disabled = true; btn.textContent = 'Loading the match engine…';
      const room = newRoom(), early = [];
      let page = null, host;
      try {
        host = new Host({ season, home, away, minutes: Number(f.get('minutes')), room, local,
          onMessage: (t, b) => (page ? page.heard(t, b) : early.push([t, b])), onFail: m => page?.failed(m) });
        if ([home, away].includes(club?.code)) host.own = [home, away].indexOf(club.code);
        await host.ready;
      } catch (x) { err.textContent = x.message; btn.disabled = false; btn.textContent = 'Open the match'; return; }
      addEventListener('beforeunload', ev => { if (host.state?.status !== 'full_time') ev.preventDefault(); });
      navigator.wakeLock?.request('screen').catch(() => {});
      page = await match(room, host);
      early.forEach(([t, b]) => page.heard(t, b));
      host.whoIsHere();
    });
  }

  // ---------- the match ----------
  async function match(room, host) {
    let info = null, state = null, view = null, events = [], tab = 'team', net = null, side = -1, lastHeard = 0, refNo = 0, ended = false, answered = false, drawnFor = '';
    const id = `${me.user.id}-${Math.random().toString(36).slice(2, 8)}`, waiting = new Map();
    main.innerHTML = `<section class="lg-card"><p class="quiet">${host ? 'Opening the match…' : 'Joining the match…'}</p></section>`;

    const say = (text, bad = false) => {
      const el = main.querySelector('.lv-toast'); if (!el) return;
      el.textContent = text; el.classList.toggle('bad', bad); el.classList.add('on');
      clearTimeout(say.t); say.t = setTimeout(() => el.classList.remove('on'), 3500);
    };
    // Tells the match what this side wants. The answer comes back from the host ('' = done).
    function ask(cmd, done) {
      const ref = `${id}-${++refNo}`;
      waiting.set(ref, message => say(message || done, Boolean(message)));
      setTimeout(() => { if (waiting.delete(ref)) say('That didn’t reach the match. Try again.', true); }, 6000);
      if (host) host.command(side, cmd, ref); else net.send('command', { id, club: club?.code, cmd, ref });
    }
    const hello = fresh => net?.send('hello', { id, name: me.profile?.display_name || club?.name || 'Manager', club: club?.code || null, fresh });

    function heard(type, body) {
      lastHeard = Date.now();
      if (type === 'sync') { info = body.room; events = [...body.events]; state = body.state; if (!view) draw(); }
      else if (!info) return;
      else if (type === 'state') state = body.state;
      else if (type === 'news') {
        view.add(body.frames);
        const had = new Set(events.map(e => e.id));
        events.push(...body.events.filter(e => !had.has(e.id)));
        if (body.count > events.length && !host) hello(true);   // missed something: ask for all of it
        return;
      } else if (type === 'answer') { if (waiting.has(body.ref)) { waiting.get(body.ref)(body.message); waiting.delete(body.ref); answered = true; } return; }
      else return;
      side = host ? (state.own ?? -1) : [info.home, info.away].indexOf(club?.code);
      view.set(state);
      // The state right after this person's own change shows it at once; every other one waits while they are pressing or choosing (js/paint.js).
      if (answered || type === 'sync') { answered = false; paint(); } else quietly(paint);
    }
    const failed = m => { ended = true; say(`The match stopped: ${m}`, true); };

    // The page's frame is drawn once; paint() fills in what changes.
    function draw() {
      const H = team(info.home), A = team(info.away), colours = barPair({ club: safeColour(H.colour) }, { club: safeColour(A.colour) });
      document.title = `${H.code} v ${A.code} live | vLeague`;
      main.innerHTML = `<div class="lv">
        <div class="lv-watch"><section class="lg-card lv-board">
          <div class="lv-score"><div class="lv-club">${crest(H.code, 44)}<b>${esc(H.name)}</b></div>
            <div class="lv-mid"><p class="lv-goals" aria-live="polite">0 - 0</p><p class="lv-clock"></p></div>
            <div class="lv-club">${crest(A.code, 44)}<b>${esc(A.name)}</b></div></div>
          <canvas class="lv-pitch" role="img" aria-label="The match from above"></canvas>
          <p class="lv-last"></p>
        </section>
        ${host ? '<section class="lg-card lv-host"><div class="lg-card-head"><h2>Match control</h2></div><p class="lv-here"></p><div class="lv-buttons"></div></section>' : ''}</div>
        <section class="lg-card lv-panel"><div class="lv-tabs" role="tablist"></div><div class="lv-body"></div></section>
        <p class="lv-toast" role="status"></p></div>`;
      view = new LivePitch(main.querySelector('canvas'), { colours, number: x => player.get(String(x))?.number, name: surname, onTime: clock });
      view.start();
      const panel = main.querySelector('.lv-panel');
      panel.addEventListener('click', onPanel);
      panel.addEventListener('change', e => { if (e.target.name === 'formation') ask({ kind: 'formation', value: e.target.value }, `Formation changed to ${e.target.value}`); });
      enableSelectMenus(panel);
      main.querySelector('.lv-host')?.addEventListener('click', onHost);
    }

    // The score and the list follow the pitch, which runs a second or so behind, so a goal is never told before it is seen.
    const shown = () => (state.status !== 'play' && view.newest - view.t < 1 ? events : events.filter(e => e.t <= view.t));
    function clock(t) {
      if (!state) return;
      const st = state.status, there = view.newest - t < 1;
      const lost = !host && !ended && st === 'play' && !state.paused && Date.now() - lastHeard > 8000;
      const text = ended ? 'Stopped' : lost ? 'Waiting for the match…' : st === 'lobby' ? 'Not started' : st === 'half_time' && there ? 'Half-time' : st === 'full_time' && there ? 'Full time'
        : `${state.paused ? 'Paused, ' : ''}${clockText(state.periods, t)}`;
      const el = main.querySelector('.lv-clock'); if (el.textContent !== text) el.textContent = text;
      const seen = shown(), key = `${seen.length}-${seen[seen.length - 1]?.id}`;
      if (key === drawnFor) return;
      drawnFor = key;
      const n = c => seen.filter(e => e.type === 'goal' && e.team === c).length;
      main.querySelector('.lv-goals').textContent = `${n(info.home)} - ${n(info.away)}`;
      main.querySelector('.lv-last').innerHTML = [...seen].reverse().map(words).find(Boolean) || '';
      if (tab === 'match') quietly(paintBody);
    }

    // One event as a line of text, or '' for the ones that aren't told.
    function words(e) {
      const text = e.type === 'goal' ? `Goal! ${esc(name(e.scorer))}${e.own_goal ? ' (own goal)' : e.assist ? `, assisted by ${esc(name(e.assist))}` : ''}`
        : e.type === 'card' ? `${e.card === 'yellow' ? 'Yellow card' : e.card === 'red' ? 'Red card' : 'Second yellow, sent off'}: ${esc(name(e.player))}`
          : e.type === 'substitution' ? `${esc(name(e.player))} on for ${esc(name(e.off))}`
            : e.type === 'shot' ? `${esc(name(e.player))}’s shot ${({ saved: 'is saved', blocked: 'is blocked', woodwork: 'hits the woodwork' })[e.outcome] || 'goes wide'}`
              : e.type === 'corner' ? 'Corner' : e.type === 'penalty' ? `Penalty, taken by ${esc(name(e.player))}` : e.type === 'offside' ? `Offside: ${esc(name(e.player))}`
                : e.type === 'added_time' ? `${e.minutes} added minute${e.minutes === 1 ? '' : 's'}` : e.type === 'period_end' ? (e.period === 1 ? 'Half-time' : 'Full time') : '';
      return text && `<span class="lv-min">${esc(e.minute)}'</span><span>${e.team ? `<b>${esc(e.team)}</b> ` : ''}${text}</span>`;
    }

    function paint() {
      const tabs = side >= 0 ? [['team', 'Team'], ['tactics', 'Tactics'], ['match', 'Match']] : [['match', 'Match']];
      if (!tabs.some(t => t[0] === tab)) tab = tabs[0][0];
      put(main.querySelector('.lv-tabs'), tabs.map(([k, l]) => `<button type="button" role="tab" data-tab="${k}" aria-selected="${tab === k}">${l}</button>`).join(''));
      paintBody();
      if (host) paintHost();
    }

    function paintBody() {
      const body = main.querySelector('.lv-body'), f = document.activeElement?.closest?.('.lv-body [data-k]')?.dataset.k;
      if (put(body, tab === 'team' ? teamHtml() : tab === 'tactics' ? tacticsHtml() : matchHtml()) && f) body.querySelector(`[data-k="${CSS.escape(f)}"]`)?.focus({ preventScroll: true });
    }

    function teamHtml() {
      const s = state.sides[side], on = s.players.filter(p => p.on).sort((a, b) => rank(a) - rank(b)), left = SUBS - s.subs, going = new Map(s.pending);
      const row = p => {
        const e = Math.round(p.e * 100), to = going.get(p.id), told = p.told && TOLD.find(x => x[0] === p.told);
        return `<li><button type="button" data-k="p${p.id}" data-player="${p.id}"><span class="lv-slot">${esc(p.slot)}</span>
          <span class="lv-who"><b>${p.y ? '<i class="lv-yel" role="img" aria-label="Booked"></i>' : ''}${esc(name(p.id))}</b><small>${to ? `Coming off for ${esc(surname(to))}` : told ? told[1] : player.get(p.id)?.position || ''}</small></span>
          <span class="lv-en" role="img" aria-label="Energy ${e}%"><i style="width:${e}%" class="${e < 60 ? 'low' : e < 75 ? 'mid' : ''}"></i></span>
          <span class="lv-rate">${p.r ? p.r.toFixed(1) : ''}</span></button></li>`;
      };
      return `<p class="lv-note">${state.status === 'lobby' ? 'Tap a player to change him before kick-off.' : `Tap a player to sub him or give him an instruction. ${left} substitution${left === 1 ? '' : 's'} left.`}</p>
        <div class="lv-heads" aria-hidden="true"><span>Energy</span><span>Rating</span></div><ul class="lv-rows">${on.map(row).join('')}</ul>`;
    }

    function tacticsHtml() {
      const s = state.sides[side], near = v => STEPS.reduce((b, x) => (Math.abs(x - v) < Math.abs(b - v) ? x : b));
      const same = p => TACTICS.every(t => Math.abs(s.tactics[t.key] - p[t.key]) < .01);
      const shapes = SHAPES.includes(s.formation) ? SHAPES : [s.formation, ...SHAPES];
      const step = (t, v, i) => `<button type="button" data-k="${t.key}${i}" data-set="${t.key}" data-v="${v}" aria-pressed="${near(s.tactics[t.key]) === v}" aria-label="${t.label} ${i + 1} of 5"></button>`;
      return `<label class="lv-form">Formation<select name="formation" data-k="formation">${shapes.map(f => `<option${f === s.formation ? ' selected' : ''}>${esc(f)}</option>`).join('')}</select></label>
        <div class="lv-pills" role="group" aria-label="Ready-made tactics">${Object.entries(PRESETS).map(([n, p]) => `<button type="button" data-k="pre${esc(n)}" data-preset="${esc(n)}" aria-pressed="${same(p)}">${esc(n)}</button>`).join('')}</div>
        ${TACTICS.map(t => `<div class="lv-set"><b>${t.label}</b><div role="group" aria-label="${t.label}">${STEPS.map((v, i) => step(t, v, i)).join('')}</div><p><small>${t.lo}</small><small>${t.hi}</small></p></div>`).join('')}`;
    }

    function matchHtml() {
      const [h, a] = state.stats || [], list = [...shown()].reverse().map(words).filter(Boolean).slice(0, 40);
      const num = (k, v, u) => `${k === 'xg' ? v.toFixed(2) : Math.round(v)}${u}`;
      return `${h ? `<table class="lv-stats"><thead><tr><th scope="col">${esc(info.home)}</th><td></td><th scope="col">${esc(info.away)}</th></tr></thead>
        <tbody>${STAT_ROWS.map(([k, l, u]) => `<tr><td>${num(k, h[k], u)}</td><th scope="row">${l}</th><td>${num(k, a[k], u)}</td></tr>`).join('')}</tbody></table>` : ''}
        ${list.length ? `<ul class="lv-feed">${list.map(x => `<li>${x}</li>`).join('')}</ul>` : '<p class="lv-note">What happens in the match is listed here once it kicks off.</p>'}`;
    }

    function onPanel(e) {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.tab) { tab = b.dataset.tab; paint(); }
      else if (b.dataset.player) choose(b.dataset.player);
      else if (b.dataset.preset) ask({ kind: 'tactics', values: PRESETS[b.dataset.preset] }, `${b.dataset.preset} set`);
      else if (b.dataset.set) ask({ kind: 'tactics', values: { [b.dataset.set]: Number(b.dataset.v) } }, `${TACTICS.find(t => t.key === b.dataset.set).label} changed`);
    }

    // One player: bring someone on for him, give him an instruction, or switch his place with a team-mate.
    function choose(pid) {
      const s = state.sides[side], p = s.players.find(x => x.id === pid), lobby = state.status === 'lobby';
      if (!p?.on || state.status === 'full_time') return;
      const him = player.get(pid), others = s.pending.filter(x => x[0] !== pid), going = s.pending.length > others.length, left = SUBS - s.subs - others.length;
      const pos = x => player.get(x)?.position, fit = x => (pos(x) === him?.position ? -1 : POS_ORDER.indexOf(pos(x))), busy = new Set(others.map(x => x[1]));
      const bench = s.bench.filter(x => (pos(x) === 'GK') === p.gk && !busy.has(x)).sort((a, b) => fit(a) - fit(b));
      const ability = m => `Attack ${m?.offense ?? '-'}, defence ${m?.defense ?? '-'}`;
      const row = (attr, slot, title, note = '') => `<button type="button" ${attr}><span class="lv-slot">${esc(slot)}</span><span class="lv-who"><b>${esc(title)}</b>${note ? `<small>${note}</small>` : ''}</span></button>`;
      const d = document.createElement('dialog');
      d.className = 'lv-dialog'; d.setAttribute('aria-label', name(pid));
      d.innerHTML = `<header><div><h2>${esc(name(pid))}</h2><p>${esc(p.slot)}, ${ability(him).toLowerCase()}, energy ${Math.round(p.e * 100)}%</p></div><button type="button" class="lv-x" aria-label="Close">${icon('x')}</button></header>
        <div class="lv-sheet">
        ${going ? '<button type="button" class="lv-cancel" data-cancel>Cancel his substitution</button>' : ''}
        <h3>${lobby ? 'Start someone else' : 'Bring on'}</h3>${!lobby && left <= 0 ? `<p class="lv-note">All ${SUBS} substitutions are used.</p>` : bench.length
    ? `${lobby ? '' : '<p class="lv-note">He comes on the next time the ball is out of play.</p>'}<div class="lv-list">${bench.map(x => row(`data-on="${x}"`, pos(x), name(x), ability(player.get(x)))).join('')}</div>`
    : '<p class="lv-note">Nobody on the bench can take his place.</p>'}
        ${p.gk ? '' : `<h3>Instruction</h3><div class="lv-list">${TOLD.map(([v, l, n]) => `<button type="button" data-told="${v}" aria-pressed="${(p.told || '') === v}"><span class="lv-who"><b>${l}</b><small>${n}</small></span>${icon('check')}</button>`).join('')}</div>
        <h3>Switch position with</h3><div class="lv-list">${s.players.filter(x => x.on && !x.gk && x.id !== pid).sort((a, b) => rank(a) - rank(b)).map(x => row(`data-with="${x.id}"`, x.slot, name(x.id))).join('')}</div>`}</div>`;
      d.addEventListener('click', e => {
        const b = e.target.closest('button');
        if (e.target !== d && !b) return;
        const { on, told, with: mate, cancel } = b?.dataset || {};
        if (on) ask({ kind: 'sub', off: pid, on }, `${name(on)} ${lobby ? 'starts' : 'is getting ready'}`);
        else if (told !== undefined) ask({ kind: 'instruction', player: pid, value: told }, told ? `${surname(pid)}: ${TOLD.find(x => x[0] === told)[1].toLowerCase()}` : `${surname(pid)} plays his position`);
        else if (mate) ask({ kind: 'switch', player: pid, with: mate }, `${surname(pid)} and ${surname(mate)} switch`);
        else if (cancel !== undefined) ask({ kind: 'cancel_sub', off: pid }, `${surname(pid)} stays on`);
        d.close();
      });
      d.addEventListener('close', () => { d.remove(); main.querySelector(`[data-player="${CSS.escape(pid)}"]`)?.focus({ preventScroll: true }); });
      document.body.append(d); d.showModal();
    }

    // ---------- the host's own buttons ----------
    function paintHost() {
      const st = state.status, codes = [info.home, info.away], who = i => (state.own === i ? 'you' : state.managers[i] ? esc(state.managers[i]) : 'the computer');
      const btn = (attr, label, main2 = false) => `<button type="button" class="lv-btn${main2 ? ' main' : ''}" ${attr}>${label}</button>`;
      const html = `${st === 'lobby' ? btn('data-do="start"', 'Kick off', true) : st === 'half_time' ? btn('data-do="start"', 'Start the second half', true)
        : st === 'play' ? btn('data-do="pause"', state.paused ? 'Resume' : 'Pause') : btn('data-do="file"', 'Download the match file', true)}${st === 'full_time' ? '' : btn('data-do="link"', 'Copy the link')}${
        st === 'full_time' ? '' : [0, 1].filter(i => !state.managers[i] && state.own !== i).map(i => btn(`data-run="${i}"`, `Run ${esc(codes[i])} yourself`)).join('')}`;
      put(main.querySelector('.lv-here'), `<b>${esc(codes[0])}</b> is run by ${who(0)}, <b>${esc(codes[1])}</b> by ${who(1)}.`);
      put(main.querySelector('.lv-buttons'), html);
    }
    async function onHost(e) {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.run) host.run(Number(b.dataset.run));
      else if (b.dataset.do === 'start') host.start();
      else if (b.dataset.do === 'pause') host.pause(!state.paused);
      else if (b.dataset.do === 'link') {
        const url = new URL(location.pathname, location.href); url.searchParams.set('room', room);
        try { await navigator.clipboard.writeText(url.href); say('Link copied. Managers sign in first, then open it.'); } catch { say(url.href); }
      } else if (b.dataset.do === 'file') {
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([await host.download()], { type: 'application/json' }));
        a.download = `live-${info.home}-${info.away}.json`.toLowerCase(); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      }
    }

    if (host) { heard('sync', { room: host.info, state: host.state, events: host.events }); return { heard, failed }; }
    net = await connect(room, { local, onMessage: heard, onStatus: ok => { if (ok) hello(true); } });
    if (local) hello(true);
    setInterval(() => hello(!info || Date.now() - lastHeard > 8000), 10000);
    setTimeout(() => { if (!info) main.querySelector('.quiet').textContent = 'Nobody is playing this match right now. Keep this page open and it joins as soon as the office opens it.'; }, 6000);
    return { heard, failed };
  }
}
