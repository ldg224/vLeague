// The Advent cutscene (S-53, the user's design, 29 Nov 2026): the container from the locker shakes harder and harder while it pulses white faster
// and faster (as a Pokémon evolving), a moment's freeze, a flash, and it smashes; the prize shoots up into a starry sky, bursts, and comes back as a card
// with an OK button. About five seconds; a tap skips to the card. With reduced motion only the card shows.
//   playReveal(lib, { model, tier, colour, day, name, does, iconSvg, sound }) -> Promise (resolves when OK is pressed)
// Timeline (seconds): 0 fade in · 0.15 drop in · 0.9 to 3.3 hops and pulses, faster · 3.3 freeze · 3.44 flash and smash · 3.56 launch · 4.7 burst · 4.85 the card.
import { glowTexture } from './advent-3d.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeIn = t => t * t * t;
const outBounce = t => { const n = 7.5625, d = 2.75; if (t < 1 / d) return n * t * t; if (t < 2 / d) return n * (t -= 1.5 / d) * t + .75; if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + .9375; return n * (t -= 2.625 / d) * t + .984375; };
const PIN = ['localhost', '127.0.0.1'].includes(globalThis.location?.hostname) && new URLSearchParams(location.search).has('cut') ? Number(new URLSearchParams(location.search).get('cut')) : null;
const FREEZE = 3.30, HOLD = 0.14, SMASH = FREEZE + HOLD, LAUNCH = 3.56, BURST = 4.7, CARD = 4.85;
const HOPS = [0.95, 1.45, 1.85, 2.18, 2.45, 2.66, 2.84, 2.98, 3.09, 3.18, 3.25];

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function raysTexture(T) {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d'); g.translate(256, 256);
  for (let i = 0; i < 28; i++) {
    g.rotate(Math.PI * 2 / 28);
    const w = 0.018 + (i % 3) * 0.014, grad = g.createLinearGradient(0, 0, 256, 0);
    grad.addColorStop(0, 'rgba(255,255,255,.9)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad; g.beginPath(); g.moveTo(0, 0); g.lineTo(256, -256 * w); g.lineTo(256, 256 * w); g.closePath(); g.fill();
  }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
}
function ringTexture(T) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d'), r = g.createRadialGradient(128, 128, 80, 128, 128, 128);
  r.addColorStop(0, 'rgba(255,255,255,0)'); r.addColorStop(.7, 'rgba(255,255,255,.95)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 256, 256);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
}

export function playReveal(lib, o) {
  const { T, EffectComposer, RenderPass, UnrealBloomPass, OutputPass, RoomEnvironment } = lib;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('reduce-motion');
  const lite = document.documentElement.classList.contains('lite');
  const ov = document.createElement('div');
  ov.className = `adx adx-${o.tier}${calm ? ' is-calm' : ''}`; ov.style.setProperty('--adx', o.colour);
  ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', `Locker ${o.day}`);
  ov.innerHTML = `<div class="adx-flash"></div><p class="adx-skip">Tap to skip</p>
    <div class="adx-card" hidden><div class="adx-rays" aria-hidden="true"></div><div class="adx-icon">${o.iconSvg}</div>
      <p class="adx-k">Locker ${o.day} · ${o.tier === 'pkg' ? 'Big prize' : o.tier === 'chest' ? 'Item' : 'Coins'}</p><h2 class="adx-name">${esc(o.name)}</h2><p class="adx-does">${esc(o.does)}</p>
      <button type="button" class="adx-ok">OK</button></div>`;
  // Door 24, the grand prize (the user, 29 Nov 2026: "massive... spotlights flashing, fireworks, crazy beautiful"): stadium spotlights sweep
  // and flash over the scene, gold confetti rains, a GRAND PRIZE banner lands, and the fireworks are bigger. A first pass, easy to change.
  const grand = o.day === 24 && !calm;
  if (grand) {
    ov.classList.add('is-grand');
    const fin = document.createElement('div'); fin.className = 'adx-finale'; fin.setAttribute('aria-hidden', 'true');
    fin.innerHTML = Array.from({ length: 6 }, (_, i) => `<i class="adx-beam" style="--i:${i}"></i>`).join('')
      + '<i class="adx-strobe"></i>'
      + Array.from({ length: lite ? 40 : 90 }, (_, i) => `<i class="adx-conf" style="--x:${(Math.random() * 100).toFixed(1)};--d:${(Math.random() * 2.4).toFixed(2)}s;--s:${(2.2 + Math.random() * 2).toFixed(2)}s;--r:${Math.round(Math.random() * 720 - 360)}deg;--c:${['#ffd56b', '#fff1b8', '#e9b23a', '#ffffff', '#ffb347'][i % 5]}"></i>`).join('')
      + '<p class="adx-grand">Grand prize</p>';
    ov.prepend(fin);
  }
  document.body.append(ov);
  const card = ov.querySelector('.adx-card'), flash = ov.querySelector('.adx-flash'), ok = ov.querySelector('.adx-ok');
  let done;
  const finished = new Promise(r => { done = r; });

  let renderer = null, composer = null, raf = 0, gone = false, pmremDispose = null;
  const close = () => {
    ov.classList.add('is-out');
    setTimeout(() => { gone = true; cancelAnimationFrame(raf); pmremDispose?.(); renderer?.dispose(); ov.remove(); done(); }, 380);
  };
  ok.addEventListener('click', close);
  ov.addEventListener('keydown', e => { if (e.key === 'Escape' && !card.hidden) close(); if (e.key === 'Tab') { e.preventDefault(); ok.focus(); } });
  let shown = false;
  const showCard = () => {
    if (shown) return; shown = true;
    card.hidden = false; ov.classList.add('is-card'); o.sound?.('chime');
    requestAnimationFrame(() => ok.focus({ preventScroll: true }));
  };
  // On the home-network preview only: a small note says why the cutscene was skipped, if it was (for testing on a phone).
  const why = text => { if (['localhost', '127.0.0.1'].includes(location.hostname) || /^(192\.168\.\d+|10\.\d+\.\d+)\.\d+$/.test(location.hostname)) { const n = document.createElement('p'); n.className = 'adx-why'; n.textContent = text; ov.append(n); } };
  if (calm) { why(document.documentElement.classList.contains('reduce-motion') ? 'Skipped: reduced motion is on in vLeague settings' : 'Skipped: reduced motion is on in your phone settings'); requestAnimationFrame(() => ov.classList.add('is-in')); showCard(); return finished; }

  // ---- the stage
  try { renderer = new T.WebGLRenderer({ antialias: true, alpha: false }); } catch (e) { why(`Skipped: 3D didn't start (${e?.message || e})`); showCard(); return finished; }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, lite ? 1.25 : 2));
  renderer.outputColorSpace = T.SRGBColorSpace; renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.1;
  ov.prepend(renderer.domElement); renderer.domElement.className = 'adx-canvas';
  const scene = new T.Scene(), col = new T.Color(o.colour);
  scene.background = new T.Color('#05070d');
  // reflections, so the box, chest and package look as solid here as in the locker
  const pmrem = new T.PMREMGenerator(renderer); scene.environment = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture; pmremDispose = () => pmrem.dispose();
  const camera = new T.PerspectiveCamera(40, 1, 0.05, 80);
  const size = () => {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h); composer?.setSize(w, h);
    camera.aspect = w / h; camera.fov = w / h < 0.8 ? 52 : 40; camera.updateProjectionMatrix();
  };
  scene.add(new T.HemisphereLight('#bcd2ff', '#0a0a12', 0.7));
  const keyL = new T.SpotLight('#ffffff', 30, 8, Math.PI / 6, 0.5, 1.5); keyL.position.set(0.6, 2.4, 1.6); keyL.target.position.set(0, 0.1, 0); scene.add(keyL, keyL.target);
  const rim = new T.PointLight(col, 6, 4, 1.5); rim.position.set(-0.5, 0.6, -0.6); scene.add(rim);
  const glowTex = glowTexture(T), ringTex = ringTexture(T);
  const add = (m, ...p) => { m.position.set(...p); scene.add(m); return m; };
  const sprite = (tex, colour, opacity = 1) => new T.Sprite(new T.SpriteMaterial({ map: tex, color: colour, transparent: true, opacity, depthWrite: false, blending: T.AdditiveBlending }));

  // the floor: a pool of light under the container
  const pool = new T.Mesh(new T.PlaneGeometry(2.4, 2.4), new T.MeshBasicMaterial({ map: glowTex, color: col, transparent: true, opacity: 0.18, depthWrite: false, blending: T.AdditiveBlending }));
  pool.rotation.x = -Math.PI / 2; add(pool, 0, 0.001, 0);
  const rays = new T.Mesh(new T.PlaneGeometry(3.4, 3.4), new T.MeshBasicMaterial({ map: raysTexture(T), color: col, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending }));
  add(rays, 0, 0.2, -0.5);
  const aura = add(sprite(glowTex, col, 0), 0, 0.15, -0.05); aura.scale.set(1, 1, 1);

  // the container: a copy with its own materials, so it can glow white
  const box = o.model.clone(true); box.visible = true; box.position.set(0, 0, 0); box.rotation.set(0, -0.35, 0); box.scale.setScalar(1);
  const mats = [];
  box.traverse(x => { if (x.isMesh) { x.material = x.material.clone(); x.material.emissive = new T.Color('#ffffff'); x.material.emissiveIntensity = 0; if (x.material.metalness < 0.5) x.material.envMapIntensity = 0.35; mats.push(x.material); } });
  const holder = new T.Group(); holder.add(box); scene.add(holder);
  const bb = new T.Box3().setFromObject(box), boxH = bb.max.y - bb.min.y, mid = (bb.max.y + bb.min.y) / 2;

  // sparkles pulled in towards the container while it builds up
  const N = (lite ? 90 : 180) * (o.day === 24 ? 2 : 1), sparkGeo = new T.BufferGeometry(), sp = new Float32Array(N * 3), seeds = [];
  for (let i = 0; i < N; i++) { const a = Math.random() * 6.28, b = Math.acos(2 * Math.random() - 1), r = 0.9 + Math.random() * 1.2; seeds.push({ a, b, r, ph: Math.random() }); }
  sparkGeo.setAttribute('position', new T.BufferAttribute(sp, 3));
  const sparks = new T.Points(sparkGeo, new T.PointsMaterial({ map: glowTex, color: col, size: 0.05, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending }));
  scene.add(sparks);

  // stars for the sky the prize flies into
  const starGeo = new T.BufferGeometry(), st = new Float32Array(700 * 3);
  for (let i = 0; i < 700; i++) { st[i * 3] = (Math.random() - 0.5) * 30; st[i * 3 + 1] = 2 + Math.random() * 16; st[i * 3 + 2] = -6 - Math.random() * 14; }
  starGeo.setAttribute('position', new T.BufferAttribute(st, 3));
  const stars = new T.Points(starGeo, new T.PointsMaterial({ map: glowTex, color: '#cfe2ff', size: 0.12, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending }));
  scene.add(stars);

  // the shards, the shockwave and the bursts (made at the smash)
  let shards = [], burst = null, firework = null;
  const shock = add(sprite(ringTex, '#ffffff', 0), 0, mid, 0.05);
  const orb = add(sprite(glowTex, col, 0), 0, mid, 0); orb.scale.set(0.5, 0.5, 1);
  const core = add(new T.Mesh(new T.SphereGeometry(0.05, 20, 14), new T.MeshBasicMaterial({ color: '#ffffff' })), 0, mid, 0); core.visible = false;
  const trail = Array.from({ length: 22 }, (_, i) => add(sprite(glowTex, col, 0), 0, mid, 0));
  const trailPos = [];

  const makePoints = (n, colours, speed, gravity, sizePt) => {
    const g = new T.BufferGeometry(), pos = new Float32Array(n * 3), cl = new Float32Array(n * 3), v = [];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, b = Math.acos(2 * Math.random() - 1), s = speed * (0.4 + Math.random() * 0.6);
      v.push(new T.Vector3(Math.sin(b) * Math.cos(a) * s, Math.cos(b) * s, Math.sin(b) * Math.sin(a) * s));
      const c = new T.Color(colours[i % colours.length]); cl.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('color', new T.BufferAttribute(cl, 3));
    const p = new T.Points(g, new T.PointsMaterial({ map: glowTex, vertexColors: true, size: sizePt, transparent: true, opacity: 1, depthWrite: false, blending: T.AdditiveBlending }));
    scene.add(p);
    return { p, v, gravity, born: 0 };
  };
  const smash = () => {
    box.visible = false; aura.material.opacity = 0;
    const pieceMats = mats.length ? mats : [new T.MeshStandardMaterial({ color: col })];
    const n = lite ? 26 : 46;
    for (let i = 0; i < n; i++) {
      const s = 0.015 + Math.random() * 0.04, m = pieceMats[i % pieceMats.length].clone(); m.emissive = new T.Color(o.colour); m.emissiveIntensity = 0.9;
      const mesh = new T.Mesh(new T.BoxGeometry(s, s * (0.3 + Math.random()), s * (0.6 + Math.random() * 0.6)), m);
      mesh.position.set((Math.random() - 0.5) * 0.25, bb.min.y + Math.random() * boxH, (Math.random() - 0.5) * 0.2);
      const dir = mesh.position.clone().sub(new T.Vector3(0, mid * 0.6, 0)).normalize();
      scene.add(mesh);
      shards.push({ mesh, v: dir.multiplyScalar(1.4 + Math.random() * 2.2).add(new T.Vector3(0, 1.2 + Math.random() * 1.6, 0)), spin: new T.Vector3(Math.random() * 14, Math.random() * 14, Math.random() * 14) });
    }
    burst = makePoints(lite ? 120 : 240, ['#ffffff', o.colour, '#ffd27a'], 3.2, -2, 0.035); burst.p.position.set(0, mid, 0);
    shock.material.opacity = 1;
    o.sound?.('smash');
  };
  const pop = at => {
    firework = makePoints((lite ? 160 : 320) * (o.day === 24 ? 2.5 : 1), ['#ffffff', o.colour, '#ffd27a', o.colour], 4.5, -1.2, 0.09); firework.p.position.copy(at);
    o.sound?.('burst');
  };

  if (EffectComposer) {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new UnrealBloomPass(new T.Vector2(innerWidth / 2, innerHeight / 2), 0.7, 0.45, 0.78));
    composer.addPass(new OutputPass());
  }
  size(); addEventListener('resize', size);

  // ---- the clock: real time t, and the container's own time, which stands still in the freeze
  const t0 = performance.now();
  let skipped = false, smashed = false, launched = false, popped = false, lastHop = -1, riser = false, prev = 0;
  const opened = performance.now();
  ov.addEventListener('pointerdown', e => { if (!shown && !e.target.closest('.adx-card') && performance.now() - opened > 1000) { skipped = true; ov.classList.add('is-skip'); why('Skipped: tapped'); } });   // taps in the first second don't count (a double tap on the locker skipped it by accident)
  requestAnimationFrame(() => ov.classList.add('is-in'));
  const camPos = new T.Vector3(0, 0.38, 1.35), look = new T.Vector3(0, 0.14, 0);
  let shakeAmp = 0;

  const loop = now => {
    if (gone) return;
    raf = requestAnimationFrame(loop);
    let t = (now - t0) / 1000;
    if (skipped && t < CARD) t = CARD;
    if (PIN != null) t = Math.min(t, PIN);   // localhost preview: ?cut=2.5 holds the cutscene at 2.5 s, for screenshots
    const dt = Math.min(0.05, t - prev); prev = t;
    const ta = t < FREEZE ? t : t < SMASH ? FREEZE : t - HOLD;   // the container's clock
    // --- build-up (container time)
    if (!smashed) {
      // drop in
      const dk = clamp((ta - 0.15) / 0.5, 0, 1);
      let y = (1 - outBounce(dk)) * 0.7, rx = 0, rz = 0, sq = 0;
      // hops, closer together and bigger as it goes
      HOPS.forEach((h, i) => {
        const d = Math.max(0.09, 0.26 - i * 0.016), k = (ta - h) / d;
        if (k >= 0 && k <= 1) { const amp = 0.02 + i * 0.011, tilt = (i % 2 ? 1 : -1) * (0.05 + i * 0.018); y += amp * Math.sin(Math.PI * k); rz += tilt * Math.sin(Math.PI * k); rx += tilt * 0.5 * Math.sin(Math.PI * k); }
        if (k > 1 && k < 1 + 0.35 / d * 0.25) sq = Math.max(sq, (1 - (k - 1) / (0.35 / d * 0.25)) * (0.06 + i * 0.006));
        if (k >= 1 && i > lastHop) { lastHop = i; o.sound?.('thump', i); }
      });
      const jit = clamp((ta - 2.0) / 1.3, 0, 1) * 0.008;
      holder.position.set((Math.random() - 0.5) * jit, y + (Math.random() - 0.5) * jit, (Math.random() - 0.5) * jit);
      holder.rotation.set(rx, Math.max(0, ta - 3.0) * 1.5, rz);
      const swell = 1 + clamp((ta - 3.05) / 0.25, 0, 1) * 0.08;
      holder.scale.set(swell * (1 + sq * 0.6), swell * (1 - sq), swell * (1 + sq * 0.6));
      // the white pulses: slow at first, then faster and faster, then solid white
      const u = clamp((ta - 1.0) / 2.3, 0, 1), phase = Math.max(0, ta - 1.0) + 6.9 * u * u * u;
      const pulse = 0.5 - 0.5 * Math.cos(phase * Math.PI * 2), ramp = clamp((ta - 0.9) / 0.6, 0, 1);
      const white = pulse * ramp * 1.6 + clamp((ta - 3.0) / 0.3, 0, 1) * 4;
      for (const m of mats) m.emissiveIntensity = white;
      aura.material.opacity = clamp(white * 0.25, 0, 0.9); aura.scale.setScalar(0.8 + white * 0.25);
      rays.material.opacity = clamp((ta - 1.2) / 2, 0, 1) * 0.38; rays.rotation.z += dt * (0.2 + u * 1.2);
      rim.intensity = 4 + white * 5;
      if (!riser && ta > 1.0) { riser = true; o.sound?.('riser', FREEZE - 1.0); }
      // sparkles drawn inwards
      const sk = clamp((ta - 0.8) / 0.6, 0, 1);
      sparks.material.opacity = sk * 0.9;
      for (let i = 0; i < N; i++) {
        const s = seeds[i], k = ((t * (0.35 + u * 0.9) + s.ph) % 1), r = s.r * (1 - k);
        sp.set([Math.sin(s.b) * Math.cos(s.a) * r, mid + Math.cos(s.b) * r * 0.7, Math.sin(s.b) * Math.sin(s.a) * r], i * 3);
      }
      sparkGeo.attributes.position.needsUpdate = true;
      if (t >= SMASH) { smashed = true; smash(); shakeAmp = 0.06; flash.style.transition = 'none'; flash.style.opacity = '1'; requestAnimationFrame(() => { flash.style.transition = 'opacity .5s ease-out'; flash.style.opacity = '0'; }); sparks.visible = false; }
    }
    // --- after the smash
    if (smashed) {
      rays.material.opacity *= 0.95;
      for (const s of shards) {
        s.v.y -= 6 * dt; s.mesh.position.addScaledVector(s.v, dt);
        if (s.mesh.position.y < 0.01) { s.mesh.position.y = 0.01; s.v.y *= -0.35; s.v.x *= 0.7; s.v.z *= 0.7; s.spin.multiplyScalar(0.6); }
        s.mesh.rotation.x += s.spin.x * dt; s.mesh.rotation.y += s.spin.y * dt; s.mesh.rotation.z += s.spin.z * dt;
        s.mesh.material.emissiveIntensity = Math.max(0, s.mesh.material.emissiveIntensity - dt * 2.5);
      }
      const sk = clamp((t - SMASH) / 0.6, 0, 1);
      shock.scale.setScalar(0.2 + sk * 3.2); shock.material.opacity = 1 - sk;
      for (const b of [burst, firework]) {
        if (!b) continue;
        b.born += dt;
        const pos = b.p.geometry.attributes.position;
        for (let i = 0; i < b.v.length; i++) { b.v[i].multiplyScalar(1 - dt * 1.6); b.v[i].y += b.gravity * dt; pos.setXYZ(i, pos.getX(i) + b.v[i].x * dt, pos.getY(i) + b.v[i].y * dt, pos.getZ(i) + b.v[i].z * dt); }
        pos.needsUpdate = true; b.p.material.opacity = clamp(1.4 - b.born / 1.2, 0, 1);
      }
    }
    // --- the launch: up into the sky, the camera follows
    if (t >= LAUNCH && !popped) {
      if (!launched) { launched = true; core.visible = true; o.sound?.('launch'); }
      const k = clamp((t - LAUNCH) / (BURST - LAUNCH), 0, 1), y = mid + easeIn(k) * 3.6;
      orb.position.set(Math.sin(k * 9) * 0.05 * (1 - k), y, 0); core.position.copy(orb.position);
      orb.material.opacity = 1; orb.scale.setScalar(0.45 + Math.sin(t * 30) * 0.05);
      trailPos.unshift(orb.position.clone()); trailPos.length = Math.min(trailPos.length, trail.length * 2);
      trail.forEach((s, i) => { const p = trailPos[i * 2]; if (!p) return; s.position.copy(p); s.material.opacity = (1 - i / trail.length) * 0.7; s.scale.setScalar(0.32 * (1 - i / trail.length) + 0.04); });
      if (k >= 1) { popped = true; core.visible = false; orb.material.opacity = 0; trail.forEach(s => { s.material.opacity = 0; }); pop(orb.position.clone()); }
    }
    // camera: steady on the container, then it tilts up after the prize; stars come out
    const up = clamp((t - LAUNCH) / (BURST - LAUNCH + 0.3), 0, 1), e = up * up * (3 - 2 * up);
    const target = new T.Vector3(0, lerp(0.14, 3.4, e), 0);
    look.lerp(target, skipped ? 1 : 0.2);
    const pos = camPos.clone(); pos.z += lerp(0.25, 0, clamp(t / 0.8, 0, 1)) - clamp((ta - 1) / 2.3, 0, 1) * 0.25;
    stars.material.opacity = clamp((t - 3.8) / 0.8, 0, 1) * 0.9 * (skipped ? 1 : 1);
    shakeAmp *= 0.9;
    pos.x += (Math.random() - 0.5) * shakeAmp; pos.y += (Math.random() - 0.5) * shakeAmp;
    camera.position.copy(pos); camera.lookAt(look);
    if (t >= CARD) showCard();
    if (composer) composer.render(dt); else renderer.render(scene, camera);
  };
  raf = requestAnimationFrame(loop);
  finished.then(() => removeEventListener('resize', size));
  return finished;
}
