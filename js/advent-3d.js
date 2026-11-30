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

// The engraved number on a brass plate: satin brass and a bold black number (the user, 29 Nov 2026: "17 is impossible to see").
function plateTexture(T, n, gold) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 138;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 138);
  grad.addColorStop(0, gold ? '#f2d27e' : '#d9b665'); grad.addColorStop(1, gold ? '#d4a443' : '#b38d45');
  g.fillStyle = grad; g.fillRect(0, 0, 256, 138);
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? '255,240,200' : '90,60,20'},${Math.random() * .06})`; g.fillRect(Math.random() * 256, Math.random() * 138, 1 + Math.random() * 30, 1); }   // brushed
  g.strokeStyle = 'rgba(60,40,10,.45)'; g.lineWidth = 4; g.strokeRect(4, 4, 248, 130);
  g.font = '900 100px "Arial Black", Archivo, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  // a dark enamel inset inside the brass rim, with a white number (the user, 29 Nov 2026: white numbers, easy to read)
  g.fillStyle = '#16120c'; g.beginPath(); g.roundRect(14, 14, 228, 110, 8); g.fill();
  g.fillStyle = 'rgba(0,0,0,.5)'; g.fillText(String(n), 130, 76);
  g.fillStyle = '#ffffff'; g.fillText(String(n), 128, 72);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; t.flipY = false;
  // the glow map: only the number, so it stays readable on a locker in shadow without the brass glowing
  const e = document.createElement('canvas'); e.width = 256; e.height = 138; const h = e.getContext('2d');
  h.fillStyle = '#000'; h.fillRect(0, 0, 256, 138); h.font = g.font; h.textAlign = 'center'; h.textBaseline = 'middle'; h.fillStyle = '#fff'; h.fillText(String(n), 128, 72);
  t.userData.glow = new T.CanvasTexture(e); t.userData.glow.flipY = false;
  return t;
}
// Today's door: a neon green outline round the doorway (the user, 29 Nov 2026). A crisp line with a soft glow, drawn once.
function neonTexture(T) {
  const W = 256, H = 320, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  g.strokeStyle = '#39ff6a'; g.lineJoin = 'round';
  for (const [w, a, b] of [[22, .10, 26], [12, .25, 14], [5, .9, 6], [2, 1, 0]]) { g.globalAlpha = a; g.lineWidth = w; g.shadowColor = '#39ff6a'; g.shadowBlur = b; g.beginPath(); g.roundRect(24, 24, W - 48, H - 48, 10); g.stroke(); }
  g.globalAlpha = 1; g.shadowBlur = 0; g.strokeStyle = '#b8ffcb'; g.lineWidth = 1.5; g.beginPath(); g.roundRect(24, 24, W - 48, H - 48, 10); g.stroke();   // the hot core of the tube
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
}

// Worn powder coat (roughness and bump): fine orange peel, an uneven sheen, faint vertical scuffs. Grey, used as a map, not a colour.
function wearTexture(T) {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d');
  g.fillStyle = '#9a9a9a'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 60; i++) { const r = 40 + Math.random() * 120, x = Math.random() * 512, y = Math.random() * 512, gr = g.createRadialGradient(x, y, 0, x, y, r), v = Math.random() < .5 ? 0 : 255; gr.addColorStop(0, `rgba(${v},${v},${v},.08)`); gr.addColorStop(1, `rgba(${v},${v},${v},0)`); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
  for (let i = 0; i < 26000; i++) { const v = Math.random() < .5 ? 0 : 255; g.fillStyle = `rgba(${v},${v},${v},${Math.random() * .12})`; g.fillRect(Math.random() * 512, Math.random() * 512, 1.5, 1.5); }   // orange peel
  for (let i = 0; i < 70; i++) { g.strokeStyle = `rgba(255,255,255,${.08 + Math.random() * .14})`; g.lineWidth = .6 + Math.random(); const x = Math.random() * 512, y = Math.random() * 512, l = 10 + Math.random() * 60; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - .5) * 6, y + l); g.stroke(); }   // scuffs
  const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; return t;
}
// Wood grain: long wavy bands, darker late-wood lines, a fine fibre.
function woodTexture(T, dark, light) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d');
  g.fillStyle = light; g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 46; i++) {
    const y0 = Math.random() * 256, a = 2 + Math.random() * 7, f = .004 + Math.random() * .01, ph = Math.random() * 6;
    g.strokeStyle = dark; g.globalAlpha = .15 + Math.random() * .35; g.lineWidth = .8 + Math.random() * 3;
    g.beginPath(); for (let x = 0; x <= 512; x += 8) g.lineTo(x, y0 + Math.sin(x * f + ph) * a + Math.sin(x * f * 3.1) * a * .3); g.stroke();
  }
  g.globalAlpha = 1;
  for (let i = 0; i < 5000; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * .06})`; g.fillRect(Math.random() * 512, Math.random() * 256, 4 + Math.random() * 14, 1); }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; return t;
}
// Polished concrete: soft mottling and specks.
function concreteTexture(T) {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d');
  g.fillStyle = '#3e3c39'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 140; i++) { const r = 20 + Math.random() * 90, x = Math.random() * 512, y = Math.random() * 512, gr = g.createRadialGradient(x, y, 0, x, y, r), v = Math.random() < .5 ? '20,20,18' : '120,116,108'; gr.addColorStop(0, `rgba(${v},.12)`); gr.addColorStop(1, `rgba(${v},0)`); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
  for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? '0,0,0' : '200,196,188'},${Math.random() * .15})`; g.fillRect(Math.random() * 512, Math.random() * 512, 1.4, 1.4); }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; return t;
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
  const img = new Image(); img.onload = () => { const c = document.createElement('canvas'); c.width = c.height = 256; c.getContext('2d').drawImage(img, 16, 16, 224, 224); t.image = c; t.needsUpdate = true; onReady?.(); }; img.src = url;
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
  renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.2;
  renderer.shadowMap.enabled = !lite; renderer.shadowMap.type = T.VSMShadowMap;   // blurred, soft-edged shadows (PCF's were knife-sharp)
  const canvas = renderer.domElement; canvas.className = 'ad-3d';
  canvas.setAttribute('aria-hidden', 'true');
  host.append(canvas);

  const scene = new T.Scene();
  scene.background = new T.Color('#07090d');
  scene.fog = new T.Fog('#07090d', 6, 13);
  // Reflections only for the metals (brass, chrome, gold): an environment on everything lit the whole room evenly, which is what made it look flat.
  const pmrem = new T.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;
  const camera = new T.PerspectiveCamera(24, 1, 0.05, 40);
  const wear = wearTexture(T);

  // ---- the room (lit like the Blender look render, tools/advent/render_look.py, which the user signed off on 29 Nov 2026)
  const wall = new T.Mesh(new T.PlaneGeometry(14, 5), new T.MeshStandardMaterial({ color: '#15181e', roughness: 0.9 }));
  wall.position.set(0, 2.5, -0.26); wall.receiveShadow = true; scene.add(wall);
  const floorTex = concreteTexture(T); floorTex.repeat.set(5, 3);
  const floor = new T.Mesh(new T.PlaneGeometry(14, 8), new T.MeshPhysicalMaterial({ map: floorTex, roughness: 0.32, clearcoat: 0.4, clearcoatRoughness: 0.2 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, 3.6); floor.receiveShadow = true; scene.add(floor);
  const paint = new T.MeshStandardMaterial({ color: '#1d4fa3', roughness: 0.82, roughnessMap: wear });
  const dark = new T.MeshStandardMaterial({ color: '#16181d', roughness: 0.6 });
  const plinth = new T.Mesh(new T.BoxGeometry(COLS * CELL_W - 0.04, BASE - 0.03, 0.4), dark);   // set back under the lip, so the LED hides beneath it
  plinth.position.set(0, (BASE - 0.03) / 2 + 0.03, -0.04); plinth.receiveShadow = true; scene.add(plinth);
  const cap = new T.Mesh(new T.BoxGeometry(COLS * CELL_W + 0.04, 0.03, 0.56), dark);
  cap.position.set(0, BASE + ROWS * CELL_H + 0.015, 0); cap.castShadow = true; scene.add(cap);
  // the blue LED under the bank: hidden, only its glow on the floor shows
  const floorGlow = (() => {
    const c = document.createElement('canvas'); c.width = 16; c.height = 128; const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0, 'rgba(70,140,255,.32)'); gr.addColorStop(0.3, 'rgba(60,120,255,.1)'); gr.addColorStop(1, 'rgba(60,120,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 16, 128);
    const m = new T.Mesh(new T.PlaneGeometry(COLS * CELL_W - 0.04, 0.9), new T.MeshBasicMaterial({ map: new T.CanvasTexture(c), transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
    m.rotation.x = -Math.PI / 2; m.position.set(0, 0.003, 0.18 + 0.45); return m;
  })();
  scene.add(floorGlow);
  const ledLine = new T.Mesh(new T.BoxGeometry(COLS * CELL_W - 0.06, 0.006, 0.006), new T.MeshBasicMaterial({ color: '#3f7fd8' }));
  ledLine.position.set(0, 0.026, 0.16); scene.add(ledLine);

  // ---- lights: one downlight on today's locker, which it and its plate catch most while the rest of the bank falls away into the dark
  // (the user: "the lighting has no logic", when every locker looked lit on its own); a faint cool rim from the right; a whisper of fill.
  scene.add(new T.HemisphereLight('#9fb4dc', '#1a1a1e', 0.55));   // stands in for the light that bounces round a real room (the user: "a bit dark")
  const key = new T.SpotLight('#ffe9cf', 34, 8, Math.PI / 6, 0.95, 2);
  key.castShadow = !lite; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0006; key.shadow.radius = 10; key.shadow.blurSamples = 16;
  scene.add(key, key.target);
  const aimKey = day => { const p = cellPos(day || 12); key.position.set(p.x + 0.1, 2.3, 2.3); key.target.position.set(p.x, p.y - 0.05, 0.25); };   // out in the room, so open doors above can't shade today's locker
  const rim = new T.DirectionalLight('#c6dbff', 0.2); rim.position.set(4, 1.6, 0.4); scene.add(rim);
  const fill = new T.DirectionalLight('#ffe8d4', 0.45); fill.position.set(0.8, 2.2, 4);   // enough to show the bench's grain scene.add(fill);
  const goldSpot = new T.SpotLight('#ffcf70', 0.7, 4, Math.PI / 12, 0.8, 2);
  const p24 = cellPos(24); goldSpot.position.set(p24.x + 0.2, 2.5, 1.3); goldSpot.target.position.set(p24.x, p24.y, 0.25);
  scene.add(goldSpot, goldSpot.target);
  const inLight = new T.PointLight('#ffb45e', 0, 0.9, 1.6); scene.add(inLight);   // the light inside the locker being opened
  const callLight = new T.PointLight('#ffcf70', 0, 1.0, 2); scene.add(callLight);   // a warm glow on today's locker
  // The room falls away into the dark at its edges.
  const shade = (w, h, inner, outer, radial = true) => {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
    const gr = radial ? g.createRadialGradient(128, 128, 0, 128, 128, 128) : g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, inner); gr.addColorStop(1, outer); g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    const t = new T.CanvasTexture(c);
    return new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
  };
  const bankShadow = shade(COLS * CELL_W + 0.6, 0.6, 'rgba(0,0,0,.55)', 'rgba(0,0,0,0)', false); bankShadow.rotation.x = -Math.PI / 2; bankShadow.position.set(0, 0.002, 0.5); scene.add(bankShadow);

  // ---- fairy lights on a thin wire along the front edge of the top, twinkling
  const bulbs = [], bulbCols = ['#ff5a5a', '#ffd34d', '#6bb8ff', '#6bff9a', '#ff8ae6'], TOPY = BASE + ROWS * CELL_H + 0.035;
  const bulbGeo = new T.SphereGeometry(0.012, 10, 8), wirePts = [];
  for (let i = 0; i < 34; i++) {
    const x = -COLS * CELL_W / 2 + i * COLS * CELL_W / 33, sag = 0.05 * Math.sin(Math.PI * ((i % 6) / 5));
    const m = new T.MeshStandardMaterial({ color: bulbCols[i % 5], emissive: bulbCols[i % 5], emissiveIntensity: 2.2, roughness: 0.3 });
    const b = new T.Mesh(bulbGeo, m); b.position.set(x, TOPY - sag, 0.285); scene.add(b);
    wirePts.push(new T.Vector3(x, TOPY - sag + 0.014, 0.285));
    bulbs.push({ m, ph: Math.random() * 6.28, sp: 0.6 + Math.random() * 1.4 });
  }
  const wire = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(wirePts), 160, 0.0014, 4), new T.MeshBasicMaterial({ color: '#141414' }));
  scene.add(wire);

  // ---- the models
  const gltf = await new GLTFLoader().loadAsync('assets/advent/advent.glb').catch(() => null);
  if (!gltf) { renderer.dispose(); canvas.remove(); return null; }
  const M = n => gltf.scene.getObjectByName(n);
  const shadows = obj => obj.traverse(x => { if (x.isMesh) { x.castShadow = !lite; x.receiveShadow = !lite; } });
  const bench = M('bench').clone();
  const benchWood = new T.MeshStandardMaterial({ map: woodTexture(T, '#8a5a2b', '#d8a86a'), roughness: 0.5 });
  bench.traverse(x => { if (x.isMesh && x.material?.name === 'wood') x.material = benchWood; });
  { const bb = new T.Box3().setFromObject(bench), c = bb.getCenter(new T.Vector3()); bench.position.add(new T.Vector3(0.35 - c.x, -bb.min.y, 1.35 - c.z)); }   // placed by its own size (Blender's offset differs per model)
  shadows(bench); scene.add(bench);
  const glow = glowTexture(T);

  const lockers = new Map();
  const padlock = () => {
    const g = new T.Group(), steel = new T.MeshStandardMaterial({ color: '#9aa3ad', metalness: 1, roughness: 0.3 });
    const body = new T.Mesh(new T.BoxGeometry(0.05, 0.045, 0.02), new T.MeshStandardMaterial({ color: '#3a3f47', metalness: 0.8, roughness: 0.4 }));
    const shackle = new T.Mesh(new T.TorusGeometry(0.017, 0.004, 8, 20, Math.PI), steel); shackle.position.y = 0.022;
    g.add(body, shackle); return g;
  };
  const doorBox = new T.Box3().setFromObject(M('door')), doorSize = doorBox.getSize(new T.Vector3()), doorMid = doorBox.getCenter(new T.Vector3());
  const neonTex = neonTexture(T);
  for (let day = 1; day <= 24; day++) {
    const p = cellPos(day), gold = day === 24;
    const cell = M('cell').clone(); cell.position.add(new T.Vector3(p.x, p.y, 0));
    const door = M('door').clone(true); door.position.add(new T.Vector3(p.x, p.y, 0));
    const tint = new T.Color(gold ? '#d9a93a' : '#1d4fa3').offsetHSL(0, (Math.random() - 0.5) * 0.04, (Math.random() - 0.5) * 0.04);   // no two doors quite the same tone
    const doorPaint = gold ? new T.MeshStandardMaterial({ color: tint, metalness: 0.8, roughness: 0.45, roughnessMap: wear, envMap: envTex, envMapIntensity: 0.3 })
      : new T.MeshStandardMaterial({ color: tint, roughness: 0.82, roughnessMap: wear, bumpMap: wear, bumpScale: 0.3 });   // matte powder coat (the user: "too shiny")
    door.traverse(x => {
      if (!x.isMesh) return;
      const n = x.name || x.parent?.name || '';
      if (/plate/.test(n)) { const map = plateTexture(T, day, gold); x.material = new T.MeshStandardMaterial({ map, metalness: 0.45, roughness: 0.5, emissive: new T.Color('#ffffff'), emissiveMap: map.userData.glow, emissiveIntensity: 0.35 }); }   // a whisper of glow so a number in shadow keeps its contrast   // lit by the room like everything else: bright under the downlight, dim in shadow (the user, twice: plates that all glow the same have no logic)
      else if (/handle|hinge/.test(n) || x.material?.name === 'chrome') { x.material = x.material.clone(); x.material.envMap = envTex; x.material.envMapIntensity = 0.5; }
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
    // neon frame: a little larger than the door (the texture's line sits 24 px in from its edge), just in front of the doorway, fixed to the frame
    const neon = new T.Mesh(new T.PlaneGeometry(doorSize.x * 256 / 208, doorSize.y * 320 / 272), new T.MeshBasicMaterial({ map: neonTex, color: new T.Color(0.6, 1.5, 0.75), transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false }));
    neon.position.set(p.x + doorMid.x, p.y + doorMid.y, doorBox.max.z + 0.012); neon.visible = false;
    scene.add(cell, door, decal, halo, neon);
    door.traverse(x => { x.userData.day = day; });
    lockers.set(day, { day, door, handle, lock, decal, halo, neon, paint: doorPaint, openAng: -(1.0 + Math.random() * 1.1), plate: door.getObjectByName('plate'), angle: 0, want: 0, state: 'locked', p });
  }

  // ---- the three containers (one of each, moved into the locker being opened)
  const containers = {
    box: (() => { const g = new T.Group(); g.add(M('box').clone(), M('box_tape').clone()); return g; })(),
    chest: (() => { const g = new T.Group(); g.add(M('chest').clone(), M('chest_bands').clone(), M('chest_lock').clone(), M('chest_lid').clone(true)); return g; })(),
    pkg: (() => { const g = new T.Group(); g.add(M('pkg').clone(), M('pkg_lid').clone(true)); return g; })(),
  };
  const chestWood = new T.MeshStandardMaterial({ map: woodTexture(T, '#2e170a', '#7a4522'), roughness: 0.5 });
  Object.values(containers).forEach(g => { g.visible = false; shadows(g); scene.add(g);
    g.traverse(x => { if (!x.isMesh) return; if (x.material?.name === 'chest_wood') x.material = chestWood; else if (x.material?.metalness > 0.5) { x.material = x.material.clone(); x.material.envMap = envTex; x.material.envMapIntensity = 0.7; } }); });

  // ---- bloom (not in lite mode)
  let composer = null, bloom = null;
  if (!lite) {
    // drawn off-screen with 4x multisampling: without it the composer drops the canvas's smoothing and every edge goes jagged
    composer = new EffectComposer(renderer, new T.WebGLRenderTarget(1, 1, { samples: 4, type: T.HalfFloatType }));
    composer.addPass(new RenderPass(scene, camera));
    bloom = new UnrealBloomPass(new T.Vector2(256, 256), 0.55, 0.5, 0.85);
    composer.addPass(bloom); composer.addPass(new OutputPass());
  }

  // ---- camera: framing, phone pan, mouse lean, the walk-up
  let W = 1, H = 1, narrow = false, panX = 0, panMax = 1.65, lean = { x: 0, y: 0 }, leanWant = { x: 0, y: 0 };
  const home = { pos: new T.Vector3(), look: new T.Vector3() };
  let shot = null;   // { from: {pos, look}, to: {pos, look}, t0, dur }
  const camAt = { pos: new T.Vector3(), look: new T.Vector3() };
  // The camera stands in the room to the right of the locker it looks at, a little below its middle (a 50 mm lens, as in the render),
  // so the bank runs away to the left. Narrow screens widen the lens until about three lockers fit across.
  const DIST = 4.9;
  let focusY = 0.97;   // phones look at today's row; wider screens see the whole height of the bank
  const homeAt = x => narrow ? { pos: new T.Vector3(x + 0.7, focusY - 0.05, DIST), look: new T.Vector3(x + 0.05, focusY, 0) } : { pos: new T.Vector3(x + 1.5, 0.9, DIST), look: new T.Vector3(x + 0.12, 0.97, 0) };
  const frame = () => {
    const r = host.getBoundingClientRect(); W = Math.max(1, r.width); H = Math.max(1, r.height);
    renderer.setSize(W, H, false); composer?.setSize(W, H); bloom?.resolution.set(W / 2, H / 2);
    camera.aspect = W / H;
    narrow = camera.aspect < 1.15;
    const needW = narrow ? 1.45 : 2.6;                      // metres across the bank that must fit
    const fromW = 2 * Math.atan((needW / 2) / DIST / camera.aspect) * 180 / Math.PI;
    camera.fov = Math.max(23, fromW); camera.updateProjectionMatrix();
    panX = clamp(panX, -panMax, panMax);
  };
  const ro = new ResizeObserver(frame); ro.observe(host); frame();
  const startOn = day => { if (day) { panX = clamp(cellPos(day).x, -panMax, panMax); focusY = clamp(cellPos(day).y, 0.75, 1.3); } aimKey(day); };

  // ---- state from the page
  let today = o.today, doors = o.doors || [];
  const apply = () => {
    for (const L of lockers.values()) {
      const d = doors.find(x => x.day === L.day) || { day: L.day };
      L.state = d.opened_at ? 'open' : d.day === today ? 'ready' : d.day < today ? 'missed' : 'locked';
      if (L.state !== 'opening') L.want = L.state === 'open' ? L.openAng : 0;   // doors left open hang at all sorts of angles
      L.lock.visible = L.state === 'missed';
      L.paint.color.offsetHSL(0, 0, 0);
      if (L.state === 'missed' && !L.dimmed) { L.paint.color.multiplyScalar(0.6); L.dimmed = true; }
      if (L.state === 'open' && d.item && L.decalItem !== d.item) {
        L.decal.material.map = iconTexture(T, o.iconUrl(d.item), () => { L.decal.material.needsUpdate = true; }); L.decal.material.needsUpdate = true; L.decal.material.opacity = 0.95; L.decal.material.color = new T.Color('#ffffff'); L.decal.visible = true; L.decalItem = d.item;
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
    if (down.moved) panX = clamp(down.pan - dx / W * (narrow ? 1.8 : 2.6), -panMax, panMax);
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
  // Door 24 (the user, 29 Nov 2026: "fully insane", from the tap on): the room drops to dark, gold spotlights sweep and strobe over the bank,
  // the picture shakes as the camera walks up, then the door bursts open in a white-gold flash with confetti. A layer over the canvas.
  function grandFx() {
    const fx = document.createElement('div'); fx.className = 'ad-gfx'; fx.setAttribute('aria-hidden', 'true');   // over the whole screen, so nothing hides it (the user: "I still cannot see anything")
    fx.innerHTML = '<i class="ad-gfx-dark"></i>' + Array.from({ length: 7 }, (_, i) => `<i class="ad-gfx-beam" style="--i:${i}"></i>`).join('') + '<i class="ad-gfx-rim"></i>'
      + '<i class="ad-gfx-strobe"></i><i class="ad-gfx-flash"></i>'
      + Array.from({ length: 70 }, (_, i) => `<i class="ad-gfx-conf" style="--a:${Math.round(Math.random() * 360)}deg;--v:${(28 + Math.random() * 40).toFixed(0)}vmin;--d:${(Math.random() * .25).toFixed(2)}s;--r:${Math.round(Math.random() * 900 - 450)}deg;--c:${['#ffd56b', '#fff1b8', '#e9b23a', '#ffffff', '#ffb347'][i % 5]}"></i>`).join('');
    document.body.append(fx);
    return fx;
  }
  async function openDoor(day) {
    if (busy) return;
    const L = lockers.get(day);
    busy = true; L.state = 'opening'; canvas.style.cursor = '';
    const grand = day === 24 && !calm, keyWas = key.intensity, goldWas = goldSpot.intensity;
    let fx = null;
    if (grand) { fx = grandFx(); canvas.classList.add('ad-shake'); key.intensity = keyWas * 0.25; goldSpot.intensity = 6; o.sound?.('riser', 2.4); }
    const result = o.open(day).then(r => ({ ok: true, r }), err => ({ ok: false, err }));
    const p = L.p, inFront = { pos: new T.Vector3(p.x + 0.18, p.y + 0.1, narrow ? 1.75 : 1.55), look: new T.Vector3(p.x - 0.04, p.y - 0.04, 0) };
    await glide(inFront, 950);
    // shake the handle while the club's door is checked
    let res = await Promise.race([result, sleep(250).then(() => null)]);
    while (!res) { L.rattle = performance.now(); res = await Promise.race([result, sleep(400).then(() => null)]); }
    if (!res.ok) {
      L.rattle = performance.now(); await sleep(500);
      await glide(homeAt(panX), 800);
      L.state = 'ready'; busy = false; o.failed?.(res.err); return;
    }
    const got = res.r, tier = o.tier(got.item);
    // the container waits inside, the handle turns, the door swings open, the light flickers on
    const C = containers[tier];
    C.position.set(p.x, p.y - CELL_H / 2 + 0.02, 0.0); C.rotation.set(0, -0.15, 0); C.scale.setScalar(0.82); C.visible = true;
    tintContainer(C, got.item);
    if (fx) { fx.classList.add('is-burst'); canvas.classList.replace('ad-shake', 'ad-shake-hard'); o.sound?.('smash'); goldSpot.intensity = 14; }
    L.handleTurn = performance.now(); o.sound?.('latch');
    await sleep(calm ? 0 : 260);
    L.swing = performance.now(); L.want = -1.95; o.sound?.('creak');
    inLight.position.set(p.x, p.y + CELL_H / 2 - 0.08, 0.05); inLight.color.set(o.tierColour(tier)); L.flicker = performance.now();
    await sleep(calm ? 0 : 1250);
    C.userData.glowStart = performance.now();
    await sleep(calm ? 0 : 700);
    await o.reveal(day, got, tier, C);   // the cutscene; resolves when OK is pressed
    C.visible = false; inLight.intensity = 0;
    if (fx) { fx.remove(); canvas.classList.remove('ad-shake', 'ad-shake-hard'); key.intensity = keyWas; goldSpot.intensity = goldWas; }
    L.state = 'open';
    doors = doors.map(d => d.day === day ? { ...d, opened_at: new Date().toISOString(), item: got.item, amount: got.amount } : d);
    apply();
    await glide(homeAt(panX), 1000);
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
  { const h = homeAt(panX); camAt.pos.copy(h.pos); camAt.look.copy(h.look); }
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
      const h = homeAt(panX), want = h.pos, look = h.look;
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
      L.halo.material.opacity = ready ? 0.08 + pulse * 0.16 : 0;
      L.neon.visible = (ready || L.state === 'opening') && L.angle > -0.05; L.neon.material.opacity = ready ? 0.85 + pulse * 0.15 : 1;   // stays lit through the walk-up, off as the door swings
      if (ready) { callLight.position.set(L.p.x, L.p.y - 0.18, 0.7); callLight.intensity = 0.04 + pulse * 0.1; }
      // (the plate keeps its faint backlight; a pulse on it washed today's number out)
      if (L.flicker) {
        const k = (now - L.flicker) / 1000, on = k > 0.55 || (k > 0.12 && k < 0.2) || (k > 0.3 && k < 0.42);
        inLight.intensity = on ? 1.4 : 0.08; if (k > 1) L.flicker = 0;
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
  if ((['localhost', '127.0.0.1'].includes(location.hostname) || /^(192\.168\.\d+|10\.\d+\.\d+)\.\d+$/.test(location.hostname)) && new URLSearchParams(location.search).has('auto')) setTimeout(() => { if (lockers.get(today)?.state === 'ready') openDoor(today); }, 400);

  return {
    update(nextDoors, nextToday) { doors = nextDoors; const moved = nextToday !== today; today = nextToday; if (!busy) { apply(); if (moved) startOn(today); } },
    open(day) { if (lockers.get(day)?.state === 'ready') openDoor(day); },
    busy: () => busy,
    canvas,
    destroy() { gone = true; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); renderer.dispose(); pmrem.dispose(); envTex.dispose(); canvas.remove(); },
  };
}
