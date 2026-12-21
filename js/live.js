// The live match trial (live.html, 21 Dec 2026; the banner on the Overview, js/live-banner.js, leads here). A manager plays Claude FC (js/claude-fc.js) or
// opens a private room and plays whoever joins; the office can also open a match between any two clubs. Both sides change tactics, formation, player
// instructions and substitutions while the match is being played. Anyone else signed in who has the link watches. Nothing counts for the league; how the
// match went and the managers' feedback are kept (js/live-record.js), and the office sees them here.
// js/live-room.js runs the room, js/live-play.js draws the pitch, js/viewer/live-broadcast.js the broadcast view, js/sim/hcl_sim/live.py plays it.
//   live.html            play Claude FC, open or join a room (and, for the office, any two clubs and how the trials went)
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
import { withClaudeFC, CLAUDE_FC, GAME_PLANS } from './claude-fc.js';
import { sendFeedback, trials } from './live-record.js';

const SUBS = 5;   // KEEP IN STEP with MAX_SUBS in js/sim/hcl_sim/live.py
const SHAPES = ['4-3-3', '4-4-2', '4-2-3-1', '3-5-2', '3-4-3', '4-1-4-1', '4-4-1-1', '5-3-2', '5-4-1', '4-2-4'];
const TOLD = [['', 'No instruction', 'Plays his position'], ['forward', 'Get forward', 'Stands further up when you have the ball'],
  ['back', 'Stay back', 'Holds his place when you have the ball'], ['careful', 'Go in softer', 'Fewer fouls and cards, but fewer tackles']];
const PACES = [10, 15, 20, 30, 45];
const RATED = ['Bad', 'Poor', 'OK', 'Good', 'Great'];
const STAT_ROWS = [['possession', 'Possession', '%'], ['xg', 'Expected goals (xG)', ''], ['shots', 'Shots', ''], ['shots_on_target', 'Shots on target', ''],
  ['pass_accuracy', 'Pass accuracy', '%'], ['corners', 'Corners', ''], ['fouls', 'Fouls', ''], ['offsides', 'Offsides', '']];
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
  const { data: clubRows } = await (await db()).from('clubs').select('code, crest_path');
  const crestOf = Object.fromEntries((clubRows || []).map(c => [c.code, c.crest_path]));
  const demo = me.user.id === 'preview';
  const player = new Map(season.players.map(p => [String(p.id), p]));
  const extra = [{ code: CLAUDE_FC, name: 'Claude FC', colour: '#d97757' }];   // clubs that aren't in the league
  const team = code => [...season.teams, ...extra].find(t => t.code === code) || { code, name: code, colour: '#1565c0' };
  const name = id => player.get(String(id))?.name || 'Unknown player';
  const surname = id => { const w = name(id).trim().split(/\s+/); return w.length > 1 ? w.slice(1).join(' ') : w[0]; };
  const crest = (code, size) => {
    const c = safeColour(team(code).colour), path = crestOf[code];
    return `<span class="crest${path ? '' : ' none'}" style="--s:${size}px;--c:${c};--on:${onColour(c)}">${path ? `<img src="${esc(crestUrl(path))}" alt="">` : `<i>${esc(code)}</i>`}</span>`;
  };

  const linkTo = room => { const url = new URL(location.pathname, location.href); url.searchParams.set('room', room); return url.href; };
  const copyLink = room => navigator.clipboard.writeText(linkTo(room)).then(() => true, () => false);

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
    enableSelectMenus(main);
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
    let info = null, state = null, view = null, events = [], tab = 'team', net = null, side = -1, lastHeard = 0, refNo = 0, ended = false, answered = false, drawnFor = '', beating = 0, tv = null, recent = [];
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
      if (type === 'sync') { info = body.room; events = [...body.events]; state = body.state; if (!view) draw(); tv?.told(events); }
      else if (type === 'refused') { if (body.id === id) { main.innerHTML = `<section class="lg-card"><p class="quiet">${esc(body.message)}</p><p><a class="lv-btn lv-link" href="live.html">Back to live matches</a></p></section>`; clearInterval(beating); net.close(); } return; }
      else if (!info) return;
      else if (type === 'state') state = body.state;
      else if (type === 'news') {
        view.add(body.frames);
        if (body.periods?.length) state.periods = body.periods;
        recent.push(body); if (recent.length > 80) recent.shift();   // the last 40 seconds, for a broadcast view opened part-way
        tv?.add(body); tv?.told(body.events);
        const had = new Set(events.map(e => e.id));
        events.push(...body.events.filter(e => !had.has(e.id)));
        if (body.count > events.length && !host) hello(true);   // missed something: ask for all of it
        return;
      } else if (type === 'answer') { if (waiting.has(body.ref)) { waiting.get(body.ref)(body.message); waiting.delete(body.ref); answered = true; } return; }
      else return;
      side = host ? (state.own ?? -1) : [info.home, info.away].indexOf(club?.code);
      tv?.set(state);
      view.set(state);
      // The state right after this person's own change shows it at once; every other one waits while they are pressing or choosing (js/paint.js).
      if (answered || type === 'sync') { answered = false; paint(); } else quietly(paint);
    }
    const failed = m => { ended = true; say(`The match stopped: ${m}`, true); askFeedback(); };

    // The page's frame is drawn once; paint() fills in what changes.
    function draw() {
      const H = team(info.home), A = team(info.away), colours = barPair({ club: safeColour(H.colour) }, { club: safeColour(A.colour) });
      document.title = `${H.code} v ${A.code} live | vLeague`;
      main.innerHTML = `<div class="lv"><div class="lv-after"></div>
        <div class="lv-watch"><section class="lg-card lv-board">
          <div class="lv-score"><div class="lv-club">${crest(H.code, 44)}<b>${esc(H.name)}</b></div>
            <div class="lv-mid"><p class="lv-goals" aria-live="polite">0 - 0</p><p class="lv-clock"></p></div>
            <div class="lv-club">${crest(A.code, 44)}<b>${esc(A.name)}</b></div></div>
          <div class="lv-views"><div class="lv-pick" role="group" aria-label="View"><button type="button" data-view="broadcast">Broadcast</button><button type="button" data-view="tactical">Tactical</button></div><button type="button" class="lv-full" aria-label="Full screen">${icon('maximize')}</button></div>
          <div class="lv-stage"><canvas class="lv-pitch" role="img" aria-label="The match from above"></canvas><div class="lv-tv" role="img" aria-label="The match as a broadcast" hidden></div>
            <p class="lv-load" role="status" hidden>Loading the broadcast…</p><button type="button" class="lv-full lv-exit" aria-label="Exit full screen">${icon('minimize')}</button></div>
          <p class="lv-last"></p>
        </section>
        ${host ? '<section class="lg-card lv-host"><div class="lg-card-head"><h2>Match control</h2></div><p class="lv-here"></p><div class="lv-buttons"></div><div class="lv-speed"></div></section>' : ''}</div>
        <section class="lg-card lv-panel"><div class="lv-tabs" role="tablist"></div><div class="lv-body"></div></section>
        <p class="lv-toast" role="status"></p></div>`;
      view = new LivePitch(main.querySelector('canvas'), { colours, number: x => player.get(String(x))?.number, name: surname, onTime: clock });
      view.start();
      main.querySelector('.lv-views').addEventListener('click', e => { const v = e.target.closest('button')?.dataset.view; if (v) { keepView(v); watch(v); } });
      main.querySelectorAll('.lv-full').forEach(b => b.addEventListener('click', fullScreen));
      watch(keptView() || (side < 0 && !host ? 'broadcast' : 'tactical'));   // someone running a side starts on the view that shows both shapes
      const panel = main.querySelector('.lv-panel');
      panel.addEventListener('click', onPanel);
      panel.addEventListener('change', e => { if (e.target.name === 'formation') ask({ kind: 'formation', value: e.target.value }, `Formation changed to ${e.target.value}`); });
      enableSelectMenus(panel);
      main.querySelector('.lv-host')?.addEventListener('click', onHost);
    }

    // Broadcast or tactical: two pictures of the same moment. The broadcast view is loaded the first time it is asked for.
    let wanted = '';
    async function watch(v) {
      wanted = v;
      const $ = s => main.querySelector(s), show = () => {
        const on = wanted === 'broadcast' && tv;
        main.querySelectorAll('.lv-views button').forEach(b => b.setAttribute('aria-pressed', b.dataset.view === wanted));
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
    // Safari on an iPhone has no full screen for a page's own picture: it covers the page instead.
    function fullScreen() {
      const el = main.querySelector('.lv-stage');
      const cover = on => { el.classList.toggle('lv-cover', on); document.body.classList.toggle('lv-covered', on); };
      if (document.fullscreenElement) document.exitFullscreen();
      else if (el.classList.contains('lv-cover')) cover(false);
      else if (!el.requestFullscreen) cover(true);
      else el.requestFullscreen().then(() => screen.orientation?.lock?.('landscape')?.catch(() => {}), () => cover(true));
    }

    // The score and the list follow the pitch, which runs a second or so behind, so a goal is never told before it is seen.
    const shown = () => (state.status !== 'play' && view.newest - view.t < 1 ? events : events.filter(e => e.t <= view.t));
    function clock(t) {
      if (!state) return;
      const st = state.status, there = view.newest - t < 1;
      const lost = !host && !ended && st === 'play' && !state.paused && Date.now() - lastHeard > 8000;
      const text = ended ? 'Stopped' : lost ? 'Waiting for the match…' : st === 'lobby' ? 'Not started' : st === 'half_time' && there ? 'Half-time' : st === 'full_time' && there ? 'Full time'
        : `${state.paused ? 'Paused, ' : ''}${clockText(state.periods, t)}`;
      if (st === 'full_time' && there) askFeedback();
      const el = main.querySelector('.lv-clock'); if (el.textContent !== text) el.textContent = text;
      const seen = shown(), key = `${seen.length}-${seen[seen.length - 1]?.id}`;
      if (key === drawnFor) return;
      drawnFor = key;
      const n = c => seen.filter(e => e.type === 'goal' && e.team === c).length;
      main.querySelector('.lv-goals').textContent = `${n(info.home)} - ${n(info.away)}`;
      main.querySelector('.lv-last').innerHTML = [...seen].reverse().map(words).find(Boolean) || '';
      if (tab === 'match') quietly(paintBody);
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
        : st === 'play' ? btn('data-do="pause"', state.paused ? 'Resume' : 'Pause') : btn('data-do="file"', 'Download the match file')}${st === 'full_time' || info.kind === 'bot' ? '' : btn('data-do="link"', 'Copy the link')}${
        st === 'full_time' || info.kind !== 'office' ? '' : [0, 1].filter(i => !state.managers[i] && state.own !== i).map(i => btn(`data-run="${i}"`, `Run ${esc(codes[i])} yourself`)).join('')}`;
      put(main.querySelector('.lv-here'), `<b>${esc(codes[0])}</b> is run by ${who(0)}, <b>${esc(codes[1])}</b> by ${who(1)}.`);
      put(main.querySelector('.lv-host .lv-buttons'), html);
      const pace = Math.round(90 / state.speed);
      put(main.querySelector('.lv-speed'), state.status === 'full_time' ? '' : `<p id="lv-sp">Match speed <small>(minutes for a whole match)</small></p><div class="lv-pick" role="group" aria-labelledby="lv-sp">${
        PACES.map(v => `<button type="button" data-pace="${v}" aria-label="${v} minutes" aria-pressed="${v === pace}">${v}</button>`).join('')}</div>`);
    }
    async function onHost(e) {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.run) host.run(Number(b.dataset.run));
      else if (b.dataset.pace) { answered = true; host.pace(Number(b.dataset.pace)); }
      else if (b.dataset.do === 'start') host.start();
      else if (b.dataset.do === 'pause') host.pause(!state.paused);
      else if (b.dataset.do === 'link') {
        say(await copyLink(room) ? 'Link copied. Managers sign in first, then open it.' : linkTo(room));
      } else if (b.dataset.do === 'file') {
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
