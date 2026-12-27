// S-64: kit designs in the league bot's chat (js/ask.js). The bot plans a design, the manager taps Make it, the `ask` Edge Function paints it
// (supabase/functions/ask/kitart.ts) and it shows here on a player who can be turned. Nothing changes a kit from here: Open in Kits hands the picture
// to the Kits page, where it's saved like any uploaded design. A chat message with a design has m.kit =
//   { slot, brief, change, art, prompt, seed }     art: the finished flat picture (data URL), only once it's made
//   kitCard(m, i, state)      the card's HTML. state: { busy, latest }
//   mountKits(log, chat)      draws the players into the cards on the page
//   finishArt(url)            the painter's picture as a kit: the template's exact size, with the two edges blended so the back has no join
//   lastDesign(chat)          the newest finished design, for a change to it
//   handOver(kit) / takeOver()   the design, from the chat to the Kits page, once
import { TEX_W, TEX_H, SLOTS, drawKitFront } from './kit.js';
import { esc } from './member.js';

const HAND = 'vleague-kit-design', BLEND = 0.035;   // how far in from each edge the back seam is blended
const slotName = s => SLOTS.find(x => x[0] === s)?.[1] || 'New';
const picture = url => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('The picture couldn’t be read.')); i.src = url; });
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

export async function finishArt(url) {
  const img = await picture(url), out = canvas(TEX_W, TEX_H), g = out.getContext('2d');
  g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, TEX_W, TEX_H);
  // Each edge fades into a mirror image of the other one, half and half where they meet, so they match at the back.
  const w = Math.round(TEX_W * BLEND), flip = canvas(TEX_W, TEX_H), f = flip.getContext('2d');
  f.translate(TEX_W, 0); f.scale(-1, 1); f.drawImage(out, 0, 0); f.setTransform(1, 0, 0, 1, 0, 0);
  const fade = f.createLinearGradient(0, 0, TEX_W, 0);
  for (const [at, a] of [[0, 0.5], [w / TEX_W, 0], [1 - w / TEX_W, 0], [1, 0.5]]) fade.addColorStop(at, `rgba(0,0,0,${a})`);
  f.globalCompositeOperation = 'destination-in'; f.fillStyle = fade; f.fillRect(0, 0, TEX_W, TEX_H);
  g.drawImage(flip, 0, 0);
  return out.toDataURL('image/jpeg', 0.9);
}

export const lastDesign = chat => [...chat].reverse().find(m => m.kit?.art)?.kit || null;

export function kitCard(m, i, { busy = false, latest = false } = {}) {
  const k = m.kit, name = slotName(k.slot);
  if (!k.art) return busy ? '<p class="ask-kit-wait" role="status">Painting it. This takes about 15 seconds…</p>'
    : `<div class="ask-kit-acts"><button type="button" class="ask-kit-go" data-make="${i}">Make it</button></div>`;
  return `<figure class="ask-kit"><canvas data-kit="${i}" width="10" height="10" tabindex="0" role="img" aria-label="${esc(name)} kit design on a player. Drag or use the arrow keys to turn it."></canvas>
      <img src="${k.art}" alt="The flat design" width="${TEX_W}" height="${TEX_H}"></figure>
    <div class="ask-kit-acts"><button type="button" class="ask-kit-go" data-wear="${i}">Open in Kits</button><button type="button" class="ask-kit-alt" data-save="${i}">Download</button></div>
    ${latest ? '<p class="ask-kit-note">Want it different? Say what to change. Your kit stays as it is until you save this one in Kits.</p>' : ''}`;
}

// The player: the shirt on the match views' rounded body with a head, turned by dragging or with the arrow keys.
function player(cv, k) {
  let turn = 0.35, img = null, from = null;
  const draw = () => {
    const r = Math.min(2, devicePixelRatio || 1), W = Math.round(cv.clientWidth * r), H = Math.round(cv.clientHeight * r);
    if (!img || !W || !H) return;
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const g = cv.getContext('2d'), h = H * 0.76, w = h * 0.47, x = (W - w) / 2, y = H - h - H * 0.03, head = h * 0.15;
    g.clearRect(0, 0, W, H);
    g.save(); g.beginPath(); g.roundRect(x, y, w, h, w / 2); g.clip();
    drawKitFront(g, { pattern: 'custom', colours: ['#808080', '#ffffff', '#ffffff'], crest: { show: false } }, { art: img }, x, y, w, h, turn);
    const sh = g.createLinearGradient(x, 0, x + w, 0); sh.addColorStop(0, 'rgba(0,0,0,.3)'); sh.addColorStop(0.35, 'rgba(255,255,255,.07)'); sh.addColorStop(1, 'rgba(0,0,0,.38)');
    g.fillStyle = sh; g.fillRect(x, y, w, h); g.restore();
    const cy = y - head * 0.62, skin = g.createRadialGradient(W / 2 - head * 0.3, cy - head * 0.35, head * 0.1, W / 2, cy, head); skin.addColorStop(0, '#f8d9bb'); skin.addColorStop(1, '#d9a87f');
    g.fillStyle = skin; g.beginPath(); g.arc(W / 2, cy, head, 0, 7); g.fill();
  };
  cv.addEventListener('pointerdown', e => { from = [e.clientX, turn]; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', e => { if (from) { turn = from[1] + (e.clientX - from[0]) * 0.012; draw(); } });
  for (const ev of ['pointerup', 'pointercancel']) cv.addEventListener(ev, () => { from = null; });
  cv.addEventListener('keydown', e => { const d = { ArrowLeft: -0.3, ArrowRight: 0.3 }[e.key]; if (d) { e.preventDefault(); turn += d; draw(); } });
  picture(k.art).then(i => { img = i; draw(); new ResizeObserver(draw).observe(cv); }).catch(() => {});
}
export function mountKits(log, chat) { for (const cv of log.querySelectorAll('canvas[data-kit]')) { const k = chat[+cv.dataset.kit]?.kit; if (k?.art) player(cv, k); } }

export function download(k, code = '') {
  const a = Object.assign(document.createElement('a'), { href: k.art, download: `${(code || 'vleague').toLowerCase()}-${k.slot}-design.jpg` });
  document.body.append(a); a.click(); a.remove();
}

export function handOver(k) { sessionStorage.setItem(HAND, JSON.stringify({ slot: k.slot, art: k.art })); }
// The design waiting for the Kits page, as { slot, file }, or null. It is taken once, so a refresh doesn't bring it back.
export async function takeOver() {
  let k = null;
  try { k = JSON.parse(sessionStorage.getItem(HAND)); sessionStorage.removeItem(HAND); } catch { return null; }
  if (!SLOTS.some(([s]) => s === k?.slot) || !/^data:image\/jpeg;base64,/.test(k.art || '')) return null;
  const blob = await (await fetch(k.art)).blob();
  return { slot: k.slot, file: new File([blob], 'design.jpg', { type: 'image/jpeg' }) };
}
