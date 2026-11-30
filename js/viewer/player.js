// The match page's player: highlights after full time, the broadcast view of the whole match
// (live or replay), the top-down tactical view, and downloads (highlights MP4, full match video
// sped up, match file). Renderers live in js/highlights.js and js/broadcast.js; this file only
// plays them onto the page. Nothing here runs until a match is live or finished.

import { logoUrl } from '../dashboard-data.js';
import { liveSimTime, liveSpeed, liveShow, clockAt, addedAt } from './data.js';
import { esc, statusPill } from './ui.js';
import { Replay } from './replay.js';
import { icon } from '../icons.js';
import { support3d, mark3dSlow } from './support3d.js';

const W = 1920, H = 1080;
const mmss = s => { s = Math.max(0, Math.round(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
// Picture quality steps. It starts at what the screen can show (a phone doesn't need 1920 pixels across), then moves down a step
// only if frames really are slow, and back up when they are fast again, so a hiccup never leaves the picture blurry.
const LADDER = [1, 0.85, 0.7, 0.58, 0.46, 0.36];
function startScale() {
  const box = document.getElementById('mp-stage')?.getBoundingClientRect();
  const need = ((box?.width || innerWidth) * Math.min(devicePixelRatio || 1, 2)) / W;
  return LADDER.filter(s => s >= Math.min(1, need)).pop() ?? 1;
}
// What this device managed last time, so a weak one starts at a picture it can play (B-36). `open` is set while a match plays and cleared when the page closes:
// still set next time means the browser died or was killed mid-match, so it starts low to be safe. Either way the picture climbs back if frames are fast.
const QKEY = 'vleague-video-quality', SAFE_SCALE = 0.58;
const recall = () => { try { return JSON.parse(localStorage.getItem(QKEY) || '{}') || {}; } catch { return {}; } };
const remember = v => { try { localStorage.setItem(QKEY, JSON.stringify({ ...recall(), ...v })); } catch { /* private window: it just isn't kept */ } };
const FRAME_60 = 1000 / 60, FRAME_30 = 1000 / 30, UI_MS = 200;   // the picture is capped at 60 frames a second (30 on a device that can't keep up); the controls follow it 5 times a second

export function playerCard(st) {
  const tabs = st === 'ft' ? [['highlights', 'Highlights'], ['broadcast', 'Full match'], ['tactical', 'Tactical']] : [['broadcast', 'Broadcast'], ['tactical', 'Tactical']];
  return `<section class="gc-card replay-card mp" id="mp">
    <div class="mp-head"><h2 class="card-title mp-title">${st === 'live' ? `Live match${statusPill('live')}` : 'Match centre'}</h2>
      <div class="mp-tabs" role="tablist">${tabs.map(([k, l], i) => `<button role="tab" data-view="${k}" aria-selected="${i === 0}">${l}</button>`).join('')}</div>
</div>
    <div class="mp-screen" id="mp-screen">
    <div class="mp-stage" id="mp-stage">
      <div class="mp-3d" id="mp-3d" hidden></div>
      <canvas class="mp-canvas" id="mp-canvas" width="1280" height="720" aria-label="Match video"></canvas>
      <canvas class="mp-tactical" id="pitch" width="1110" height="740" aria-label="Tactical view" hidden></canvas>
      <div class="replay-caption" id="caption"></div>
      <button class="mp-big" id="mp-big" hidden aria-label="Play">${icon('play')}</button>
      <div class="mp-msg" id="mp-msg">Loading match…</div>
    </div>
    <div class="mp-controls">
      <button class="ctl" id="mp-play">Play</button>
      <span class="mp-extra" id="mp-extra"></span>
      <span class="replay-clock" id="mp-time">0:00</span>
      <div class="mp-seek"><input type="range" id="mp-seek" min="0" max="1" step="0.05" value="0" aria-label="Position"><div class="mp-marks" id="mp-marks"></div></div>
      <button class="ctl" id="mp-full" aria-label="Full screen" title="Full screen">${icon('maximize')}</button>
    </div>
    </div>
  </section>`;
}

// Each side's kits as small front-view sprites for the flat match views (shirt numbers come from the players, so the design's own text is dropped).
const loadImg = url => new Promise(res => { if (!url) return res(null); const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = () => res(null); i.src = url; });
export async function buildKitArt(wear, crests) {
  if (!wear) return null;
  const art = {};
  for (const side of ['home', 'away']) {
    art[side] = {};
    for (const role of ['field', 'gk']) {
      const k = wear[side]?.[role]; if (!k) continue;
      const crestUrl = crests?.[side] && !crests[side].startsWith('data:') ? crests[side] : '';
      const [crest, logo, shirt] = await Promise.all([loadImg(crestUrl), loadImg(k.logoUrl), loadImg(k.artUrl)]);
      // The whole design as the kit editor has it (pattern, crest, logo, whole-kit art); each player's own number and surname are printed on top (drawPrint).
      art[side][role] = { main: k.main, ink: k.design.text?.colour || '', design: { ...k.design, text: { name: '', number: '', colour: '' } }, imgs: { crest, logo, art: shirt } };
    }
  }
  return art;
}

export class MatchPlayer {
  // ctx: { S, FX, st, data (the match file), timeline (element whose .tl-row[data-t] rows jump the video) }
  constructor(ctx) {
    Object.assign(this, ctx);
    this.el = document.getElementById('mp');
    this.$ = s => this.el.querySelector(s);
    this.el.classList.toggle('mp-live', this.st === 'live');   // a live match can be rewound, paused and jumped back to live, but has no speed control
    this.cv = this.$('#mp-canvas'); this.g = this.cv.getContext('2d');
    this.view = null; this.r = {}; this.playing = false; this.t = 0; this.speed = 1;
    const kept = recall();
    this.bestScale = startScale();
    this.scale = Math.min(this.bestScale, kept.scale || 1, kept.open ? SAFE_SCALE : 1);
    this.cost = []; this.gaps = []; this.fast = 0; this.minGap = FRAME_60; this.want = FRAME_60; this.trial = null; this.raisedAt = 0;
    this.holdUntil = performance.now() + 3000; this.dirty = true; this.exporting = false;
    this.names = Object.fromEntries(this.data.players.map(p => [p.id, p.name]));
    this.wire();
    this.ready = this.load();
  }

  async load() {
    try {
      this.hl = await import('./highlights.js');
      this.bc = await import('./broadcast.js').catch(() => null);
      const teams = this.S.teams.filter(t => t.code === this.FX.home || t.code === this.FX.away);
      this.assets = await this.hl.loadAssets(teams);
      this.kitArt = await buildKitArt(this.kits, { home: logoUrl(this.FX.home), away: logoUrl(this.FX.away) });
    } catch (e) {
      this.hl = null;   // no graphics: tactical view still works
      console.warn('Match graphics unavailable', e);
    }
    if (!this.bc?.BroadcastRenderer) this.el.querySelector('[data-view="broadcast"]').hidden = true;
    this.use3d = !!this.bc?.BroadcastRenderer && !!this.hl && support3d().ok;   // V2-5: the broadcast view in 3D where the device can run it
    if (!this.hl) this.el.querySelector('[data-view="highlights"]')?.setAttribute('hidden', '');
    const first = [...this.el.querySelectorAll('[data-view]')].find(b => !b.hidden)?.dataset.view || 'tactical';
    this.show(first);
    remember({ open: true });
    this._raf = requestAnimationFrame(ts => this.loop(ts));
  }

  destroy() { this.drop3d(); document.documentElement.classList.remove('mp-playing'); this._napping = false; clearTimeout(this._nap); cancelAnimationFrame(this._raf); clearTimeout(this._idle); this.tactical?.destroy(); this.ro?.disconnect(); this._off?.abort(); remember({ open: false }); }

  // ---------- renderers ----------

  // V2-5: the 3D match picture for the broadcast view (v2/match3d-core.js), under the 2D canvas, which then draws only the broadcast graphics
  // (BroadcastRenderer.graphicsFrame). Loaded the first time the broadcast view is shown. If it can't be made, loses its picture, or runs too
  // slow, this device goes back to the 2D broadcast (and stays there for a week: js/viewer/support3d.js).
  async make3d() {
    if (this.m3 || this._m3load || !this.use3d) return;
    const box = this.$('#mp-3d');
    this._m3load = import(new URL('../../v2/match3d-core.js', import.meta.url).href)
      .then(({ createMatch3D }) => { box.hidden = false; return createMatch3D({ data: this.data, parent: box, kits: this.kitArt }); })
      .then(m3 => {
        if (!this.el.isConnected || !this.use3d) return m3.destroy();
        this.m3 = m3; this.slow3d = 0;
        m3.canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.fall2d('lost its picture'); });
        this.stage3d(); this.dirty = true;
      })
      .catch(e => { console.warn('3D match unavailable', e); this.fall2d('failed to load'); });
  }
  drop3d() { this.m3?.destroy(); this.m3 = null; const box = this.$('#mp-3d'); if (box) box.hidden = true; this.stage3d(); }
  fall2d(why) { mark3dSlow(why); this.use3d = false; this.drop3d(); this.dirty = true; }
  // The 3D layer shows in the broadcast view once it's ready, and not during the live matchday show (a 2D programme).
  stage3d(show = false) {
    const on = !!this.m3 && this.view === 'broadcast' && !show;
    this.$('#mp-stage')?.classList.toggle('mp-3d-on', on);
    const box = this.$('#mp-3d'); if (box) box.hidden = !on;
    return on;
  }

  renderer(view) {
    const have = this.r[view];
    if (have) { have.setScale(this.scale); return have; }   // a quality change only resizes the picture, it never rebuilds the camera plans
    const opts = { season: this.S, fixture: this.FX, assets: this.assets, scale: this.scale, kitArt: this.kitArt };
    if (view === 'highlights') { const h = new this.hl.HighlightsRenderer(this.data, opts); h.setLite?.(this.lite()); return (this.r[view] = h); }
    const r = new this.bc.BroadcastRenderer(this.data, opts);
    r.fxClock = () => performance.now() / 1000;   // the score bug's effects run on real time, whatever speed the match is playing at
    r.setLite?.(this.lite());
    return (this.r[view] = r);
  }
  // Lite drawing (B-33): on a phone or tablet, or once this device has shown it can't keep up (dropped to 30 frames a second, or lost its picture).
  lite() { return this.minGap >= FRAME_30 || document.documentElement.classList.contains('lite'); }   // the site's lite mode (Settings > Display), or this device struggling
  applyLite() { const on = this.lite(); for (const r of Object.values(this.r)) r.setLite?.(on); }
  // The browser threw the picture away (its graphics process crashed or ran out of memory): carry on with much less to draw, here and next time.
  contextLost() {
    this.minGap = this.want = FRAME_30; this.trial = null; this.bestScale = Math.min(this.bestScale, SAFE_SCALE); this.applyLite();
    this.setQuality(Math.min(this.scale, 0.46));
  }
  range() {   // [min, max] of the current view's time
    if (this.view === 'highlights') return [0, this.renderer('highlights').duration];
    const r = this.view === 'broadcast' ? this.renderer('broadcast') : this.tactical;
    const max = this.st === 'live' ? Math.min(r.t1, liveSimTime(this.FX, this.S)) : r.t1;
    return [r.t0, max];
  }

  show(view) {
    const prevT = this.view && this.view !== 'highlights' ? this.t : null;
    this.view = view; this.holdUntil = performance.now() + 2500; this.cost = [];   // a new view's first frames are slow; don't judge by them
    this.el.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-selected', b.dataset.view === view));
    const tac = view === 'tactical';
    this.cv.hidden = tac; this.$('#pitch').hidden = !tac; this.$('#caption').hidden = !tac;
    this.$('#mp-msg').hidden = true;
    if (view === 'broadcast') this.make3d();
    this.stage3d();
    if (tac) {
      if (!this.tactical) this.makeTactical();
      if (prevT != null) this.tactical.seek(prevT);
      else if (this.st === 'live') this.tactical.seek(liveSimTime(this.FX, this.S));
      this.t = this.tactical.t;
    } else {
      if (this.tactical?.playing) this.tactical.pause();
      const [a] = this.range();
      this.t = view === 'highlights' ? 0 : prevT ?? (this.st === 'live' ? liveSimTime(this.FX, this.S) : a);
    }
    this.playing = this.st === 'live' && view !== 'highlights';
    this.follow = this.playing;   // watching live: the picture is locked to the live time
    if (tac && this.playing) this.tactical.play();
    this.speed = view === 'highlights' ? 1 : this.st === 'live' ? liveSpeed(this.FX, this.S) : this.speed > 1 ? this.speed : 4;
    if (tac) this.tactical.speed = this.speed;
    this.controls();
    this.dirty = true;
  }

  makeTactical() {
    const shown = this.data.events.filter(e => ['goal', 'shot', 'save', 'card', 'penalty', 'woodwork', 'offside'].includes(e.type)), n = this.names;
    const label = e => e.type === 'goal' ? `GOAL! ${n[e.scorer] || ''}${e.own_goal ? ' (OG)' : ''} · ${e.score.join('-')}`
      : e.type === 'shot' ? `Shot · ${n[e.player]} · ${e.outcome}` : e.type === 'save' ? `Save · ${n[e.player]}`
      : e.type === 'card' ? `${e.card === 'yellow' ? 'Yellow card' : e.card === 'second_yellow' ? 'Second yellow' : 'Red card'} · ${n[e.player]}` : e.type === 'woodwork' ? 'Off the woodwork!' : e.type === 'penalty' ? 'Penalty!' : `Offside · ${n[e.player]}`;
    const cap = this.$('#caption');
    this.tactical = new Replay(this.$('#pitch'), this.data, {
      kitArt: this.kitArt,
      onFrame: t => {
        if (this.view !== 'tactical' || !this.tactical) return;   // the first frame is drawn inside the constructor
        this.t = t; if (this.st === "live") this.tactical.speed = liveSpeed(this.FX, this.S, t); this.tickUi();
        const recent = shown.filter(e => e.t <= t && t - e.t < 4).pop();
        cap.classList.toggle('show', !!recent);
        if (recent) cap.textContent = `${recent.minute}' ${label(recent)}`;
      },
    });
    if (this.st === 'live') this.tactical.maxT = () => liveSimTime(this.FX, this.S);
  }

  // ---------- controls ----------

  controls() {
    const live = this.st === 'live' && this.view !== 'highlights';
    this.$('#mp-extra').innerHTML = this.view === 'highlights' ? ''
      : live ? '<button class="ctl live" id="mp-live">● Live</button>'
      : `<select class="ctl" id="mp-speed" aria-label="Speed">${[1, 2, 4, 8, 16, 40].map(v => `<option value="${v}"${v === this.speed ? ' selected' : ''}>${v}x</option>`).join('')}</select>`;
    const seek = this.$('#mp-seek'), [a, b] = this.fullRange();
    seek.min = a; seek.max = b;
    this._marks = null;
    this.syncUi();
  }
  // Seek-bar dots. While a match is live, only what has already happened (no spoilers).
  drawMarks() {
    const [a, b] = this.fullRange(), now = this.st === 'live' && this.view !== 'highlights' ? liveSimTime(this.FX, this.S) : Infinity;
    const list = this.marks().filter(m => m.t <= now);
    if (this._marks === list.length) return;
    this._marks = list.length;
    this.$('#mp-marks').innerHTML = list.map(m => `<i class="mk mk-${m.type}${m.card ? ' mk-' + m.card : ''}" style="left:${((m.t - a) / (b - a || 1)) * 100}%" title="${esc(m.label)}"></i>`).join('');
  }
  fullRange() {
    if (!this.view || !this.hl && this.view !== 'tactical') return [0, 1];   // pressed before the pictures have loaded
    if (this.view === 'highlights') return this.range();
    const r = this.view === 'broadcast' ? this.renderer('broadcast') : this.tactical;
    return [r.t0, r.t1];
  }
  marks() {
    if (this.view === 'highlights') {
      const sent = new Set(this.data.events.filter(e => e.type === 'card' && e.card === 'second_yellow').map(e => e.player));
      return this.renderer('highlights').segs.filter(s => s.type === 'clip' && !(s.clip.e.card === 'yellow' && sent.has(s.clip.e.player))).map(s => ({ t: s.start, type: s.clip.kind === 'goal' ? 'goal' : ['yellow', 'red'].includes(s.clip.kind) ? 'card' : 'chance', card: s.clip.e.card === 'second_yellow' || s.clip.e.card === 'red' ? s.clip.e.card : undefined,
        label: s.clip.kind === 'goal' ? `Goal: ${this.names[s.clip.e.scorer] || ''}` : s.clip.kind }));
    }
    if (this.view === 'broadcast' && this.renderer('broadcast').markers) return this.renderer('broadcast').markers;
    const sent = new Set(this.data.events.filter(e => e.type === 'card' && e.card === 'second_yellow').map(e => e.player));
    return this.data.events.filter(e => (e.type === 'goal' || e.type === 'card') && !(e.card === 'yellow' && sent.has(e.player))).map(e => ({ t: e.t, type: e.type, card: e.card === 'second_yellow' ? 'second_yellow' : e.card === 'red' ? 'red' : undefined, label: e.type === 'goal' ? `${e.minute}' ${this.names[e.scorer] || ''}` : `${e.minute}' ${this.names[e.player] || ''}` }));
  }
  // The controls while the picture runs: a few times a second, not every frame.
  tickUi() {
    const now = performance.now();
    if (now - (this._uiAt || 0) < UI_MS) return;
    this._uiAt = now;
    this.syncUi();
  }
  // Each part of the page is only touched when what it shows has changed (B-36: this ran every frame and rebuilt the big button's icon each time).
  syncUi() {
    this.drawMarks();
    const [a, b] = this.fullRange(), playing = this.view === 'tactical' ? this.tactical?.playing : this.playing;
    const text = (el, v) => { if (el.textContent !== v) el.textContent = v; };
    text(this.$('#mp-play'), playing ? 'Pause' : 'Play');
    document.documentElement.classList.toggle('mp-playing', !!playing);   // the page's background effects hold still while a video plays (css/match.css)
    const seek = this.$('#mp-seek');
    seek.value = this.t;
    const extra = addedAt(this.data.periods, this.t);
    text(this.$('#mp-time'), this.view === 'highlights' ? `${mmss(this.t)} / ${mmss(b)}` : `${clockAt(this.data.periods, this.t)}${extra ? ` +${extra}` : ''}`);
    const big = this.$('#mp-big'), mark = this.view === 'highlights' && this.t >= b - 0.05 ? 'rotate-cw' : 'play', off = playing || this.view === 'tactical';
    if (big.hidden !== off) big.hidden = off;
    if (this._bigIcon !== mark) { this._bigIcon = mark; big.innerHTML = icon(mark); }
    const lv = this.$('#mp-live');
    if (lv) { const behind = liveSimTime(this.FX, this.S) - this.t > 5; lv.classList.toggle('behind', behind); text(lv, behind ? '● Jump to live' : '● Live'); }
    const pos = `${(((this.t - a) / (b - a || 1)) * 100).toFixed(2)}%`;
    if (this._seekPos !== pos) { this._seekPos = pos; seek.style.setProperty('--pos', pos); }
  }

  play() {
    if (this.view === 'tactical') { this.tactical.play(); return this.syncUi(); }
    const [, b] = this.range();
    if (this.t >= b - 0.05 && this.view === 'highlights') this.t = 0;
    this.playing = true; this.wake();
    this.follow = this.st === 'live' && this.view !== 'highlights' && this.t >= liveSimTime(this.FX, this.S) - 2;   // resuming at the live edge locks back on to live
    this.syncUi();
  }
  pause() { if (this.view === 'tactical') this.tactical.pause(); this.playing = false; this.follow = false; this.syncUi(); }
  // Match seconds that pass in one second of picture: 1 in the highlights, the live rate while following a live match, else the speed chosen.
  videoRate() { return this.view === 'highlights' ? 1 : this.st === 'live' ? liveSpeed(this.FX, this.S, this.t) : this.speed || 1; }
  seek(t) {
    if (this.view === 'tactical') { this.tactical.seek(t); this.t = this.tactical.t; return this.syncUi(); }
    const [a, b] = this.range();
    this.holdUntil = performance.now() + 1500; this.cost = [];   // the first frames after a jump are slow; don't judge by them
    this.t = Math.max(a, Math.min(t, b)); this.dirty = true; this.m3?.reset();
    this.follow = this.st === 'live' && this.view !== 'highlights' && this.t >= liveSimTime(this.FX, this.S) - 2;   // seeking back stops following live
    this.syncUi();
  }
  // A timeline row: jump there in the full-match view.
  jump(tSim) {
    if (this.view === 'highlights') this.show(this.bc?.BroadcastRenderer ? 'broadcast' : 'tactical');
    this.seek(tSim - 6); this.play();
  }

  wire() {
    this._off = new AbortController();   // everything added outside the player goes when it does (a finished live match builds a new player)
    const out = { signal: this._off.signal };
    this.cv.addEventListener('contextlost', () => this.contextLost());
    addEventListener('pagehide', () => remember({ open: false }), out);
    addEventListener('pageshow', () => { if (this._raf) remember({ open: true }); }, out);
    this.el.addEventListener('click', e => {
      const v = e.target.closest('[data-view]');
      if (v) { this.pause(); return this.show(v.dataset.view); }
      if (e.target.closest('#mp-play, #mp-big')) return (this.view === 'tactical' ? this.tactical?.playing : this.playing) ? this.pause() : this.play();
      if (e.target.closest("#mp-live")) { this.seek(liveSimTime(this.FX, this.S)); this.follow = true; return this.play(); }
      if (e.target.closest('#mp-full')) return this.fullscreen();
      // Full screen with the controls hidden: the first tap only brings them back.
      if (this._tapWoke && e.target.closest('.mp-stage')) { this._tapWoke = false; return; }
      if (e.target.closest('.mp-canvas') && this.view !== 'tactical') return this.playing ? this.pause() : this.play();
    });
    this.el.addEventListener('input', e => { if (e.target.id === 'mp-seek') this.seek(+e.target.value); });
    this.el.addEventListener('change', e => {
      if (e.target.id === 'mp-speed') { this.speed = +e.target.value; if (this.tactical) this.tactical.speed = this.speed; }
    });
    this.timeline?.addEventListener('click', e => { const r = e.target.closest('.tl-row'); if (r) this.jump(+r.dataset.t); });
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.$('#mp-stage'));
    const onFs = () => this.setFs(!!(document.fullscreenElement || document.webkitFullscreenElement));
    document.addEventListener('fullscreenchange', onFs, out);
    document.addEventListener('webkitfullscreenchange', onFs, out);
    // Controls fade while playing full screen; any movement, touch or key brings them back.
    const scr = this.$('#mp-screen');
    scr.addEventListener('pointerdown', () => { this._tapWoke = this.fsWake(); }, { passive: true });
    for (const ev of ['pointermove', 'keydown']) scr.addEventListener(ev, () => this.fsWake(), { passive: true });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && this.fsFake) this.setFs(false); }, out);
    // Keys (S-28): the left and right arrows go 10 seconds of video back and forward (more match time at a faster speed), F is full screen. Not while typing, or on a control that uses the keys itself.
    document.addEventListener('keydown', e => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented || e.target.closest?.('input, select, textarea, [contenteditable]')) return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); this.seek(this.t + (e.key === 'ArrowLeft' ? -10 : 10) * this.videoRate()); }
      else if (e.key === ' ' && !e.target.closest?.('button, a, summary')) { e.preventDefault(); (this.view === 'tactical' ? this.tactical?.playing : this.playing) ? this.pause() : this.play(); }
      else if (e.key === 'f' || e.key === 'F') { e.preventDefault(); this.fullscreen(); }
    }, out);
  }

  // Full screen covers the picture and the controls (#mp-screen). Where the Fullscreen API
  // isn't available for page elements (Safari on iPhone only allows it for <video>), or it's
  // refused, the player becomes a fixed layer over the whole page instead.
  fullscreen() {
    if (document.fullscreenElement || document.webkitFullscreenElement) return (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    if (this.fsFake) return this.setFs(false);
    const scr = this.$('#mp-screen'), req = scr.requestFullscreen || scr.webkitRequestFullscreen;
    const fake = () => { this.fsFake = true; this.setFs(true); };
    if (!req || document.fullscreenEnabled === false) return fake();
    try {
      const p = req.call(scr);
      if (p?.catch) p.catch(fake);
    } catch { fake(); }
    screen.orientation?.lock?.('landscape').catch(() => {});
  }

  setFs(on) {
    const scr = this.$('#mp-screen'), btn = this.$('#mp-full');
    if (!on) this.fsFake = false;
    scr.classList.toggle('mp-fs', on);
    document.body.classList.toggle('mp-fs-open', on);
    btn.setAttribute('aria-label', on ? 'Exit full screen' : 'Full screen');
    btn.title = on ? 'Exit full screen (Esc)' : 'Full screen';
    btn.innerHTML = on ? icon('minimize') : icon('maximize');
    this.fsWake();
    this.resize();
  }

  // Show the controls again and restart the hide timer. Returns true if they were hidden.
  fsWake() {
    const scr = this.$('#mp-screen'), was = scr.classList.contains('mp-idle');
    scr.classList.remove('mp-idle');
    clearTimeout(this._idle);
    if (scr.classList.contains('mp-fs')) this._idle = setTimeout(() => {
      const playing = this.view === 'tactical' ? this.tactical?.playing : this.playing;
      if (playing && !scr.contains(document.activeElement?.closest?.('.mp-controls') || null)) scr.classList.add('mp-idle');
      else this.fsWake();
    }, 3000);
    return was;
  }

  resize() {
    const box = this.$('#mp-stage').getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
    // Full screen may be taller or wider than 16:9; draw for the part the picture actually fills.
    const fit = Math.min(box.width, box.height ? box.height * W / H : box.width);
    const w = Math.max(320, Math.min(Math.round(fit * dpr), Math.round(W * this.scale)));
    const h = Math.round(w * H / W);
    if (this.cv.width !== w) { this.cv.width = w; this.cv.height = h; this.dirty = true; }
  }

  // ---------- frame loop ----------

  // B-33: with nothing to draw (paused, picture up to date) the loop naps and checks back 4 times a second, instead of asking for a frame 60 times a second;
  // every one of those frames made the browser run a full style pass for the whole page. Anything that needs drawing (dirty, play) wakes it at once.
  get dirty() { return this._dirty; }
  set dirty(v) { this._dirty = v; if (v) this.wake(); }
  wake() { if (!this._napping) return; this._napping = false; clearTimeout(this._nap); this._raf = requestAnimationFrame(t => this.loop(t)); }
  loop(ts) {
    if (!this.playing && !this._dirty) { this._last = 0; this._napping = true; this._nap = setTimeout(() => this.wake(), 250); return; }
    this._raf = requestAnimationFrame(t => this.loop(t));
    // No more frames than the cap, however fast the screen (a 144 Hz monitor was drawing 144 whole pictures a second). A little slack, so a 60 Hz screen's own jitter doesn't drop frames.
    if (this._last && ts - this._last < this.minGap - 3) return;
    const gap = ts - (this._last || ts), dt = Math.min(0.25, gap / 1000); this._last = ts;
    if (this.view === 'tactical' || !this.hl) return;
    if (this.playing) {
      const [, b] = this.range();
      // Following live, the picture shows exactly the live moment (the same time the score, clock and
      // timeline on the page use). Adding up frame times drifted behind (slow first frames, a tab in
      // the background), so the page showed goals before the video did.
      if (this.follow && this.st === 'live' && this.view !== 'highlights') this.t = liveSimTime(this.FX, this.S);
      else this.t += dt * (this.st === "live" && this.view !== "highlights" ? liveSpeed(this.FX, this.S, this.t) : this.speed);
      if (this.t >= b) { this.t = b; if (this.view === 'highlights' || this.st !== 'live') this.playing = false; else this.follow = true; }
      this.dirty = true;
    }
    if (!this.dirty) return;
    this.dirty = false;
    const r = this.renderer(this.view), t0 = performance.now();
    const show = this.view === 'broadcast' && this.follow && this.st === 'live' ? liveShow(this.FX, this.S) : null;   // the matchday show (S-34), for whoever is watching live
    if (this.view === 'broadcast' && this.stage3d(!!show)) {
      // 3D: the match picture on its own canvas, the broadcast graphics on this one over it
      this.m3.frame(this.t, this.playing ? dt : 0, this.videoRate());
      this.g.clearRect(0, 0, this.cv.width, this.cv.height);
      this.g.drawImage(r.graphicsFrame(this.t, this.m3.shots), 0, 0, this.cv.width, this.cv.height);
      this.watch3d();
      this.tickUi();
      return;
    }
    const src = show ? r.showFrame(show, this.t) : r.frame(this.t);
    this.g.drawImage(src, 0, 0, this.cv.width, this.cv.height);
    const cost = performance.now() - t0;
    this.adapt(cost, gap);
    this.tickUi();
  }
  // Quality follows how the frames are really coping. The time spent in frame() isn't enough: it only records the drawing, and the browser paints it afterwards (about 1 ms
  // recorded against about 38 ms painted, B-36), so a struggling computer looked fine and never stepped down. The time between frames is the real measure.
  // One hiccup (a memory clean-up, a seek, a switch of view, a hidden tab) never counts: it takes about half a second of slow frames to step down, and three fast stretches to
  // step back up, never above what the screen needs. A step down that gains nothing means the frames were never the problem (the screen or Chrome's energy saver holds it at this rate):
  // the picture goes back and that rate becomes the target. Near the bottom of the ladder it halves the frame rate before it blurs the picture any more.
  adapt(ms, gap) {
    if (!this.playing || document.hidden) { this.cost = []; this.gaps = []; return; }
    if (performance.now() < this.holdUntil || gap > 250 || !gap) return;
    this.cost.push(ms); this.gaps.push(gap);
    if (this.cost.length < 30) return;
    const p75 = list => [...list].sort((a, b) => a - b)[Math.floor(list.length * 0.75)], js = p75(this.cost), g = p75(this.gaps);
    this.cost = []; this.gaps = [];
    if (this.trial) {
      const t = this.trial; this.trial = null;
      if (js <= 20 && g > t.gap * 0.9) { this.want = g; this.setQuality(t.from); return; }
    }
    const i = Math.max(0, LADDER.findIndex(q => Math.abs(q - this.scale) < 1e-6)), last = LADDER.length - 1, now = performance.now();
    if (js > 20 || g > this.want * 1.6) {
      this.fast = 0;
      if (now - this.raisedAt < 6000 && i < last) { this.bestScale = LADDER[i + 1]; return this.setQuality(LADDER[i + 1]); }   // it can't hold the step it just climbed: stay below it this visit
      if (i >= 3 && this.minGap < FRAME_30) { this.minGap = this.want = FRAME_30; this.holdUntil = now + 2000; this.applyLite(); return; }
      if (i < last) { this.trial = { from: this.scale, gap: g }; this.setQuality(LADDER[Math.min(last, i + 2)]); }   // two steps halve what there is to paint, enough to show on a screen that only shows whole frames
    } else if (js < 9 && g < this.want * 1.2 && i > 0 && LADDER[i - 1] <= this.bestScale + 1e-6 && this.minGap < FRAME_30) {
      if (++this.fast >= 3) { this.raisedAt = now; this.setQuality(LADDER[i - 1]); }
    } else this.fast = 0;
  }
  // The 3D sets its own resolution (it steps its pixel ratio down when frames are slow). If it still can't hold 24 frames a second for about
  // eight seconds of play at its lowest, this device watches in 2D.
  watch3d() {
    const s = this.m3?.stats; if (!s?.fps || !this.playing || document.hidden || performance.now() < this.holdUntil) return;
    if (s.fps === this._fps3d) return;   // the 3D measures once a second
    this._fps3d = s.fps;
    this.slow3d = s.fps < 24 && s.pr <= 1 ? (this.slow3d || 0) + 1 : 0;
    if (this.slow3d >= 8) this.fall2d('too slow');
  }
  setQuality(s) {
    this.scale = s; this.fast = 0; this.holdUntil = performance.now() + 2000; this.cost = []; this.gaps = [];
    remember({ scale: s });
    for (const r of Object.values(this.r)) r.setScale?.(s);
    this.resize(); this.dirty = true;
  }
}
