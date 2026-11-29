// The Advent locker room (S-53, the user's design, 29 Nov 2026): a bank of 24 steel lockers (8 across, 3 high) in a tiled changing room, made in
// Blender (tools/advent/build_models.py -> assets/advent/advent.glb) and drawn with three.js. Tap today's locker: the camera walks up to it, the
// handle turns, the door swings open and a light flickers on inside on a cardboard box (Coins), a chest (match items and looks) or a glowing
// package (the big prizes). Then the cutscene (js/advent-show.js) shakes it open and shows the prize.
//   mountLockerRoom(host, { doors, today, tier(item), iconUrl(item), open(day) -> Promise<{ item, amount }>, reveal(day, got) -> Promise, failed(err) })
//     -> { update(doors, today), open(day), destroy() } or null when WebGL or three.js can't be had (the flat calendar stays)
// Phones (narrow boxes) see four lockers across and swipe along the bank; it starts on today's locker. Desktop sees the whole bank and the camera
// leans a little with the mouse. Lite mode and reduced motion: no shadows, no bloom, no lean, and the walk-up is a cut.
import { loadThree } from './advent-three.js';

const CELL_W = 0.46, CELL_H = 0.56, COLS = 8, ROWS = 3, BASE = 0.15;
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const outBack = (t, s = 1.5) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

export const cellPos = day => { const i = day - 1, c = i % COLS, r = Math.floor(i / COLS); return { x: (c - (COLS - 1) / 2) * CELL_W, y: BASE + (ROWS - r - 0.5) * CELL_H }; };

// The engraved number on a brass plate.
function plateTexture(T, n, gold) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 138;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 256, 138);
  grad.addColorStop(0, gold ? '#f7d98a' : '#e2c06a'); grad.addColorStop(.5, gold ? '#d9a73a' : '#c49a45'); grad.addColorStop(1, gold ? '#f0c560' : '#a8823a');
  g.fillStyle = grad; g.fillRect(0, 0, 256, 138);
  g.font = '900 96px Archivo, "Arial Black", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  if ('fontStretch' in g) g.fontStretch = 'expanded';
  g.fillStyle = 'rgba(255,240,200,.55)'; g.fillText(String(n), 129, 74);   // the lit lower edge of the engraving
  g.fillStyle = '#2a1c06'; g.fillText(String(n), 128, 71);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; t.flipY = false;
  return t;
}

// White wall tiles with grey grout, and the floor's speckled tiles.
function tileTexture(T, { tile, grout, w = 512, h = 512, nx = 8, ny = 16, speckle = 0 }) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = grout; g.fillRect(0, 0, w, h);
  const tw = w / nx, th = h / ny;
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    const v = 0.94 + Math.random() * 0.06;
    g.fillStyle = tile; g.globalAlpha = 1; g.fillRect(x * tw + 2, y * th + 2, tw - 4, th - 4);
    g.fillStyle = `rgba(255,255,255,${(v - 0.94) * 3})`; g.fillRect(x * tw + 2, y * th + 2, tw - 4, (th - 4) * 0.4);
  }
  for (let i = 0; i < speckle; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * .25})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8;
  return t;
}

export function glowTexture(T, inner = 'rgba(255,255,255,1)', outer = 'rgba(0,0,0,0)') {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 62);   // ends inside the square, so stacked sprites never show their corners
  r.addColorStop(0, inner); r.addColorStop(0.25, inner.replace(/[\d.]+\)$/, '.55)')); r.addColorStop(1, outer);
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace;
  return t;
}

function iconTexture(T, url, onReady) {
  const t = new T.Texture(); t.colorSpace = T.SRGBColorSpace;
  const img = new Image(); img.onload = () => { const c = document.createElement('canvas'); c.width = c.height = 128; c.getContext('2d').drawImage(img, 8, 8, 112, 112); t.image = c; t.needsUpdate = true; onReady?.(); }; img.src = url;
  return t;
}

export async function mountLockerRoom(host, o) {
  let lib;
  try { lib = await loadThree(); } catch { return null; }
  const { T, GLTFLoader, RoomEnvironment, EffectComposer, RenderPass, UnrealBloomPass, OutputPass } = lib;
  const lite = document.documentElement.classList.contains('lite'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('reduce-motion');
  let renderer;
  try { renderer = new T.WebGLRenderer({ antialias: !lite, powerPreference: 'high-performance' }); } catch { return null; }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, lite ? 1.5 : 2));
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = !lite; renderer.shadowMap.type = T.PCFSoftShadowMap;
  const canvas = renderer.domElement; canvas.className = 'ad-3d';
  canvas.setAttribute('aria-hidden', 'true');
  host.append(canvas);

  const scene = new T.Scene();
  scene.background = new T.Color('#0a0f18');
  scene.fog = new T.Fog('#0a0f18', 5, 12);
  const pmrem = new T.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;
  const camera = new T.PerspectiveCamera(36, 1, 0.05, 40);

  // ---- the room
  const wallTex = tileTexture(T, { tile: '#2c3747', grout: '#141b26', nx: 8, ny: 16 }); wallTex.repeat.set(4, 2);
  const wall = new T.Mesh(new T.PlaneGeometry(14, 5), new T.MeshStandardMaterial({ map: wallTex, roughness: 0.3, metalness: 0, envMapIntensity: 0.25 }));
  wall.position.set(0, 2.5, -0.26); wall.receiveShadow = true; scene.add(wall);
  const floorTex = tileTexture(T, { tile: '#262c36', grout: '#151a21', nx: 8, ny: 8, speckle: 2500 }); floorTex.repeat.set(10, 6);
  const floor = new T.Mesh(new T.PlaneGeometry(14, 8), new T.MeshPhysicalMaterial({ map: floorTex, roughness: 0.22, metalness: 0.1, clearcoat: 0.6, clearcoatRoughness: 0.12, envMapIntensity: 0.3 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, 3.6); floor.receiveShadow = true; scene.add(floor);
  // plinth and top cap of the bank
  const paint = new T.MeshPhysicalMaterial({ color: '#1d4fa3', metalness: 0.2, roughness: 0.45, clearcoat: 0.8, clearcoatRoughness: 0.18, envMapIntensity: 0.4 });
  const plinth = new T.Mesh(new T.BoxGeometry(COLS * CELL_W + 0.02, BASE, 0.5), new T.MeshStandardMaterial({ color: '#141a24', roughness: 0.6, metalness: 0.4 }));
  plinth.position.set(0, BASE / 2, 0); plinth.receiveShadow = true; scene.add(plinth);
  const cap = new T.Mesh(new T.BoxGeometry(COLS * CELL_W + 0.06, 0.05, 0.54), paint);
  cap.position.set(0, BASE + ROWS * CELL_H + 0.025, 0); cap.castShadow = true; scene.add(cap);

  // ---- lights: soft fill, a key from the ceiling in front, a gold spot on locker 24
  // Lit as a modern dressing room (the user: "the lighting doesn't look very good", 29 Nov 2026): no single spotlight, but soft ceiling panels in front
  // (area lights: broad, even, long highlights on the glossy paint), a warm LED cove along the top of the lockers washing up the wall, a cool
  // vLeague-blue LED strip along the kickboard glowing on the floor, a faint fill, and one soft shadow-caster for the bench.
  scene.add(new T.HemisphereLight('#9fb8e6', '#0b0f16', 0.18));
  const area = (colour, power, w, h, pos, at) => { const l = new T.RectAreaLight(colour, power, w, h); l.position.set(...pos); l.lookAt(...at); scene.add(l); return l; };
  area('#fff1df', 3.2, 1.6, 0.3, [-1.0, 3.0, 1.5], [-0.8, 1.3, 0]);
  area('#fff1df', 3.2, 1.6, 0.3, [1.0, 3.0, 1.5], [0.8, 1.3, 0]);
  const TOP = BASE + ROWS * CELL_H + 0.05;
  area('#ffb469', 60, COLS * CELL_W, 0.08, [0, TOP + 0.04, 0.0], [0, TOP + 2, -0.5]);          // cove: up the wall
  area('#4d9dff', 22, COLS * CELL_W, 0.05, [0, 0.06, 0.3], [0, -0.6, 2.2]);                      // kickboard: out over the floor
  const strip = (colour, w, y, z) => { const m = new T.Mesh(new T.BoxGeometry(w, 0.012, 0.012), new T.MeshBasicMaterial({ color: colour })); m.position.set(0, y, z); scene.add(m); return m; };
  strip('#ffd9a8', COLS * CELL_W, TOP + 0.005, 0.24);
  strip('#8cc2ff', COLS * CELL_W, 0.03, 0.26);
  const key = new T.DirectionalLight('#fff6ea', 1.15);
  key.position.set(1.4, 4.2, 3.2); key.target.position.set(0, 0.6, 0.6); key.castShadow = !lite;
  key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0005; key.shadow.radius = 6;
  Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -1, near: 0.5, far: 10 });
  scene.add(key, key.target);
  // The room falls away into the dark at its edges and top, and soft contact shadows hold the bench and the bank to the floor.
  const shade = (w, h, inner, outer, radial = true) => {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
    const gr = radial ? g.createRadialGradient(128, 128, 0, 128, 128, 128) : g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, inner); gr.addColorStop(1, outer); g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    const t = new T.CanvasTexture(c);
    return new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
  };
  const vignette = shade(9, 5, 'rgba(5,8,14,0)', 'rgba(5,8,14,.92)'); vignette.position.set(0, 1.4, -0.25); vignette.renderOrder = 1; scene.add(vignette);
  const benchShadow = shade(2.2, 0.75, 'rgba(0,0,0,.55)', 'rgba(0,0,0,0)'); benchShadow.rotation.x = -Math.PI / 2; benchShadow.position.set(0.35, 0.002, 1.25); scene.add(benchShadow);
  const bankShadow = shade(COLS * CELL_W + 0.6, 0.9, 'rgba(0,0,0,.6)', 'rgba(0,0,0,0)', false); bankShadow.rotation.x = -Math.PI / 2; bankShadow.position.set(0, 0.002, 0.65); scene.add(bankShadow);
  const goldSpot = new T.SpotLight('#ffcf70', 9, 5, Math.PI / 14, 0.5, 1.2);
  const p24 = cellPos(24); goldSpot.position.set(p24.x + 0.2, 2.6, 1.4); goldSpot.target.position.set(p24.x, p24.y, 0.25);
  scene.add(goldSpot, goldSpot.target);
  const inLight = new T.PointLight('#ffe3a8', 0, 0.9, 1.6); scene.add(inLight);   // the light inside the locker being opened
  const callLight = new T.PointLight('#ffcf70', 0, 1.2, 1.5); scene.add(callLight);   // a warm glow on today's locker

  // ---- fairy lights along the top of the bank, twinkling
  const bulbs = [], bulbCols = ['#ff5a5a', '#ffd34d', '#5ad1ff', '#7dff8a', '#ff8af2'];
  const bulbGeo = new T.SphereGeometry(0.016, 10, 8);
  for (let i = 0; i < 34; i++) {
    const x = -1.86 + i * 0.113, sag = Math.sin((i % 6) / 6 * Math.PI) * 0.05;
    const m = new T.MeshStandardMaterial({ color: bulbCols[i % 5], emissive: bulbCols[i % 5], emissiveIntensity: 2.2, roughness: 0.3 });
    const b = new T.Mesh(bulbGeo, m); b.position.set(x, BASE + ROWS * CELL_H + 0.02 - sag, 0.29); scene.add(b);
    bulbs.push({ m, ph: Math.random() * 6.28, sp: 0.6 + Math.random() * 1.4 });
  }
  const wire = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(bulbs.map((b, i) => new T.Vector3(-1.86 + i * 0.113, BASE + ROWS * CELL_H + 0.035 - Math.sin((i % 6) / 6 * Math.PI) * 0.05, 0.29))), 120, 0.003, 4), new T.MeshBasicMaterial({ color: '#1b2b1b' }));
  scene.add(wire);

  // ---- the models
  const gltf = await new GLTFLoader().loadAsync('assets/advent/advent.glb').catch(() => null);
  if (!gltf) { renderer.dispose(); canvas.remove(); return null; }
  const M = n => gltf.scene.getObjectByName(n);
  const shadows = obj => obj.traverse(x => { if (x.isMesh) { x.castShadow = !lite; x.receiveShadow = !lite; } });
  const bench = M('bench').clone();
  { const bb = new T.Box3().setFromObject(bench), c = bb.getCenter(new T.Vector3()); bench.position.add(new T.Vector3(0.35 - c.x, -bb.min.y, 1.25 - c.z)); }   // placed by its own size (Blender's offset differs per model) shadows(bench); scene.add(bench);
  const glow = glowTexture(T);

  const lockers = new Map();
  const padlock = () => {
    const g = new T.Group(), steel = new T.MeshStandardMaterial({ color: '#9aa3ad', metalness: 1, roughness: 0.3 });
    const body = new T.Mesh(new T.BoxGeometry(0.05, 0.045, 0.02), new T.MeshStandardMaterial({ color: '#3a3f47', metalness: 0.8, roughness: 0.4 }));
    const shackle = new T.Mesh(new T.TorusGeometry(0.017, 0.004, 8, 20, Math.PI), steel); shackle.position.y = 0.022;
    g.add(body, shackle); return g;
  };
  for (let day = 1; day <= 24; day++) {
    const p = cellPos(day), gold = day === 24;
    const cell = M('cell').clone(); cell.position.add(new T.Vector3(p.x, p.y, 0));
    const door = M('door').clone(true); door.position.add(new T.Vector3(p.x, p.y, 0));
    const tint = new T.Color(gold ? '#d9a93a' : '#1d4fa3').offsetHSL(0, 0, (Math.random() - 0.5) * 0.03);
    const doorPaint = new T.MeshPhysicalMaterial({ color: tint, metalness: gold ? 0.95 : 0.2, roughness: gold ? 0.28 : 0.42 + Math.random() * 0.08, clearcoat: gold ? 0.4 : 0.85, clearcoatRoughness: 0.16 + Math.random() * 0.06, envMapIntensity: gold ? 0.9 : 0.4 });
    door.traverse(x => {
      if (!x.isMesh) return;
      const n = x.name || x.parent?.name || '';
      if (/plate/.test(n)) x.material = new T.MeshStandardMaterial({ map: plateTexture(T, day, gold), metalness: 0.85, roughness: 0.3, emissive: new T.Color('#ffcf70'), emissiveIntensity: 0 });
      else if (/door/.test(n) || x.material?.name === 'locker_paint') x.material = doorPaint;
    });
    cell.traverse(x => { if (x.isMesh && x.material?.name === 'locker_paint') x.material = doorPaint; });
    shadows(cell); shadows(door);
    const lock = padlock(); lock.visible = false;
    const handle = door.getObjectByName('handle');
    door.add(lock); lock.position.copy(handle.position).add(new T.Vector3(0, -0.07, 0.02));
    const decal = new T.Mesh(new T.PlaneGeometry(0.2, 0.2), new T.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    decal.position.set(p.x, p.y + 0.02, -0.21); decal.visible = false;
    const halo = new T.Sprite(new T.SpriteMaterial({ map: glow, color: '#ffcf70', transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending }));
    halo.scale.set(0.9, 0.9, 1); halo.position.set(p.x, p.y, 0.4);
    scene.add(cell, door, decal, halo);
    door.traverse(x => { x.userData.day = day; });
    lockers.set(day, { day, door, handle, lock, decal, halo, paint: doorPaint, plate: door.getObjectByName('plate'), angle: 0, want: 0, state: 'locked', p });
  }

  // ---- the three containers (one of each, moved into the locker being opened)
  const containers = {
    box: (() => { const g = new T.Group(); g.add(M('box').clone(), M('box_tape').clone()); return g; })(),
    chest: (() => { const g = new T.Group(); g.add(M('chest').clone(), M('chest_bands').clone(), M('chest_lock').clone(), M('chest_lid').clone(true)); return g; })(),
    pkg: (() => { const g = new T.Group(); g.add(M('pkg').clone(), M('pkg_lid').clone(true)); return g; })(),
  };
  Object.values(containers).forEach(g => { g.visible = false; shadows(g); scene.add(g); });

  // ---- bloom (not in lite mode)
  let composer = null, bloom = null;
  if (!lite) {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    bloom = new UnrealBloomPass(new T.Vector2(256, 256), 0.45, 0.4, 0.92);
    composer.addPass(bloom); composer.addPass(new OutputPass());
  }

  // ---- camera: framing, phone pan, mouse lean, the walk-up
  let W = 1, H = 1, narrow = false, panX = 0, panMax = 0, lean = { x: 0, y: 0 }, leanWant = { x: 0, y: 0 };
  const home = { pos: new T.Vector3(), look: new T.Vector3() };
  let shot = null;   // { from: {pos, look}, to: {pos, look}, t0, dur }
  const camAt = { pos: new T.Vector3(), look: new T.Vector3() };
  const frame = () => {
    const r = host.getBoundingClientRect(); W = Math.max(1, r.width); H = Math.max(1, r.height);
    renderer.setSize(W, H, false); composer?.setSize(W, H); bloom?.resolution.set(W / 2, H / 2);
    camera.aspect = W / H; camera.updateProjectionMatrix();
    const vt = Math.tan(T.MathUtils.degToRad(camera.fov / 2)), bankW = COLS * CELL_W + 0.3, bankH = ROWS * CELL_H + 0.5;
    const dH = (bankH / 2) / vt, dW = (bankW / 2) / (vt * camera.aspect);
    narrow = camera.aspect < 1.15;
    const d = narrow ? dH : Math.max(dH, dW);
    home.pos.set(0, BASE + ROWS * CELL_H / 2 + 0.12, d + 0.26); home.look.set(0, BASE + ROWS * CELL_H / 2 - 0.02, 0);
    panMax = narrow ? Math.max(0, (bankW - 2 * d * vt * camera.aspect) / 2) : 0;
    panX = clamp(panX, -panMax, panMax);
  };
  const ro = new ResizeObserver(frame); ro.observe(host); frame();
  const startOn = day => { if (narrow && day) panX = clamp(cellPos(day).x, -panMax, panMax); };

  // ---- state from the page
  let today = o.today, doors = o.doors || [];
  const apply = () => {
    for (const L of lockers.values()) {
      const d = doors.find(x => x.day === L.day) || { day: L.day };
      L.state = d.opened_at ? 'open' : d.day === today ? 'ready' : d.day < today ? 'missed' : 'locked';
      if (L.state !== 'opening') L.want = L.state === 'open' ? -1.95 : 0;
      L.lock.visible = L.state === 'missed';
      L.paint.color.offsetHSL(0, 0, 0);
      if (L.state === 'missed' && !L.dimmed) { L.paint.color.multiplyScalar(0.6); L.dimmed = true; }
      if (L.state === 'open' && d.item && L.decalItem !== d.item) {
        L.decal.material.map = iconTexture(T, o.iconUrl(d.item), () => { L.decal.material.needsUpdate = true; }); L.decal.material.needsUpdate = true; L.decal.material.opacity = 0.95; L.decal.material.color = new T.Color(o.tierColour(o.tier(d.item))); L.decal.visible = true; L.decalItem = d.item;
      }
    }
  };
  apply(); startOn(today);

  // ---- picking and panning
  const ray = new T.Raycaster(), ndc = new T.Vector2();
  let down = null, busy = false;
  const pick = e => {
    const r = canvas.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects([...lockers.values()].map(L => L.door), true)[0];
    return hit?.object.userData.day || null;
  };
  canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, pan: panX, moved: false }; });
  canvas.addEventListener('pointermove', e => {
    if (!narrow && e.pointerType === 'mouse' && !calm) { const r = canvas.getBoundingClientRect(); leanWant = { x: ((e.clientX - r.left) / r.width - 0.5), y: ((e.clientY - r.top) / r.height - 0.5) }; }
    if (!down || busy) return;
    const dx = e.clientX - down.x;
    if (Math.abs(dx) > 6) down.moved = true;
    if (narrow && down.moved) panX = clamp(down.pan - dx / W * 1.8, -panMax, panMax);
    canvas.style.cursor = pick(e) === today && lockers.get(today)?.state === 'ready' ? 'pointer' : '';
  });
  canvas.addEventListener('pointerup', e => {
    const was = down; down = null;
    if (!was || was.moved || busy) return;
    const day = pick(e);
    if (!day) return;
    const L = lockers.get(day);
    if (L.state === 'ready') openDoor(day);
    else if (L.state === 'open') o.show?.(day);
    else { rattle(L); o.nudge?.(day, L.state); }
  });
  canvas.addEventListener('pointerleave', () => { leanWant = { x: 0, y: 0 }; });

  const rattle = L => { L.rattle = performance.now(); };

  // ---- the walk-up and the door
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const glide = (to, dur) => new Promise(res => { shot = { from: { pos: camAt.pos.clone(), look: camAt.look.clone() }, to, t0: performance.now(), dur: calm ? 1 : dur, res }; });
  async function openDoor(day) {
    if (busy) return;
    const L = lockers.get(day);
    busy = true; L.state = 'opening'; canvas.style.cursor = '';
    const result = o.open(day).then(r => ({ ok: true, r }), err => ({ ok: false, err }));
    const p = L.p, inFront = { pos: new T.Vector3(p.x + 0.18, p.y + 0.1, narrow ? 1.75 : 1.55), look: new T.Vector3(p.x - 0.04, p.y - 0.04, 0) };
    await glide(inFront, 950);
    // shake the handle while the club's door is checked
    let res = await Promise.race([result, sleep(250).then(() => null)]);
    while (!res) { L.rattle = performance.now(); res = await Promise.race([result, sleep(400).then(() => null)]); }
    if (!res.ok) {
      L.rattle = performance.now(); await sleep(500);
      await glide({ pos: home.pos.clone().add(new T.Vector3(narrow ? panX : 0, 0, 0)), look: home.look.clone().add(new T.Vector3(narrow ? panX : 0, 0, 0)) }, 800);
      L.state = 'ready'; busy = false; o.failed?.(res.err); return;
    }
    const got = res.r, tier = o.tier(got.item);
    // the container waits inside, the handle turns, the door swings open, the light flickers on
    const C = containers[tier];
    C.position.set(p.x, p.y - CELL_H / 2 + 0.02, 0.0); C.rotation.set(0, -0.15, 0); C.scale.setScalar(0.82); C.visible = true;
    tintContainer(C, got.item);
    L.handleTurn = performance.now(); o.sound?.('latch');
    await sleep(calm ? 0 : 260);
    L.swing = performance.now(); L.want = -1.95; o.sound?.('creak');
    inLight.position.set(p.x, p.y + CELL_H / 2 - 0.08, 0.05); inLight.color.set(o.tierColour(tier)); L.flicker = performance.now();
    await sleep(calm ? 0 : 1250);
    C.userData.glowStart = performance.now();
    await sleep(calm ? 0 : 700);
    await o.reveal(day, got, tier, C);   // the cutscene; resolves when OK is pressed
    C.visible = false; inLight.intensity = 0;
    L.state = 'open';
    doors = doors.map(d => d.day === day ? { ...d, opened_at: new Date().toISOString(), item: got.item, amount: got.amount } : d);
    apply();
    await glide({ pos: home.pos.clone().add(new T.Vector3(narrow ? panX : 0, 0, 0)), look: home.look.clone().add(new T.Vector3(narrow ? panX : 0, 0, 0)) }, 1000);
    shot = null; busy = false;
  }
  // The package for the Golden Captain is gold all over.
  const tintContainer = (C, item) => {
    if (C !== containers.pkg) return;
    C.traverse(x => { if (x.isMesh && /pkg_paper/.test(x.material.name)) { x.material = x.material.clone(); x.material.name = 'pkg_paper'; x.material.color.set(item === 'golden_captain' ? '#d9a93a' : '#1f5fd1'); x.material.metalness = item === 'golden_captain' ? 0.9 : 0.2; } });
  };

  // ---- the loop
  let gone = false, raf = 0, last = performance.now(), visible = true;
  const io = new IntersectionObserver(es => { visible = es[0].isIntersecting; }); io.observe(canvas);
  camAt.pos.copy(home.pos); camAt.look.copy(home.look);
  const loop = now => {
    if (gone) return;
    raf = requestAnimationFrame(loop);
    if (!visible || document.hidden || document.querySelector('.adx')) { last = now; return; }   // (the cutscene has the screen)
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const s = now / 1000;
    // camera
    if (shot) {
      const k = clamp((now - shot.t0) / shot.dur, 0, 1), e = ease(k);
      camAt.pos.lerpVectors(shot.from.pos, shot.to.pos, e); camAt.look.lerpVectors(shot.from.look, shot.to.look, e);
      if (k >= 1 && shot.res) { const r = shot.res; shot.res = null; r(); }
    } else {
      const want = home.pos.clone(), look = home.look.clone();
      want.x += panX; look.x += panX;
      lean.x = lerp(lean.x, leanWant.x, 0.05); lean.y = lerp(lean.y, leanWant.y, 0.05);
      want.x += lean.x * 0.35; want.y -= lean.y * 0.2;
      if (!calm) { want.x += Math.sin(s * 0.3) * 0.02; want.y += Math.sin(s * 0.23) * 0.012; }   // a slow breath, so the room feels alive
      camAt.pos.lerp(want, busy ? 1 : 0.12); camAt.look.lerp(look, busy ? 1 : 0.12);
    }
    camera.position.copy(camAt.pos); camera.lookAt(camAt.look);
    // doors: spring towards their angle; a rattle shakes a shut one; today's glows
    for (const L of lockers.values()) {
      let a = L.want;
      if (L.swing) { const k = clamp((now - L.swing) / 1100, 0, 1); a = -1.95 * (calm ? 1 : outBack(k, 1.1)); if (k >= 1) L.swing = 0; }
      L.angle = L.swing ? a : lerp(L.angle, a, 0.2);
      let wob = 0;
      if (L.rattle && now - L.rattle < 450) { const k = (now - L.rattle) / 450; wob = Math.sin(k * 40) * 0.035 * (1 - k); }
      L.door.rotation.y = L.angle + wob;
      if (L.handle) {
        const hk = L.handleTurn ? clamp((now - L.handleTurn) / 260, 0, 1) : 0;
        L.handle.rotation.z = (L.state === 'open' || L.swing || L.handleTurn) ? -Math.PI / 2 * (L.state === 'open' && !L.handleTurn ? 1 : outBack(hk, 2)) : 0;
      }
      const ready = L.state === 'ready';
      const pulse = ready && !calm ? 0.5 + 0.5 * Math.sin(s * 3.2) : ready ? 0.7 : 0;
      L.halo.material.opacity = ready ? 0.25 + pulse * 0.45 : 0;
      if (ready) { callLight.position.set(L.p.x, L.p.y, 0.55); callLight.intensity = 0.6 + pulse * 1.2; }
      if (L.plate) L.plate.material.emissiveIntensity = ready ? 0.15 + pulse * 0.6 : 0;
      if (L.flicker) {
        const k = (now - L.flicker) / 1000, on = k > 0.55 || (k > 0.12 && k < 0.2) || (k > 0.3 && k < 0.42);
        inLight.intensity = on ? 1.1 : 0.08; if (k > 1) L.flicker = 0;
      }
    }
    // the container breathes its tier's colour once it has been seen
    for (const C of Object.values(containers)) {
      if (!C.visible || !C.userData.glowStart) continue;
      const k = (now - C.userData.glowStart) / 1000;
      C.position.y += Math.sin(k * 18) * 0.0006 * Math.min(1, k * 2);
      C.rotation.z = Math.sin(k * 23) * 0.012 * Math.min(1, k);
    }
    for (const b of bulbs) b.m.emissiveIntensity = calm ? 2 : 1.2 + 1.6 * (0.5 + 0.5 * Math.sin(s * b.sp + b.ph));
    if (composer) composer.render(dt); else renderer.render(scene, camera);
  };
  raf = requestAnimationFrame(loop);
  // localhost preview only: ?preview&advent=7&auto opens today's locker by itself (for screenshots of the animation)
  if (['localhost', '127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).has('auto')) setTimeout(() => { if (lockers.get(today)?.state === 'ready') openDoor(today); }, 400);

  return {
    update(nextDoors, nextToday) { doors = nextDoors; const moved = nextToday !== today; today = nextToday; if (!busy) { apply(); if (moved) startOn(today); } },
    open(day) { if (lockers.get(day)?.state === 'ready') openDoor(day); },
    busy: () => busy,
    canvas,
    destroy() { gone = true; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); renderer.dispose(); pmrem.dispose(); canvas.remove(); },
  };
}
