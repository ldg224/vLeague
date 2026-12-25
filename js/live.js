// The live match trial (live.html, 21 Dec 2026; the banner on the Overview, js/live-banner.js, leads here). A manager plays Claude FC (js/claude-fc.js) or
// opens a private room and plays whoever joins; the office can also open a match between any two clubs. Both sides change tactics, formation, player
// instructions and substitutions while the match is being played. Anyone else signed in who has the link watches. Nothing counts for the league; how the
// match went and the managers' feedback are kept (js/live-record.js), and the office sees them here.
// The match is laid out as the match page (js/match.js) and uses its parts: the header, the viewer's card, Facts, Lineup and Stats. Beside them is the
// manager's own card: his team on a pitch and his tactics. js/live-room.js runs the room, js/live-play.js draws the pitch, js/viewer/live-broadcast.js the broadcast view, js/sim/hcl_sim/live.py plays it.
//   live.html            play Claude FC, open or join a room (and, for the office, any two clubs and how the trials went)
//   live.html?room=abc   the match
// On localhost only: ?preview&mine=TUR&office (js/shell.js), which keeps the room inside this browser; add &net to use the real channel.
import { plink } from './player-link.js';
import { enterPlace, styleCards } from './shell.js';
import { esc, safeColour, crestUrl, clubs } from './member.js';
import { icon } from './icons.js';
import { enableSelectMenus } from './select-menu.js';
import { onColour, barPair, accentFor, isHex } from './club-colour.js';
import { TACTICS, STEPS, PRESETS, POS_ORDER, FORMATIONS, spotsOf } from './pitch.js';
import { connect, Host, newRoom, unpackPlay } from './live-room.js';
import { LivePitch, clockText } from './live-play.js';
import { paint as put, quietly } from './paint.js';
import { withClaudeFC, CLAUDE_FC, GAME_PLANS } from './claude-fc.js';
import { sendFeedback, trials } from './live-record.js';
import { factsView } from './match-facts.js';
import { statsView } from './match-stats.js';
import { shotMapCard, shotMapClick } from './match-shotmap.js';
import { playedCard } from './match-played.js';
import { shirts, faceOf, nameTag, PITCH_V } from './match-lineup.js';
import { goalMark, redBallMark, assistMark, cardMark, subMark } from './match-marks.js';
import { loadKits, matchKits } from './kits-data.js';

const SUBS = 5;   // KEEP IN STEP with MAX_SUBS in js/sim/hcl_sim/live.py
const SHAPES = [['Four at the back', ['4-3-3', '4-4-2', '4-2-3-1', '4-1-4-1', '4-4-1-1', '4-2-4']], ['Three at the back', ['3-5-2', '3-4-3']], ['Five at the back', ['5-3-2', '5-4-1']]];
const TOLD = [['', 'No instruction', 'Plays his position'], ['forward', 'Get forward', 'Stands further up when you have the ball'],
  ['back', 'Stay back', 'Holds his place when you have the ball'], ['careful', 'Go in softer', 'Fewer fouls and cards, but fewer tackles']];
const PACES = [10, 15, 20, 30, 45];
const RATED = ['Bad', 'Poor', 'OK', 'Good', 'Great'];
const BACK = ['GK', 'LB', 'LWB', 'LCB', 'CB', 'RCB', 'RB', 'RWB'];
const VIEW = 'vleague-live-view';   // Broadcast or Tactical, as last picked on this device
const keptView = () => { try { return localStorage.getItem(VIEW); } catch { return null; } };
const keepView = v => { try { localStorage.setItem(VIEW, v); } catch { /* private window: it just isn't kept */ } };
const rank = p => (BACK.indexOf(p.slot) + 1 || (/ST|W$/.test(p.slot) ? 30 : /AM/.test(p.slot) ? 20 : 10));   // goalkeeper first, forwards last

const q = new URLSearchParams(location.search);
const ctx = await enterPlace('live');
if (ctx) start(ctx).catch(e => { console.error(e); document.getElementById('main').innerHTML = `<p class="quiet">${esc(e.message)}</p>`; });

async function start({ me, club, season, main }) {
  main.removeAttribute('aria-busy');
  if (!season) throw new Error('The league data didn’t load. Refresh the page to try again.');
  const local = me.user.id === 'preview' && !q.has('net');
  const office = me.profile?.role === 'office';
  const rows = await clubs().catch(() => []), clubRow = code => rows.find(c => c.code === code);
  const crestOf = Object.fromEntries(rows.map(c => [c.code, c.crest_path]));
  const demo = me.user.id === 'preview';
  const player = new Map(season.players.map(p => [String(p.id), p]));
  const extra = [{ code: CLAUDE_FC, name: 'Claude FC', colour: '#d97757' }];   // clubs that aren't in the league
  const team = code => [...season.teams, ...extra].find(t => t.code === code) || { code, name: code, colour: '#1565c0' };
  const name = id => player.get(String(id))?.name || 'Unknown player';
  const real = new Set(season.players.map(p => String(p.id))), linked = id => (real.has(String(id)) ? plink(id, esc(name(id))) : esc(name(id)));   // Claude FC's players have no stats to open
  const surname = id => { const w = name(id).trim().split(/\s+/); return w.length > 1 ? w.slice(1).join(' ') : w[0]; };
  const crest = (code, size) => {
    const c = safeColour(team(code).colour), path = crestOf[code];
    return `<span class="crest${path ? '' : ' none'}" style="--s:${size}px;--c:${c};--on:${onColour(c)}">${path ? `<img src="${esc(crestUrl(path))}" alt="">` : `<i>${esc(code)}</i>`}</span>`;
  };

  const linkTo = room => { const url = new URL(location.pathname, location.href); url.searchParams.set('room', room); return url.href; };
  const copyLink = room => navigator.clipboard.writeText(linkTo(room)).then(() => true, () => false);

  enableSelectMenus(main);
  if (q.get('room')) { await match(q.get('room').toLowerCase(), null); return; }
  const canPlay = Boolean(club?.code) && season.teams.some(t => t.code === club.code && !t.withdrawn);
  if (!canPlay && !office) {
    main.innerHTML = '<section class="lg-card"><div class="lg-card-head"><h2>Live matches</h2></div><p class="quiet">Only managers can play a live match. To watch one, open the link a manager sends you.</p></section>';
    return;
  }
  menu();

  // ---------- picking a match ----------
  function menu(error = '') {
    const teams = season.teams.filter(t => !t.withdrawn);
    const opts = pick => teams.map(t => `<option value="${esc(t.code)}"${t.code === pick ? ' selected' : ''}>${esc(t.name)}</option>`).join('');
    const length = '<label>Length<select name="minutes">' + PACES.map(v => `<option value="${v}"${v === 20 ? ' selected' : ''}>${v} minutes</option>`).join('') + '</select></label>';
    const mine = canPlay ? club.code : teams[0]?.code, other = teams.find(t => t.code !== mine)?.code;
    main.innerHTML = `<div class="lv-menu">${canPlay ? `<section class="lg-card lv-setup"><div class="lg-card-head"><h2>Play a live match</h2></div>
        <p class="lv-note">Run ${esc(club.name)} while the match is played: change tactics, give players instructions and make up to ${SUBS} substitutions. It’s a trial, so nothing counts for the league. We keep how the match went to improve it.</p>
        <div class="lv-fields one">${length}</div>
        <ul class="lv-ways">
          <li>${crest(CLAUDE_FC, 40)}<div><b>Claude FC</b><small>Run by the computer, with players at your squad’s level</small></div><button type="button" class="lv-btn main" data-way="bot">Play Claude FC</button></li>
          <li><span class="lv-ico">${icon('lock')}</span><div><b>Private room</b><small>Send another manager the code or link. You play whoever joins.</small></div><button type="button" class="lv-btn main" data-way="room">Create a room</button></li>
          <li><span class="lv-ico">${icon('arrow-right')}</span><div><b>Join a room</b><small>With the code a manager sent you</small></div><form class="lv-join"><input name="code" aria-label="Room code" placeholder="Code" maxlength="8" autocomplete="off" autocapitalize="none" spellcheck="false" required><button type="submit" class="lv-btn">Join</button></form></li>
        </ul>
        <p class="lv-note lv-keep">The match is played on this device. Keep this page open and on screen until full time.</p>
        <p class="lv-err" role="alert">${esc(error)}</p></section>` : ''}
      ${office ? `<section class="lg-card lv-setup"><div class="lg-card-head"><h2>Open a match for two clubs</h2></div>
        <form class="lv-any"><div class="lv-fields"><label>Home<select name="home">${opts(mine)}</select></label><label>Away<select name="away">${opts(other)}</select></label>${length}</div>
        <p class="lv-err" role="alert">${canPlay ? '' : esc(error)}</p><button class="lv-btn main" type="submit">Open the match</button></form></section>
        <section class="lg-card lv-setup"><div class="lg-card-head"><h2>How the trials went</h2></div><div class="lv-went"><p class="quiet">Loading…</p></div></section>` : ''}</div>`;
    const minutes = () => Number(main.querySelector('.lv-fields.one [name="minutes"]').value);
    main.querySelector('[data-way="bot"]')?.addEventListener('click', e => playBot(minutes(), e.currentTarget));
    main.querySelector('[data-way="room"]')?.addEventListener('click', () => openRoom(minutes()));
    main.querySelector('.lv-join')?.addEventListener('submit', e => {
      e.preventDefault();
      const code = String(new FormData(e.target).get('code')).trim().toLowerCase();
      if (code) { const u = new URL(location.href); u.searchParams.set('room', code); location.href = u.href; }
    });
    main.querySelector('.lv-any')?.addEventListener('submit', e => {
      e.preventDefault();
      const f = new FormData(e.target), home = f.get('home'), away = f.get('away'), err = e.target.querySelector('.lv-err');
      if (home === away) { err.textContent = 'Pick two different clubs.'; return; }
      begin({ kind: 'office', season, home, away, minutes: Number(f.get('minutes')) }, e.submitter);
    });
    if (office) went();
  }

  // Opens a match whose two sides are known. `plan` is how Claude FC sets up.
  async function begin(options, button, plan = null, host = newHost(options)) {
    if (button) { button.disabled = true; button.textContent = 'Loading the match…'; }
    const early = [];
    let page = null;
    host.onMessage = (t, b) => (page ? page.heard(t, b) : early.push([t, b]));
    host.onFail = m => page?.failed(m);
    if ([options.home, options.away].includes(club?.code)) host.own = [options.home, options.away].indexOf(club.code);
    try { await host.open(options.away); } catch (x) { host.close(); menu(x.message); return; }
    if (plan) { host.command(1, { kind: 'formation', value: plan.formation }); host.command(1, { kind: 'tactics', values: plan.tactics }); }
    addEventListener('beforeunload', ev => { if (host.state?.status !== 'full_time') ev.preventDefault(); });
    const awake = () => { if (!document.hidden) navigator.wakeLock?.request('screen').catch(() => {}); };   // the screen stays on; the browser drops this each time the page is hidden
    awake(); document.addEventListener('visibilitychange', awake);
    page = await match(host.room, host);
    early.forEach(([t, b]) => page.heard(t, b));
    host.whoIsHere();
  }
  const newHost = options => new Host({ room: newRoom(), club: club?.code, local, demo, ...options });

  function playBot(minutes, button) {
    const both = withClaudeFC(season, club.code);
    for (const p of both.players) player.set(String(p.id), p);
    begin({ kind: 'bot', season: both, home: club.code, away: CLAUDE_FC, minutes }, button, GAME_PLANS[Math.floor(Math.random() * GAME_PLANS.length)]);
  }

  // A private room: wait for another club's manager, then open the match against them.
  function openRoom(minutes) {
    const options = { kind: 'room', season, home: club.code, minutes }, host = newHost(options);
    main.innerHTML = `<section class="lg-card lv-setup lv-wait"><div class="lg-card-head"><h2>Your private room</h2></div>
      <p>Send this code or the link to another manager.</p><p class="lv-code">${host.room}</p>
      <div class="lv-buttons"><button type="button" class="lv-btn main" data-copy>Copy the link</button><button type="button" class="lv-btn" data-close>Close the room</button></div>
      <p class="lv-note lv-status" role="status">Waiting for a manager to join. Keep this page open.</p></section>`;
    const status = main.querySelector('.lv-status');
    main.querySelector('[data-copy]').addEventListener('click', async () => { status.textContent = await copyLink(host.room) ? 'Link copied. The other manager signs in first, then opens it.' : linkTo(host.room); });
    main.querySelector('[data-close]').addEventListener('click', () => { host.close(); menu(); });
    host.connected.catch(() => { status.textContent = 'The room didn’t open. Check your connection and try again.'; });
    host.onJoin = guest => {
      host.onJoin = null;
      status.textContent = `${guest.name} (${team(guest.club).name}) has joined. Loading the match…`;
      begin({ ...options, away: guest.club }, null, null, host).then(() => { if (host.state) host.heard('hello', { ...guest, fresh: true }); });
    };
  }

  // The office's view of every trial so far.
  async function went() {
    const el = main.querySelector('.lv-went');
    let list;
    try { list = demo ? window.liveTrials || [] : await trials(); } catch (x) { el.innerHTML = `<p class="quiet">${esc(x.message)}</p>`; return; }
    if (!list.length) { el.innerHTML = '<p class="quiet">No trial matches yet. Each one is listed here with the managers’ feedback.</p>'; return; }
    const called = c => (c === CLAUDE_FC ? 'Claude FC' : team(c).name), said = list.flatMap(t => t.feedback), n = v => said.filter(f => f.league === v).length;
    const done = t => (t.status === 'full_time' ? 'Finished' : t.status === 'failed' ? 'Stopped by an error' : Date.now() - new Date(t.updated_at) < 180000 ? 'Being played' : 'Left early');
    const when = t => new Date(t.started_at).toLocaleString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
    el.innerHTML = `<p class="lv-sum">${list.length} match${list.length === 1 ? '' : 'es'}, ${list.filter(t => t.status === 'full_time').length} finished.${said.length ? ` Average rating ${(said.reduce((a, f) => a + f.rating, 0) / said.length).toFixed(1)} out of 5. Live league matches: ${n('yes')} yes, ${n('unsure')} not sure, ${n('no')} no.` : ''}</p>
      <ul class="lv-feed lv-trials">${list.map(t => `<li><div><b>${esc(called(t.home))} ${t.home_score}-${t.away_score} ${esc(called(t.away))}</b><small>${when(t)}, ${t.minutes} minutes. ${done(t)}. ${(t.summary?.changes || []).length} changes made.</small>
        ${t.feedback.map(f => `<p><b>${esc(f.club)}</b> ${RATED[f.rating - 1]}, league matches: ${({ yes: 'yes', no: 'no', unsure: 'not sure' })[f.league]}${f.comment ? `. “${esc(f.comment)}”` : ''}</p>`).join('')}</div></li>`).join('')}</ul>`;
  }

  // ---------- the match ----------
  async function match(room, host) {
    let info = null, state = null, view = null, events = [], tab = '', part = 'xi', net = null, side = -1, lastHeard = 0, refNo = 0, ended = false, answered = false, drawnFor = '', beating = 0, tv = null, recent = [], L = { kits: {} }, worn = {};
    const play = new Map(), shotMap = { sel: null, period: 'all' }, wide = matchMedia('(min-width: 992px)'), $ = q => main.querySelector(q);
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

    // Everything that has happened, for Facts and Stats. A shot comes twice: as it is hit, then with how it ended.
    const keep = list => { for (const e of list || []) play.set(e.id, { ...play.get(e.id), ...e }); };
    const mySide = () => { side = host ? (state.own ?? -1) : [info.home, info.away].indexOf(club?.code); };

    function heard(type, body) {
      lastHeard = Date.now();
      if (type === 'sync') { info = body.room; events = [...body.events]; state = body.state; keep(unpackPlay(body.near, info.home, info.away)); keep(events); mySide(); if (!view) draw(); tv?.told(events); }
      else if (type === 'refused') { if (body.id === id) { main.innerHTML = `<section class="lg-card"><p class="quiet">${esc(body.message)}</p><p><a class="lv-btn lv-link" href="live.html">Back to live matches</a></p></section>`; clearInterval(beating); net.close(); } return; }
      else if (!info) return;
      else if (type === 'state') state = body.state;
      else if (type === 'news') {
        view.add(body.frames);
        if (body.periods?.length) state.periods = body.periods;
        recent.push(body); if (recent.length > 80) recent.shift();   // the last 40 seconds, for a broadcast view opened part-way
        tv?.add(body); tv?.told(body.events);
        keep(body.play); keep(body.events);
        const had = new Set(events.map(e => e.id));
        events.push(...body.events.filter(e => !had.has(e.id)));
        if (body.count > events.length && !host) hello(true);   // missed something: ask for all of it
        return;
      } else if (type === 'answer') { if (waiting.has(body.ref)) { waiting.get(body.ref)(body.message); waiting.delete(body.ref); answered = true; } return; }
      else return;
      mySide();
      tv?.set(state);
      view.set(state);
      // The state right after this person's own change shows it at once; every other one waits while they are pressing or choosing (js/paint.js).
      if (answered || type === 'sync') { answered = false; paint(); } else quietly(paint);
    }
    const failed = m => { ended = true; if (view) paint(); say(`The match stopped: ${m}`, true); askFeedback(); };

    // The page's frame is drawn once; paint() fills in what changes.
    function draw() {
      const H = team(info.home), A = team(info.away), colours = barPair({ club: safeColour(H.colour) }, { club: safeColour(A.colour) });
      document.title = `${H.code} v ${A.code} live | vLeague`;
      main.innerHTML = `<div class="mh lv" id="mh"><div id="mh-head"></div><div class="lv-after"></div>
        <div class="lv-cols"><div class="lv-left"><div id="mh-player"><section class="mp mp-live" aria-label="The match">
          <div class="mp-head"><h2 class="card-title mp-title"><span class="lv-title">Live match</span><span class="lv-pill"></span></h2>
            <div class="mp-tabs" role="group" aria-label="View"><button type="button" data-view="broadcast">Broadcast</button><button type="button" data-view="tactical">Tactical</button></div></div>
          <div class="mp-screen lv-screen"><div class="mp-stage"><canvas class="lv-pitch" role="img" aria-label="The match from above"></canvas><div class="lv-tv" role="img" aria-label="The match as a broadcast" hidden></div>
              <p class="lv-load" role="status" hidden>Loading the broadcast…</p><div class="lv-go"></div></div>
            <div class="mp-controls"><div class="lv-host"></div><span class="replay-clock lv-clock"></span><button type="button" class="ctl lv-full" aria-label="Full screen">${icon('maximize')}</button></div></div>
          <p class="lv-last" aria-live="polite"></p></section></div>
          <div class="lv-main"></div></div>
          <aside class="lv-side"></aside></div>
        <p class="lv-toast" role="status"></p></div>`;
      document.documentElement.classList.add('mp-watching');   // the page's drifting background holds still, as on the match page
      view = new LivePitch($('.lv-pitch'), { colours, number: x => player.get(String(x))?.number, name: surname, onTime: clock });
      view.start();
      $('#mh-player').addEventListener('click', onPlayer);
      $('#mh-player').addEventListener('change', e => { if (e.target.name === 'pace') { answered = true; host.pace(Number(e.target.value)); } });
      watch(keptView() || (side < 0 && !host ? 'broadcast' : 'tactical'));   // someone running a side starts on the view that shows both shapes
      $('.lv-side').addEventListener('click', onPanel);
      $('.lv-main').addEventListener('click', e => { if (shotMapClick(e.target, shotMap)) paintMain(); });
      $('.lv-main').addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[data-sm-shot]')) { e.preventDefault(); if (shotMapClick(e.target, shotMap)) paintMain(); } });
      tab = location.hash.slice(1);
      addEventListener('hashchange', () => { tab = location.hash.slice(1); paint(); });
      wide.addEventListener('change', () => paint());
      screenEvents();
      dress();
    }
    // What each side wears (the same shirts as the broadcast view): on the faces, and as the colours of the header.
    async function dress() {
      const fx = { home: info.home, away: info.away }, colours = { [fx.home]: safeColour(team(fx.home).colour), [fx.away]: safeColour(team(fx.away).colour) };
      try {
        const wear = matchKits(await loadKits(), fx.home, fx.away, colours);
        worn = { [fx.home]: wear.home.field?.main, [fx.away]: wear.away.field?.main };
        L = { kits: await shirts(fx, wear, colours) };
        paint();
      } catch (e) { console.error(e); }   // the club colours stay
    }
    const accent = (code, c = team(code).colour) => accentFor(safeColour(c), document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');

    // Broadcast or tactical: two pictures of the same moment. The broadcast view is loaded the first time it is asked for.
    let wanted = '';
    async function watch(v) {
      wanted = v;
      const show = () => {
        const on = wanted === 'broadcast' && tv;
        main.querySelectorAll('.mp-tabs button').forEach(b => { b.setAttribute('aria-pressed', b.dataset.view === wanted); });
        $('.lv-pitch').hidden = Boolean(on); $('.lv-tv').hidden = !on; $('.lv-load').hidden = wanted !== 'broadcast' || Boolean(tv);
        view.tv = on || null;
        view.size();
      };
      show();
      if (v !== 'broadcast' || tv || watch.loading) return;
      watch.loading = true;
      try {
        const { liveBroadcast } = await import('./viewer/live-broadcast.js');
        const made = await liveBroadcast({ season, players: player, teams: [team(info.home), team(info.away)], state });
        for (const b of recent) made.add(b);
        made.told(events); made.set(state);
        document.addEventListener('visibilitychange', () => { if (!document.hidden) made.refresh(); });
        $('.lv-tv').append(made.cv);
        tv = made;
      } catch (e) { console.error(e); wanted = 'tactical'; say('The broadcast view didn’t load. Showing the tactical view.', true); }
      watch.loading = false;
      show();
    }
    // The picture and its controls fill the screen, as in the match page's viewer (css/viewer.css .mp-fs). Safari on an iPhone has no full screen for a
    // page's own picture: it covers the page instead.
    const cover = on => {
      $('.lv-screen').classList.toggle('mp-fs', on); document.body.classList.toggle('mp-fs-open', on);
      $('.lv-full').innerHTML = icon(on ? 'minimize' : 'maximize'); $('.lv-full').setAttribute('aria-label', on ? 'Exit full screen' : 'Full screen');
      view.size();
    };
    function fullScreen() {
      const el = $('.lv-screen');
      if (document.fullscreenElement) document.exitFullscreen();
      else if (el.classList.contains('mp-fs')) cover(false);
      else if (!el.requestFullscreen) cover(true);
      else el.requestFullscreen().then(() => screen.orientation?.lock?.('landscape')?.catch(() => {}), () => cover(true));
    }
    function screenEvents() {
      const el = $('.lv-screen');
      let idle = 0;
      const wake = () => { el.classList.remove('mp-idle'); clearTimeout(idle); idle = setTimeout(() => el.classList.toggle('mp-idle', state.status === 'play' && !state.paused), 3000); };
      document.addEventListener('fullscreenchange', () => { cover(document.fullscreenElement === el); wake(); });
      for (const t of ['pointermove', 'pointerdown', 'keydown']) el.addEventListener(t, wake);
      addEventListener('keydown', e => { if (e.key === 'Escape' && !document.fullscreenElement && el.classList.contains('mp-fs')) cover(false); });
    }

    // The score and the list follow the pitch, which runs a second or so behind, so a goal is never told before it is seen.
    const shown = () => (state.status !== 'play' && view.newest - view.t < 1 ? events : events.filter(e => e.t <= view.t));
    let clockIs = 'Not started';
    function clock(t) {
      if (!state) return;
      const st = state.status, there = view.newest - t < 1;
      const lost = !host && !ended && st === 'play' && !state.paused && Date.now() - lastHeard > 8000;
      clockIs = ended ? 'Stopped' : lost ? 'Waiting for the match…' : st === 'lobby' ? 'Not started' : st === 'half_time' && there ? 'Half-time' : st === 'full_time' && there ? 'Full time'
        : `${state.paused ? 'Paused, ' : ''}${clockText(state.periods, t)}`;
      if (st === 'full_time' && there) askFeedback();
      main.querySelectorAll('.lv-clock').forEach(el => { if (el.textContent !== clockIs) el.textContent = clockIs; });
      const seen = shown(), key = `${seen.length}-${seen[seen.length - 1]?.id}`;
      if (key === drawnFor) return;
      drawnFor = key;
      paintHead();
      $('.lv-last').innerHTML = [...seen].reverse().map(words).find(Boolean) || '';
      quietly(paintMain);
    }

    // After full time: what the managers thought (live_feedback). Drawn once; people who only watched aren't asked.
    let asked = false;
    function askFeedback() {
      if (asked || !info) return;
      asked = true;
      const el = main.querySelector('.lv-after'), again = '<a class="lv-btn lv-link" href="live.html">Play another match</a>';
      if (side < 0 || !club?.code) { el.innerHTML = `<section class="lg-card lv-fb"><p>${again}</p></section>`; return; }
      const pick = (field, list) => `<div class="lv-pick">${list.map(([v, l]) => `<label><input type="radio" name="${field}" value="${v}" required><span>${l}</span></label>`).join('')}</div>`;
      el.innerHTML = `<section class="lg-card lv-fb"><div class="lg-card-head"><h2>How was it?</h2></div><form>
        <fieldset><legend>Managing live</legend>${pick('rating', RATED.map((l, i) => [i + 1, l]))}</fieldset>
        <fieldset><legend>Should league matches be played like this?</legend>${pick('league', [['yes', 'Yes'], ['unsure', 'Not sure'], ['no', 'No']])}</fieldset>
        <label class="lv-say">What would you change? <small>(optional)</small><textarea name="comment" rows="3" maxlength="1000"></textarea></label>
        <p class="lv-err" role="alert"></p><div class="lv-buttons"><button type="submit" class="lv-btn main">Send feedback</button>${again}</div></form></section>`;
      const form = el.querySelector('form'), btn = form.querySelector('[type="submit"]');
      form.addEventListener('submit', async e => {
        e.preventDefault(); btn.disabled = true;
        const f = new FormData(form), answer = { rating: Number(f.get('rating')), league: f.get('league'), comment: String(f.get('comment')).trim() };
        try {
          if (demo) window.liveFeedback = answer; else { if (host) await host.rec.busy; await sendFeedback(info.trial, answer); }
          el.innerHTML = `<section class="lg-card lv-fb"><p role="status"><b>Thanks, your feedback is in.</b></p><p>${again}</p></section>`;
        } catch (x) { form.querySelector('.lv-err').textContent = x.message; btn.disabled = false; }
      });
      el.scrollIntoView({ block: 'nearest' });
    }

    // One event as a line of text, or '' for the ones that aren't told.
    function words(e) {
      const text = e.type === 'goal' ? `Goal! ${linked(e.scorer)}${e.own_goal ? ' (own goal)' : e.assist ? `, assisted by ${linked(e.assist)}` : ''}`
        : e.type === 'card' ? `${e.card === 'yellow' ? 'Yellow card' : e.card === 'red' ? 'Red card' : 'Second yellow, sent off'}: ${linked(e.player)}`
          : e.type === 'substitution' ? `${linked(e.player)} on for ${linked(e.off)}`
            : e.type === 'shot' ? `${linked(e.player)}’s shot ${({ saved: 'is saved', blocked: 'is blocked', woodwork: 'hits the woodwork' })[e.outcome] || 'goes wide'}`
              : e.type === 'corner' ? 'Corner' : e.type === 'penalty' ? `Penalty, taken by ${linked(e.player)}` : e.type === 'offside' ? `Offside: ${linked(e.player)}`
                : e.type === 'added_time' ? `${e.minutes} added minute${e.minutes === 1 ? '' : 's'}` : e.type === 'period_end' ? (e.period === 1 ? 'Half-time' : 'Full time') : '';
      return text && `<span class="lv-min">${esc(e.minute)}'</span><span>${e.team ? `<b>${esc(e.team)}</b> ` : ''}${text}</span>`;
    }

    // ---------- the match page's parts ----------
    // The tabs. A manager's own card is always beside the match on a wide screen, so it is a tab only on a narrow one.
    const tabs = () => [...(side >= 0 && !wide.matches ? [['team', 'My team']] : []), ['facts', 'Facts'], ['lineup', 'Lineup'], ['stats', 'Stats']];
    const tabNow = () => { const list = tabs(); return list.some(t => t[0] === tab) ? tab : list[0][0]; };

    function paint() { paintHead(); paintPlayer(); paintMain(); paintSide(); }

    function headHtml() {
      const seen = shown(), cur = tabNow(), codes = [info.home, info.away], goals = seen.filter(e => e.type === 'goal'), live = state.status === 'play' && !state.paused && !ended;
      const reds = codes.map(c => seen.filter(e => e.type === 'card' && e.card !== 'yellow' && e.team === c).length);
      const mark = n => (n ? `<span class="mh-reds" role="img" aria-label="${n === 1 ? 'Sent off' : `${n} sent off`}">${'<i></i>'.repeat(Math.min(n, 3))}</span>` : '<span></span>');
      const by = i => (state.own === i ? me.profile?.display_name || clubRow(codes[i])?.manager_name || 'You' : state.managers?.[i] || 'Run by the computer');
      const full = t => `<span class="mh-full">${esc(t.name)}</span>`;
      const clubHtml = (code, i, cls) => `<div class="mh-team ${cls}"><span class="mh-nm"><b class="mh-name">${full(team(code))}<span class="mh-short">${esc(clubRow(code)?.short_name || team(code).name)}</span></b><small class="mh-mgr">${esc(by(i))}</small></span><span class="mh-badge">${crest(code, 88)}</span></div>`;
      const ghost = (code, cls) => `<span class="mh-ghost ${cls}" aria-hidden="true"><b class="mh-full">${esc(team(code).name)}</b><b class="mh-code">${esc(code)}</b></span>`;
      const lines = code => {
        const by = new Map();
        for (const g of goals.filter(e => e.team === code)) (by.get(g.scorer) || by.set(g.scorer, []).get(g.scorer)).push(`${g.minute}′${g.own_goal ? ' (og)' : play.get(g.shot)?.subtype === 'penalty' ? ' (p)' : ''}`);
        return [...by].map(([id, mins]) => `<li>${linked(id)} <small>${esc(mins.join(', '))}</small></li>`).join('');
      };
      const sentOff = seen.filter(e => e.type === 'card' && e.card !== 'yellow');
      const off = code => sentOff.filter(e => e.team === code).map(e => `<li class="is-red"><i class="mh-rc" role="img" aria-label="Red card"></i>${linked(e.player)} <small>${esc(e.minute)}′</small></li>`).join('');   // S-62, as on the match page (js/match.js)
      const ground = clubRow(info.home)?.stadium;
      return `<section class="lg-card mh-head" data-silk="live-head" aria-label="Match"><div class="mh-band">
          <p class="mh-round">Friendly</p><p class="mh-info"><span>${icon('clock')}${Math.round(90 / state.speed)} minute match</span>${ground ? `<span>${icon('map-pin')}${esc(ground)}</span>` : ''}</p>
          <div class="mh-teams">${ghost(info.home, 'is-home')}${ghost(info.away, 'is-away')}${clubHtml(info.home, 0, 'is-home')}
            <div class="mh-mid">${reds[0] || reds[1] ? `<span class="mh-redrow">${reds.map(mark).join('')}</span>` : ''}<strong class="mh-score lv-goals">${codes.map(c => `<b>${goals.filter(e => e.team === c).length}</b>`).join('<i>–</i>')}</strong>
              <span class="mh-sub lv-clock${live ? ' is-live' : ''}"></span></div>${clubHtml(info.away, 1, 'is-away')}</div>
          ${goals.length || sentOff.length ? `<div class="mh-scorers"><ul class="is-home">${lines(info.home)}${off(info.home)}</ul><span class="mh-ball">${goals.length ? goalMark() : ''}</span><ul class="is-away">${lines(info.away)}${off(info.away)}</ul></div>` : ''}</div>
        <nav class="mh-tabs" aria-label="Match">${tabs().map(([k, l]) => `<a href="#${k}"${k === cur ? ' aria-current="page"' : ''}>${l}</a>`).join('')}</nav></section>`;
    }
    function paintHead() {
      const el = $('#mh-head'), page = $('#mh');
      page.style.setProperty('--ha', accent(info.home)); page.style.setProperty('--aa', accent(info.away));
      for (const [k, c] of [['--ha', info.home], ['--aa', info.away]]) if (isHex(worn[c])) el.style.setProperty(k, accent(c, worn[c]));
      if (put(el, headHtml())) { el.querySelector('.mh-sub').textContent = clockIs; styleCards(); }
    }

    // The match so far in the shape of a saved match file, which is what the match page's Facts and Stats read.
    function fileNow() {
      const until = state.status !== 'play' && view.newest - view.t < 1 ? Infinity : view.t, p = state.periods.map(x => ({ ...x }));
      p[0].end_t ??= Math.max(p[0].start_t + 2700, view.t);   // the chart is a whole match wide from the start
      if (!p[1]) p.push({ period: 2, start_t: p[0].end_t, home_attacks: p[0].home_attacks === 'left' ? 'right' : 'left' });
      p[1].end_t ??= Math.max(p[1].start_t + 2760, view.t);
      return { events: [...play.values()].filter(e => e.t <= until).sort((a, b) => a.t - b.t || a.id - b.id || 0), periods: p, stats: { teams: { home: state.stats[0], away: state.stats[1] } }, byId: Object.fromEntries(player) };
    }
    const matchCtx = () => ({ team, club: code => clubRow(code) || team(code), crest: (t, px) => crest(t.code, px), accent: code => accent(code), players: [...player.values()], horizon: Math.max(view.t, 1), live: false });
    const wait = text => `<section class="lg-card mh-soon"><p class="empty">${text}</p></section>`;

    function lineupHtml() {
      const seen = shown(), out = {}, cards = seen.filter(e => e.type === 'card'), goals = seen.filter(e => e.type === 'goal');
      const n = (list, key, id) => list.filter(e => String(e[key]) === id).length;
      for (const s of state.sides) {
        const free = Object.keys(FORMATIONS[s.formation]).filter(x => !s.players.some(p => p.on && p.slot === x));   // a player sent off keeps a place on the pitch, with his card
        for (const p of s.players) out[p.id] = { team: s.code, name: name(p.id), slot: p.on ? p.slot : free.shift(), r: p.r ?? null, yc: n(cards.filter(e => e.card === 'yellow'), 'player', p.id), rc: n(cards.filter(e => e.card !== 'yellow'), 'player', p.id),
          g: n(goals.filter(e => !e.own_goal), 'scorer', p.id), og: n(goals.filter(e => e.own_goal), 'scorer', p.id), a: n(goals, 'assist', p.id) };
      }
      const fx = { id: 'live', home: info.home, away: info.away, result: { players: out, cards } };
      return playedCard(fx, L, { ...matchCtx(), season: { ...season, fixtures: [], players: [...player.values()] }, code: fx, stats: new Map(), view: 'rating', live: state.status !== 'full_time' });
    }

    const EVENTS = '<section class="lg-card ev"';   // where the Events card starts in factsView()
    function paintMain() {
      const cur = tabNow(), el = $('.lv-main'), aside = $('.lv-side'), fx = { home: info.home, away: info.away };
      el.hidden = cur === 'team';
      aside.hidden = !wide.matches && cur !== (side >= 0 ? 'team' : 'facts');
      const [facts, evs] = state.stats ? factsView(fx, fileNow(), matchCtx()).split(EVENTS) : [wait('The facts and stats fill in once the match kicks off.'), ''];
      const list = evs && EVENTS + evs;
      let html = '';
      if (cur === 'lineup') html = lineupHtml();
      else if (cur === 'stats' && state.stats) { const f = fileNow(), c = matchCtx(); html = shotMapCard(fx, f, c, shotMap) + statsView(fx, f, c); }
      else if (cur !== 'team') html = facts + (side >= 0 && cur === 'facts' ? list : '');
      if (put(el, html)) tidy(el);
      if (side < 0 && put(aside, list || wait('Goals, cards and substitutions are listed here.'))) tidy(aside);   // beside the match for someone watching
    }
    // Claude FC's players have no player page to open; and each card keeps its own silk when it is drawn again (as js/match.js).
    function tidy(el) {
      el.querySelectorAll('[data-pid]').forEach(x => { if (!season.players.some(p => String(p.id) === x.dataset.pid)) ['data-pid', 'role', 'tabindex'].forEach(a => x.removeAttribute(a)); });
      el.querySelectorAll('.lg-card:not([data-silk])').forEach(c => { c.dataset.silk = c.querySelector('h2')?.textContent || c.className; });
      styleCards();
    }

    // ---------- the manager's own card ----------
    function paintSide() {
      const el = $('.lv-side');
      if (side < 0) return;
      const s = state.sides[side];
      if (!el.querySelector('.lv-mine')) {
        el.innerHTML = `<section class="lg-card lv-mine" data-silk="My team" style="--mine:${accent(s.code)}"><header class="lv-mhead">${crest(s.code, 32)}<h2>My team</h2></header><div class="lv-boxes"></div>
          <div class="lv-tabs" role="tablist"><button type="button" role="tab" data-part="xi">Players</button><button type="button" role="tab" data-part="tactics">Tactics</button></div><div class="lv-body"></div></section>`;
        styleCards();
      }
      el.querySelectorAll('[data-part]').forEach(b => b.setAttribute('aria-selected', b.dataset.part === part));
      const on = s.players.filter(p => p.on), energy = Math.round(on.reduce((a, p) => a + p.e, 0) / on.length * 100), left = SUBS - s.subs;
      const box = (ic, value, label, cls = '') => `<li class="${cls}"><span>${icon(ic)}</span><div><b>${value}</b><small>${label}</small></div></li>`;
      const held = document.activeElement?.matches?.('.lv-boxes [data-shape]');
      const drawn = put(el.querySelector('.lv-boxes'), `<ul>${box('arrow-left-right', left, s.pending.length ? `${s.pending.length} waiting` : left === 1 ? 'Sub left' : 'Subs left', left ? '' : 'is-out')}${
        `<li class="is-btn"><button type="button" data-shape aria-haspopup="dialog" aria-label="Formation ${esc(s.formation)}. Change it"><span>${icon('shield')}</span><div><b>${esc(s.formation)}</b><small>Change</small></div></button></li>`}${box('zap', `${energy}%`, 'Energy', energy < 60 ? 'is-low' : energy < 75 ? 'is-mid' : '')}</ul>`);
      if (drawn && held) el.querySelector('.lv-boxes [data-shape]').focus({ preventScroll: true });
      paintBody();
    }
    function paintBody() {
      const body = $('.lv-body'), f = document.activeElement?.closest?.('.lv-body [data-k]')?.dataset.k;
      if (put(body, part === 'tactics' ? tacticsHtml() : teamHtml()) && f) body.querySelector(`[data-k="${CSS.escape(f)}"]`)?.focus({ preventScroll: true });
      if (part !== 'xi') return;
      for (const p of state.sides[side].players) {   // energy and ratings change all the time: set in place, so the faces aren't drawn again
        const b = body.querySelector(`[data-player="${CSS.escape(p.id)}"]`); if (!b) continue;
        const e = Math.round(p.e * 100), bar = b.querySelector('.lv-en'), r = b.querySelector('.ml-r');
        bar.setAttribute('aria-label', `Energy ${e}%`); bar.firstChild.style.width = `${e}%`; bar.firstChild.className = e < 60 ? 'low' : e < 75 ? 'mid' : '';
        r.hidden = !p.r; r.textContent = p.r ? p.r.toFixed(1) : ''; r.className = `ml-r is-${p.r >= 7 ? 'hi' : p.r >= 5 ? 'lo' : 'bad'}`;
      }
    }
    const face = (id, gk) => {
      const k = L.kits[side ? 'away' : 'home'] || {};
      return faceOf(player.get(String(id)), state.sides[side].code, { club: clubRow, team }, k[gk ? 'gkChest' : 'fieldChest'] || k.fieldChest);
    };

    // His players where they stand, attacking up the page.
    function teamHtml() {
      const s = state.sides[side], spots = spotsOf(s.formation, null), going = new Map(s.pending), goals = shown().filter(e => e.type === 'goal');
      const one = p => {
        const n = (key, own) => goals.filter(e => String(e[key]) === p.id && Boolean(e.own_goal) === own).length;
        const at = spots[p.slot] || { x: 50, y: 50 }, g = n('scorer', false), og = n('scorer', true), a = n('assist', false), to = going.get(p.id), told = p.told && TOLD.find(x => x[0] === p.told);
        return `<li class="ml-p" style="--x:${at.x.toFixed(1)};--y:${at.y.toFixed(1)}"><button type="button" data-k="p${p.id}" data-player="${p.id}"><span class="ml-av">${face(p.id, p.gk)}<b class="ml-r" hidden></b>${
          to ? `<span class="lv-mk">${subMark(false)}</span>` : p.y ? `<span class="lv-mk">${cardMark('yellow')}</span>` : ''}${a ? `<span class="ml-m is-a">${assistMark(a)}</span>` : ''}${g || og ? `<span class="ml-m is-g">${g ? goalMark(g) : ''}${og ? redBallMark('Own goal', og) : ''}</span>` : ''}</span>
          <span class="ml-n">${nameTag('', player.get(p.id)?.number, name(p.id))}</span><span class="lv-en" role="img"><i></i></span>${to ? `<small>Off for ${esc(surname(to))}</small>` : told ? `<small>${told[1]}</small>` : ''}</button></li>`;
      };
      return `<div class="lv-pit">${PITCH_V}<ul class="ml-xi">${s.players.filter(p => p.on).sort((x, y) => rank(x) - rank(y)).map(one).join('')}</ul></div>
        <p class="lv-note">${state.status === 'lobby' ? 'Tap a player to change him before kick-off.' : 'Tap a player to sub him or give him an instruction. The bar is his energy.'}</p>`;
    }

    function tacticsHtml() {
      const s = state.sides[side], near = v => STEPS.reduce((b, x) => (Math.abs(x - v) < Math.abs(b - v) ? x : b));
      const same = p => TACTICS.every(t => Math.abs(s.tactics[t.key] - p[t.key]) < .01);
      const step = (t, v, i) => `<button type="button" data-k="${t.key}${i}" data-set="${t.key}" data-v="${v}" aria-pressed="${near(s.tactics[t.key]) === v}" aria-label="${t.label} ${i + 1} of 5"></button>`;
      return `<button type="button" class="lv-shape" data-k="formation" data-shape aria-haspopup="dialog">${mini(s.formation)}<span class="lv-who"><small>Formation</small><b>${esc(s.formation)}</b></span><em>Change</em></button>
        <div class="lv-pills" role="group" aria-label="Ready-made tactics">${Object.entries(PRESETS).map(([n, p]) => `<button type="button" data-k="pre${esc(n)}" data-preset="${esc(n)}" aria-pressed="${same(p)}">${esc(n)}</button>`).join('')}</div>
        ${TACTICS.map(t => `<div class="lv-set"><b>${t.label}</b><div role="group" aria-label="${t.label}">${STEPS.map((v, i) => step(t, v, i)).join('')}</div><p><small>${t.lo}</small><small>${t.hi}</small></p></div>`).join('')}`;
    }

    function onPanel(e) {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.part) { part = b.dataset.part; paintSide(); }
      else if (b.dataset.shape !== undefined) shapes(b.dataset.k ? '.lv-shape' : '.lv-boxes [data-shape]');
      else if (b.dataset.player) choose(b.dataset.player);
      else if (b.dataset.preset) ask({ kind: 'tactics', values: PRESETS[b.dataset.preset] }, `${b.dataset.preset} set`);
      else if (b.dataset.set) ask({ kind: 'tactics', values: { [b.dataset.set]: Number(b.dataset.v) } }, `${TACTICS.find(t => t.key === b.dataset.set).label} changed`);
    }

    // The formations, each drawn as a small pitch. from: the button that opened it, which gets the focus back.
    const mini = f => `<span class="lv-mini" aria-hidden="true">${Object.values(spotsOf(f, null)).map(p => `<i style="left:${p.x}%;bottom:${p.y}%"></i>`).join('')}</span>`;
    function shapes(from) {
      if (state.status === 'full_time') return;
      const now = state.sides[side].formation, known = SHAPES.some(([, list]) => list.includes(now)), d = document.createElement('dialog');
      d.className = 'lv-dialog'; d.setAttribute('aria-label', 'Formation');
      d.innerHTML = `<header><div><h2>Formation</h2><p>Now playing ${esc(now)}</p></div><button type="button" class="lv-x" aria-label="Close">${icon('x')}</button></header>
        <div class="lv-sheet">${(known ? SHAPES : [['Your own', [now]], ...SHAPES]).map(([title, list]) => `<h3>${title}</h3><div class="lv-shapes">${list.map(f =>
    `<button type="button" data-f="${esc(f)}" aria-pressed="${f === now}">${mini(f)}<b>${esc(f)}</b>${icon('check')}</button>`).join('')}</div>`).join('')}
        <p class="lv-note">Each player goes where he fits best. To move one, tap him on the pitch and switch his position.</p></div>`;
      d.addEventListener('click', e => {
        const b = e.target.closest('button');
        if (e.target !== d && !b) return;
        const f = b?.dataset.f;
        if (f && f !== now) { part = 'xi'; paintSide(); ask({ kind: 'formation', value: f }, `Formation changed to ${f}`); }   // his team is shown moving into it
        d.close();
      });
      d.addEventListener('close', () => { d.remove(); (main.querySelector(from) || main.querySelector('.lv-boxes [data-shape]'))?.focus({ preventScroll: true }); });
      document.body.append(d); d.showModal();
      d.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
    }

    // One player: bring someone on for him, give him an instruction, or switch his place with a team-mate.
    function choose(pid) {
      const s = state.sides[side], p = s.players.find(x => x.id === pid), lobby = state.status === 'lobby';
      if (!p?.on || state.status === 'full_time') return;
      const him = player.get(pid), others = s.pending.filter(x => x[0] !== pid), going = s.pending.length > others.length, left = SUBS - s.subs - others.length;
      const pos = x => player.get(x)?.position, fit = x => (pos(x) === him?.position ? -1 : POS_ORDER.indexOf(pos(x))), busy = new Set(others.map(x => x[1]));
      const bench = s.bench.filter(x => (pos(x) === 'GK') === p.gk && !busy.has(x)).sort((a, b) => fit(a) - fit(b));
      const ability = m => `Attack ${m?.offense ?? '-'}, defence ${m?.defense ?? '-'}`;
      const row = (attr, who, slot, title, note = '') => `<button type="button" ${attr}><span class="lv-face">${face(who, p.gk)}</span><span class="lv-slot">${esc(slot)}</span><span class="lv-who"><b>${esc(title)}</b>${note ? `<small>${note}</small>` : ''}</span></button>`;
      const d = document.createElement('dialog');
      d.className = 'lv-dialog'; d.setAttribute('aria-label', name(pid));
      d.innerHTML = `<header><span class="lv-face">${face(pid, p.gk)}</span><div><h2>${linked(pid)}</h2><p>${esc(p.slot)}, ${ability(him).toLowerCase()}, energy ${Math.round(p.e * 100)}%</p></div><button type="button" class="lv-x" aria-label="Close">${icon('x')}</button></header>
        <div class="lv-sheet">
        ${going ? '<button type="button" class="lv-cancel" data-cancel>Cancel his substitution</button>' : ''}
        <h3>${lobby ? 'Start someone else' : 'Bring on'}</h3>${!lobby && left <= 0 ? `<p class="lv-note">All ${SUBS} substitutions are used.</p>` : bench.length
    ? `${lobby ? '' : '<p class="lv-note">He comes on the next time the ball is out of play.</p>'}<div class="lv-list">${bench.map(x => row(`data-on="${x}"`, x, pos(x), name(x), ability(player.get(x)))).join('')}</div>`
    : '<p class="lv-note">Nobody on the bench can take his place.</p>'}
        ${p.gk ? '' : `<h3>Instruction</h3><div class="lv-list">${TOLD.map(([v, l, n]) => `<button type="button" data-told="${v}" aria-pressed="${(p.told || '') === v}"><span class="lv-who"><b>${l}</b><small>${n}</small></span>${icon('check')}</button>`).join('')}</div>
        <h3>Switch position with</h3><div class="lv-list">${s.players.filter(x => x.on && !x.gk && x.id !== pid).sort((a, b) => rank(a) - rank(b)).map(x => row(`data-with="${x.id}"`, x.id, x.slot, name(x.id))).join('')}</div>`}</div>`;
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

    // ---------- the picture's controls: the host's buttons, and the clock and full screen for everyone ----------
    function paintPlayer() {
      const st = state.status, codes = [info.home, info.away], live = st === 'play' && !ended, start = ['lobby', 'half_time'].includes(st) && !ended;
      put($('.lv-pill'), live && !state.paused ? '<span class="mp-pill"><i class="dot"></i>Live</span>' : '');
      put($('.lv-go'), !start ? '' : host ? `<button type="button" class="lv-btn main" data-do="start">${icon('play')}${st === 'lobby' ? 'Kick off' : 'Start the second half'}</button>` : `<p>${st === 'lobby' ? 'Waiting for kick-off' : 'Waiting for the second half'}</p>`);
      if (!host) return;
      const btn = (attr, label) => `<button type="button" class="ctl" ${attr}>${label}</button>`, pace = Math.round(90 / state.speed);
      put($('.lv-host'), `${live ? btn('data-do="pause"', state.paused ? 'Resume' : 'Pause') : ''}${st === 'full_time' ? btn('data-do="file"', 'Download the match file')
        : `<select class="ctl" name="pace" aria-label="Length of the whole match">${PACES.map(v => `<option value="${v}"${v === pace ? ' selected' : ''}>${v} min</option>`).join('')}</select>`}${st === 'full_time' || info.kind === 'bot' ? '' : btn('data-do="link"', 'Copy the link')}${
        st === 'full_time' || info.kind !== 'office' ? '' : [0, 1].filter(i => !state.managers[i] && state.own !== i).map(i => btn(`data-run="${i}"`, `Run ${esc(codes[i])}`)).join('')}`);
    }
    async function onPlayer(e) {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.view) { keepView(b.dataset.view); watch(b.dataset.view); }
      else if (b.classList.contains('lv-full')) fullScreen();
      else if (!host) return;
      else if (b.dataset.run) { answered = true; host.run(Number(b.dataset.run)); }
      else if (b.dataset.do === 'start') { answered = true; host.start(); }
      else if (b.dataset.do === 'pause') { answered = true; host.pause(!state.paused); }
      else if (b.dataset.do === 'link') say(await copyLink(room) ? 'Link copied. Managers sign in first, then open it.' : linkTo(room));
      else if (b.dataset.do === 'file') {
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([await host.download()], { type: 'application/json' }));
        a.download = `live-${info.home}-${info.away}.json`.toLowerCase(); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      }
    }

    if (host) { heard('sync', { room: host.info, state: host.state, events: host.events }); return { heard, failed }; }
    net = await connect(room, { local, onMessage: heard, onStatus: ok => { if (ok) hello(true); } });
    if (local) hello(true);
    beating = setInterval(() => hello(!info || Date.now() - lastHeard > 8000), 10000);
    setTimeout(() => { if (!info) main.querySelector('.quiet').textContent = 'Nobody is playing this match right now. Keep this page open and it joins as soon as the office opens it.'; }, 6000);
    return { heard, failed };
  }
}
