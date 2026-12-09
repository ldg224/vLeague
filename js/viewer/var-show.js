// VAR on the live broadcast (9 Dec 2026): a full check after a goal, as on TV. The match file's `var` event says what is checked and when:
//   { t, end_t, check: 'offside', decision: 'goal_stands', player (attacker), defender, kick_t (the pass), att_x, def_x (their x at the pass), attack (+1/-1) }
// The engine holds play still for the stoppage; this draws what the broadcast shows over it, in order:
//   the referee with a finger to his earpiece (REF CAM) -> the replay centre -> the build-up, then slowed down around the pass -> the operator
//   finding the kick point -> the frozen picture with the defender's line (red), the attacker's line (blue) and the gap between them ->
//   "check complete" -> the referee drawing the TV screen with both hands and pointing to the centre spot -> the decision.
// Everything is worked out from the match time, so it looks the same however the viewer got to that moment.
import { W, H, RIG, clamp, lerp, easeOut, easeInOut, seg01, lastName, LIME, DARK } from './highlights.js';

const PH = { ear: [0, 9], room: [9, 17], rep1: [17, 33], rep2: [33, 47], scrub: [47, 54], lines: [54, 110], done: [110, 120], signal: [120, 134], decision: [134, 168] };
// The timings above are in show seconds; the check's `speed` (show seconds per match second) is set with the match file so that, at the live
// broadcast's pace (the match plays about 2.3 times faster than real time), the check runs at a comfortable speed.
const SPEED = 1.8;
const LEN = 168;
const showLen = v => LEN / (v.speed || SPEED);   // match seconds from the start of the check until the broadcast goes back to normal   // seconds from the start of the check until the broadcast goes back to normal
const CUTS = [9, 17, 33, 47, 54, 110, 120, 134];
const SCRUB = 10;   // the first part of the lines: finding the kick point on the line camera
const RED = '#ff3b3b', BLUE = '#2f9bff', GREEN = 'rgba(57,211,83,0.22)';
const WHY = { offside: 'POSSIBLE OFFSIDE', penalty: 'POSSIBLE PENALTY', foul: 'POSSIBLE FOUL', handball: 'POSSIBLE HANDBALL' };
const SAID = { goal_stands: 'GOAL', no_goal: 'NO GOAL', penalty: 'PENALTY', no_penalty: 'NO PENALTY' };

const inPh = (s, k) => s >= PH[k][0] && s < PH[k][1];
const local = (s, k) => s - PH[k][0];

// Draws the whole frame if a VAR check is on at match time t; false otherwise (the normal broadcast draws it).
export function drawVar(R, t) {
  const v = R.vars?.find(v => v.kick_t != null && t >= v.t && t < v.t + showLen(v));
  if (!v) return false;
  const s = (t - v.t) * (v.speed || SPEED), c = R.c, goal = R.goals.find(g => g.id === v.goal), lineX = (v.att_x + v.def_x) / 2, ty = attackerY(R, v);
  R.refPose = null;
  if (inPh(s, 'ear')) {
    R.refPose = { kind: 'ear' };
    R.drawScene(refCam(R, t, lerp(10, 8, easeInOut(local(s, 'ear') / 9))), t);
    R.drawRefCamOverlay(s);
    lowerStrip(R, 'THE REFEREE IS WAITING FOR THE VAR', `${(WHY[v.check] || 'CHECK')} IN THE BUILD-UP`, seg01(s, 0.8, 1.4) * (1 - seg01(s, 8.2, 8.8)));
  } else if (inPh(s, 'room') || inPh(s, 'scrub') || inPh(s, 'done')) {
    const k = inPh(s, 'room') ? 'room' : inPh(s, 'scrub') ? 'scrub' : 'done';
    room(R, v, t, s, k, local(s, k));
  } else if (inPh(s, 'rep1')) {
    const k = local(s, 'rep1') / 16, ts = lerp(v.kick_t - 6, (goal?.t ?? v.kick_t + 4) + 1, k);
    R.drawScene(R.mainCam(ts), ts);
    replayTag(R, 'VAR REVIEW', 'REPLAY', s);
  } else if (inPh(s, 'rep2')) {
    const k = local(s, 'rep2') / 14, ts = lerp(v.kick_t - 2.2, v.kick_t + 1.2, easeInOut(k));
    R.drawScene(RIG.pitchside(lineX, ty, lerp(34, 24, k), 0.6), ts);
    replayTag(R, 'VAR REVIEW', 'SLOW MOTION', s);
  } else if (inPh(s, 'lines')) {
    const k = local(s, 'lines'), cam = lineCam(R, v, lineX, ty);   // one still frame: the lines never move
    if (k < SCRUB) {   // the operator runs the replay past the kick, back, then frame by frame onto the moment the ball leaves the foot
      const [ts, mode] = scrubAt(v.kick_t, k);
      R.drawScene(cam, ts);
      scrubPanel(R, v, ts, mode, k);
    } else {
      R.onGround = () => offsideLines(R, v, cam, k - SCRUB, 'ground');   // the lines on the grass, under the players
      try { R.drawScene(cam, v.kick_t); } finally { R.onGround = null; }
      offsideLines(R, v, cam, k - SCRUB, 'top');
    }
  } else if (inPh(s, 'signal')) {
    const k = local(s, 'signal');
    R.refPose = k < 3 ? { kind: 'ear' } : k < 9.5 ? { kind: 'square', k: (k - 3) / 6.5 } : { kind: 'point', to: [52.5, 34] };
    R.drawScene(refCam(R, t, lerp(8.5, 7.2, easeInOut(k / 14))), t);
    R.drawRefCamOverlay(s);
  } else {
    R.drawScene(R.mainCam(t), t);
    const k = local(s, 'decision'), goal2 = R.goals.find(g => g.id === v.goal);
    decision(R, v, k);
    lowerStrip(R, `VAR DECISION: ${SAID[v.decision] === 'GOAL' ? 'GOAL STANDS' : SAID[v.decision] || 'DECISION'}`, `${lastName(R.names[v.player] || '').toUpperCase()} ${goal2?.minute ?? ''}′ · CHECK COMPLETE`, seg01(k, 12, 12.6));
  }
  R.refPose = null;
  if (!(inPh(s, 'room') || inPh(s, 'scrub') || inPh(s, 'done'))) R.bug(t);
  if (s < PH.decision[0]) checkTag(R, v, s, t - (goal?.t ?? v.t), inPh(s, 'ear') || inPh(s, 'signal') ? 186 : 128);   // under the REF CAM tag on the referee's shots
  for (const b of CUTS) if (Math.abs(s - b) < 0.5) R.wipe((s - b + 0.5) / 1.0);
  return true;
}

// Where the attacker stood at the pass (the line cameras aim there).
function attackerY(R, v) { const i = R.d.players.findIndex(p => p.id === v.player); return i >= 0 ? clamp(R.fr.at(v.kick_t).players[i][1], 12, 56) : 34; }

// Finding the kick point (the moment the ball leaves the passer's foot): play on past it, rewind past it, then step forward a frame at a time,
// one frame too far, and back onto it. Returns the match time to show and what the operator is doing.
const FRAME = 0.04;
function scrubAt(kp, k) {
  const step = t => Math.round(t / FRAME) * FRAME;
  if (k < 3.5) return [lerp(kp - 1.2, kp + 0.7, k / 3.5), 'PLAY'];
  if (k < 4) return [kp + 0.7, 'PAUSE'];
  if (k < 6.5) return [lerp(kp + 0.7, kp - 0.36, easeInOut((k - 4) / 2.5)), 'REWIND'];
  if (k < 8.6) return [step(lerp(kp - 0.36, kp + FRAME, (k - 6.5) / 2.1)), 'FRAME BY FRAME'];
  if (k < 9.2) return [kp + FRAME, 'FRAME BY FRAME'];
  return [kp, 'KICK POINT SET'];
}
function scrubPanel(R, v, ts, mode, k) {
  const c = R.c, x = 70, y = 200, set = mode === 'KICK POINT SET';
  R.pill(x, y, 430, 128, 'rgba(6,26,56,0.92)', 12);
  R.text('FINDING THE KICK POINT', x + 24, y + 40, { size: 22, weight: 900, spacing: 3, colour: 'rgba(255,255,255,0.75)' });
  // the transport mark: play, pause, rewind (two triangles back), step (triangle and bar), set (tick)
  c.save(); c.fillStyle = set ? LIME : '#fff'; c.strokeStyle = LIME; c.lineWidth = 6; c.lineCap = 'round'; c.lineJoin = 'round';
  const mx = x + 30, my = y + 66, tri = (ax, dir) => { c.beginPath(); c.moveTo(ax, my); c.lineTo(ax + dir * 22, my + 13); c.lineTo(ax, my + 26); c.closePath(); c.fill(); };
  if (mode === 'PLAY') { c.beginPath(); c.moveTo(mx, my); c.lineTo(mx + 24, my + 13); c.lineTo(mx, my + 26); c.closePath(); c.fill(); }
  else if (mode === 'PAUSE') { c.fillRect(mx, my, 8, 26); c.fillRect(mx + 14, my, 8, 26); }
  else if (mode === 'REWIND') { tri(mx + 24, -1); tri(mx + 44, -1); }
  else if (mode === 'FRAME BY FRAME') { c.beginPath(); c.moveTo(mx, my); c.lineTo(mx + 20, my + 13); c.lineTo(mx, my + 26); c.closePath(); c.fill(); c.fillRect(mx + 22, my, 6, 26); }
  else { c.beginPath(); c.moveTo(mx, my + 14); c.lineTo(mx + 9, my + 24); c.lineTo(mx + 28, my + 2); c.stroke(); }
  c.restore();
  R.text(mode, x + 84, y + 88, { size: 26, weight: 900, spacing: 2, colour: set ? LIME : '#fff' });
  R.text(`FRAME ${String(Math.round(ts * 50)).padStart(6, '0')}`, x + 24, y + 116, { size: 18, weight: 800, spacing: 3, colour: 'rgba(255,255,255,0.6)' });
  if (set) {   // a ring on the ball, at the foot
    const b = R.fr.at(v.kick_t).ball, cam = R._varCam?.cam, bp = cam?.p(b[0], b[1], 0.11);
    if (bp) { c.save(); c.globalAlpha = seg01(k, 9.2, 9.5); c.strokeStyle = '#fff'; c.lineWidth = 4; c.beginPath(); c.arc(bp[0], bp[1], 22, 0, Math.PI * 2); c.stroke(); c.restore(); }
  }
}

// The freeze-frame camera for the lines: still for the whole check.
function lineCam(R, v, lineX, ty) {
  if (R._varCam?.v === v) return R._varCam.cam;
  // In line with the offside line from the near touchline, as an assistant referee sees it: the lines run up the picture beside the players, not across them.
  const cam = RIG.pitchside(lineX, ty, 22, 0.7);
  R._varCam = { v, cam };
  return cam;
}

function refCam(R, t, width) { const [x, y] = R.refPos(t); return RIG.pitchside(x, y, width, 1.45); }

// The tag that stays up through the check, top right: VAR, what is being checked, and how long it has taken.
function checkTag(R, v, s, since, y = 128) {
  const c = R.c, a = seg01(s, 0.3, 0.9);
  const what = `CHECKING · ${WHY[v.check] || 'DECISION'}`, secs = Math.floor(since), clock = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
  c.save(); c.globalAlpha = a;
  c.font = '900 26px Oswald, Figtree, system-ui, sans-serif';
  const w = c.measureText(what).width + what.length * 2 + 70, x = W - 70 - (100 + w + 110);
  R.pill(x, y, 92, 54, '#fff', 10);
  R.text('VAR', x + 46, y + 38, { size: 30, weight: 900, align: 'center', colour: DARK, spacing: 2 });
  R.pill(x + 100, y, w, 54, 'rgba(6,26,56,0.9)', 10);
  c.globalAlpha = a * (0.4 + 0.6 * Math.abs(Math.sin(s * 3))); c.fillStyle = RED; c.beginPath(); c.arc(x + 124, y + 27, 8, 0, Math.PI * 2); c.fill(); c.globalAlpha = a;
  R.text(what, x + 144, y + 37, { size: 26, weight: 900, spacing: 2 });
  R.pill(x + 108 + w, y, 102, 54, 'rgba(6,26,56,0.9)', 10);
  R.text(clock, x + 159 + w, y + 37, { size: 28, weight: 900, align: 'center', colour: LIME });
  c.restore();
}

function lowerStrip(R, big, small, a) {
  if (a <= 0) return;
  const c = R.c, x = 70, y = H - 210;
  c.save(); c.globalAlpha = a;
  c.font = '900 34px Oswald, Figtree, system-ui, sans-serif';
  const w = Math.max(c.measureText(big).width + big.length * 2, 520) + 80;
  R.pill(x, y, 92, 104, '#fff', 10);
  R.text('VAR', x + 46, y + 64, { size: 32, weight: 900, align: 'center', colour: DARK, spacing: 2 });
  R.pill(x + 100, y, w, 104, 'rgba(6,26,56,0.92)', 10);
  c.fillStyle = R.limeGrad(x + 100, y, x + 100 + w, y); c.fillRect(x + 100, y + 98, w, 6);
  R.text(big, x + 128, y + 48, { size: 34, weight: 900, spacing: 2 });
  R.text(small, x + 128, y + 84, { size: 22, weight: 700, spacing: 3, colour: 'rgba(255,255,255,0.7)' });
  c.restore();
}

function replayTag(R, top, word, s) {
  const c = R.c;
  R.pill(70, 214, 330, 56, 'rgba(6,26,56,0.88)', 12);
  c.fillStyle = Math.floor(s * 2) % 2 ? 'rgba(255,255,255,0.35)' : '#fff'; c.beginPath(); c.arc(102, 242, 9, 0, Math.PI * 2); c.fill();
  R.text(word, 124, 253, { size: 28, weight: 900, spacing: 4 });
  R.text(top, 72, 200, { size: 22, weight: 800, spacing: 4, colour: 'rgba(255,255,255,0.8)', shadow: 6 });
  c.fillStyle = 'rgba(66,165,245,0.9)'; c.fillRect(0, 0, W, 5); c.fillRect(0, H - 5, W, 5);
}

// ------------------------------------------------ the replay centre
// A dark room with a wall of screens and the officials at a desk, seen from behind. The screens show the match: the frozen picture now,
// the camera on the line, and the pass from the gantry; the rest are the operator's tools. kind: room (wide), scrub (in on the operator
// finding the kick point), done (check complete).
function room(R, v, t, s, kind, k) {
  const c = R.c;
  const bg = c.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#03070f'); bg.addColorStop(1, '#0a1730');
  c.fillStyle = bg; c.fillRect(0, 0, W, H);
  c.save();
  const zoom = kind === 'scrub' ? lerp(1.18, 1.42, easeInOut(k / 7)) : kind === 'done' ? 1.08 : lerp(1, 1.06, k / 8), fx = kind === 'scrub' ? 1380 : 960, fy = 470;
  c.translate(fx, fy); c.scale(zoom, zoom); c.translate(-fx, -fy);
  // the wall of screens
  const lineX = (v.att_x + v.def_x) / 2, mons = [
    { x: 110, y: 70, w: 540, h: 304, label: 'MAIN · LIVE', draw: () => R.drawScene(R.mainCam(t), t) },
    { x: 690, y: 70, w: 540, h: 304, label: 'CAM 14 · OFFSIDE', draw: () => R.drawScene(RIG.pitchside(lineX, 34, 42, 0.3), kind === 'scrub' ? lerp(v.kick_t - 1.5, v.kick_t, easeOut(clamp(k / 5.5, 0, 1))) : v.kick_t) },
    { x: 1270, y: 70, w: 540, h: 304, label: 'CAM 3 · HIGH', draw: () => R.drawScene(R.mainCam(v.kick_t), v.kick_t) },
  ];
  for (const m of mons) screen(R, m);
  for (let i = 0; i < 3; i++) tools(R, 110 + i * 580, 410, 540, 230, i, s, v, kind, k);
  // the desk and the crew
  c.fillStyle = '#0e1e3a'; c.fillRect(0, 760, W, H - 760);
  c.fillStyle = 'rgba(66,165,245,0.85)'; c.fillRect(0, 756, W, 4);
  const crew = [[420, 'REPLAY OPERATOR', false], [960, 'VAR', kind === 'done'], [1500, 'AVAR', false]];
  for (const [x, role, arm] of crew) official(R, x, 800, role, arm, s);
  c.restore();
  // title
  R.pill(70, 30 + 0, 520, 52, 'rgba(6,26,56,0.9)', 10);
  c.fillStyle = RED; c.beginPath(); c.arc(98, 56, 8, 0, Math.PI * 2); c.fill();
  R.text('vLEAGUE VAR REPLAY CENTRE', 118, 66, { size: 24, weight: 900, spacing: 3 });
  if (kind === 'done') {
    const a = easeOut(clamp(k / 0.5, 0, 1)) * (1 - seg01(k, 9.3, 9.9));
    c.save(); c.globalAlpha = a; c.translate(W / 2, H / 2 - 60); c.rotate(-0.06); c.scale(lerp(1.4, 1, a), lerp(1.4, 1, a));
    R.pill(-330, -70, 660, 140, R.limeGrad(-330, 0, 330, 0), 18);
    R.text('CHECK COMPLETE', 0, 26, { size: 72, weight: 900, align: 'center', colour: DARK, spacing: 4 });
    c.restore();
  }
}

function screen(R, m) {
  const c = R.c;
  c.fillStyle = '#000'; c.fillRect(m.x - 8, m.y - 8, m.w + 16, m.h + 16);
  c.save(); c.beginPath(); c.rect(m.x, m.y, m.w, m.h); c.clip();
  c.translate(m.x, m.y); c.scale(m.w / W, m.h / H);
  m.draw();
  c.restore();
  c.fillStyle = 'rgba(0,0,0,0.65)'; c.fillRect(m.x, m.y + m.h - 34, m.w, 34);
  R.text(m.label, m.x + 14, m.y + m.h - 10, { size: 20, weight: 800, spacing: 2 });
  c.strokeStyle = 'rgba(120,180,255,0.35)'; c.lineWidth = 2; c.strokeRect(m.x - 8, m.y - 8, m.w + 16, m.h + 16);
}

// The lower screens: a timeline being scrubbed, the frame counter and the camera list.
function tools(R, x, y, w, h, i, s, v, kind, k) {
  const c = R.c;
  c.fillStyle = '#050d1c'; c.fillRect(x, y, w, h); c.strokeStyle = 'rgba(120,180,255,0.3)'; c.lineWidth = 2; c.strokeRect(x, y, w, h);
  if (i === 0) {   // timeline
    R.text('TIMELINE', x + 18, y + 34, { size: 18, weight: 800, spacing: 3, colour: 'rgba(255,255,255,0.6)' });
    for (let j = 0; j < 40; j++) { const bh = 20 + 60 * Math.abs(Math.sin(j * 1.7 + 0.3)); c.fillStyle = 'rgba(66,165,245,0.5)'; c.fillRect(x + 18 + j * 12.6, y + 170 - bh, 8, bh); }
    const p = kind === 'scrub' ? lerp(0.2, 0.62, easeOut(clamp(k / 5.5, 0, 1))) : 0.62;
    c.fillStyle = RED; c.fillRect(x + 18 + p * (w - 36), y + 60, 4, 130);
  } else if (i === 1) {   // frame counter
    const f = Math.round((kind === 'scrub' ? lerp(v.kick_t - 1.5, v.kick_t, easeOut(clamp(k / 5.5, 0, 1))) : v.kick_t) * 50);
    R.text('FRAME', x + 18, y + 34, { size: 18, weight: 800, spacing: 3, colour: 'rgba(255,255,255,0.6)' });
    R.text(String(f).padStart(6, '0'), x + w / 2, y + 130, { size: 84, weight: 900, align: 'center', colour: '#fff', spacing: 6 });
    if (kind !== 'room' && (kind === 'done' || k > 5.5)) R.text('KICK POINT SET', x + w / 2, y + 190, { size: 26, weight: 900, align: 'center', colour: LIME, spacing: 3 });
  } else {   // cameras
    R.text('CAMERAS', x + 18, y + 34, { size: 18, weight: 800, spacing: 3, colour: 'rgba(255,255,255,0.6)' });
    ['CAM 1 · MAIN', 'CAM 3 · HIGH', 'CAM 14 · OFFSIDE', 'CAM 22 · REVERSE'].forEach((n, j) => {
      const on = j === 2;
      c.fillStyle = on ? 'rgba(66,165,245,0.35)' : 'rgba(255,255,255,0.05)'; c.fillRect(x + 18, y + 52 + j * 42, w - 36, 34);
      R.text(n, x + 32, y + 77 + j * 42, { size: 20, weight: on ? 900 : 600, colour: on ? '#fff' : 'rgba(255,255,255,0.6)' });
    });
  }
}

// An official at the desk from behind: shoulders in the league's polo, head, headset; the VAR raises a hand when the check is complete.
function official(R, x, y, role, arm, s) {
  const c = R.c, sway = Math.sin(s * 0.8 + x) * 4;
  c.fillStyle = '#132a52'; c.beginPath(); c.roundRect(x - 150 + sway, y - 20, 300, 320, [110, 110, 0, 0]); c.fill();
  c.fillStyle = '#0a1a36'; c.beginPath(); c.roundRect(x - 40 + sway, y - 40, 80, 50, 18); c.fill();   // neck
  c.fillStyle = '#1b1208'; c.beginPath(); c.arc(x + sway, y - 95, 70, 0, Math.PI * 2); c.fill();      // head (hair)
  c.strokeStyle = '#2b2f36'; c.lineWidth = 14; c.beginPath(); c.arc(x + sway, y - 100, 78, Math.PI * 1.05, Math.PI * 1.95); c.stroke();   // headset band
  for (const sx of [-1, 1]) { c.fillStyle = '#2b2f36'; c.beginPath(); c.roundRect(x + sway + sx * 76 - 16, y - 120, 32, 56, 10); c.fill(); }
  c.fillStyle = '#e8b894'; c.beginPath(); c.arc(x + sway - 70, y - 85, 12, 0, Math.PI * 2); c.fill();   // ear
  if (arm) {   // a hand up: done
    c.strokeStyle = '#132a52'; c.lineWidth = 46; c.lineCap = 'round'; c.beginPath(); c.moveTo(x + 120, y + 20); c.lineTo(x + 200, y - 160); c.stroke();
    c.fillStyle = '#e8b894'; c.beginPath(); c.arc(x + 205, y - 185, 30, 0, Math.PI * 2); c.fill();
  }
  R.pill(x - 110, y + 120, 220, 44, 'rgba(255,255,255,0.92)', 8);
  R.text(role, x, y + 151, { size: 20, weight: 900, align: 'center', colour: DARK, spacing: 2 });
}

// ------------------------------------------------ the lines
// The frozen picture at the pass, seen along the line: the kick point, the second-last defender's line in red, the attacker's in blue,
// each a line on the grass with a faint wall standing up from it, then the gap between them shaded and the verdict.
function offsideLines(R, v, cam, k, layer) {
  const c = R.c, st = R.fr.at(v.kick_t), byId = id => { const i = R.d.players.findIndex(p => p.id === id); return i >= 0 ? st.players[i] : null; };
  const A = byId(v.player), D = byId(v.defender), b = st.ball;
  // the kick point: a ring on the ball
  const kp = (1 - seg01(k, 4, 5)), bp = cam.p(b[0], b[1], b[2] || 0.11);
  if (layer === 'top' && kp > 0 && bp) {
    c.save(); c.globalAlpha = kp; c.strokeStyle = '#fff'; c.lineWidth = 5;
    for (const r of [26, 26 + 18 * ((k * 1.5) % 1)]) { c.beginPath(); c.arc(bp[0], bp[1], r, 0, Math.PI * 2); c.stroke(); }
    R.pill(bp[0] + 40, bp[1] - 70, 210, 48, 'rgba(6,26,56,0.9)', 10);
    R.text('KICK POINT', bp[0] + 58, bp[1] - 37, { size: 24, weight: 900, spacing: 3 });
    c.restore();
  }
  // A line as the VAR draws it, to the pixel: the front edge (towards the goal being attacked) of the player as he is drawn in this frame, a crosshair
  // on it at knee height, and the line through the foot of that edge across the pitch parallel to the goal line (FIFA: virtual offside lines). The
  // line's place on the pitch is found by searching for the x whose line passes through that exact pixel, so it touches the drawn body whatever its size.
  const edge = P => {
    const p = cam.p(P[0], P[1], 0); if (!p) return null;
    const fg = R.figure(cam, p, P[0], P[1]), sw = Math.max(12, fg.h * 0.42), ahead = cam.p(P[0] + (v.attack || 1), P[1], 0);
    const dir = ahead ? Math.sign(ahead[0] - p[0]) || 1 : 1, ex = p[0] + dir * sw / 2;
    let lo = P[0] - 6, hi = P[0] + 6;   // screen x grows with pitch x along this row when dir * attack > 0
    const up = Math.sign((cam.p(P[0] + 1, P[1], 0)?.[0] ?? p[0] + 1) - p[0]) || 1;
    for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2, q = cam.p(mid, P[1], 0); if (!q) break; if ((q[0] - ex) * up < 0) lo = mid; else hi = mid; }
    const X = (lo + hi) / 2, foot = cam.p(X, P[1], 0);
    return { X, foot, knee: foot && [foot[0], foot[1] - fg.h * 0.22], top: foot && [foot[0], foot[1] - fg.h] };
  };
  const eA = A && edge(A), eD = D && edge(D);
  const line = (e, col, p, who, what, lift = 0) => {
    if (p <= 0 || !e?.foot) return;
    const ch = seg01(p, 0, 0.35), ln = easeOut(seg01(p, 0.35, 1));
    c.save();
    c.strokeStyle = col; c.lineWidth = 2;
    if (layer === 'top' && ch > 0) {   // the crosshair on the edge, then the drop to the grass
      c.globalAlpha = ch; const r = 16 * lerp(2, 1, ch), [kx, ky] = e.knee;
      c.beginPath(); c.arc(kx, ky, r, 0, Math.PI * 2); c.moveTo(kx - r * 1.7, ky); c.lineTo(kx + r * 1.7, ky); c.moveTo(kx, ky - r * 1.7); c.lineTo(kx, ky + r * 1.7); c.stroke();
      c.beginPath(); c.moveTo(kx, ky); c.lineTo(e.foot[0], e.foot[1]); c.stroke();
    }
    if (layer === 'ground' && ln > 0) {
      c.globalAlpha = 1; c.lineWidth = 3;
      const y0 = (who === v.player ? A : D)[1];
      c.beginPath(); cam.addSeg(c, [e.X, y0, 0], [e.X, lerp(y0, 0, ln), 0]); cam.addSeg(c, [e.X, y0, 0], [e.X, lerp(y0, 68, ln), 0]); c.stroke();
    }
    c.restore();
    const at = e.top && [e.top[0], e.top[1] - 24 - lift];
    if (layer === 'top' && at && ln > 0.5) {
      c.save(); c.globalAlpha = seg01(ln, 0.5, 1);
      c.font = '900 26px Oswald, Figtree, system-ui, sans-serif';
      const name = lastName(R.names[who] || '').toUpperCase(), w = Math.max(c.measureText(name).width + name.length * 2, 150) + 40;
      R.pill(at[0] - w / 2, at[1] - 74, w, 74, 'rgba(6,26,56,0.92)', 10);
      c.fillStyle = col; c.fillRect(at[0] - w / 2, at[1] - 74, w, 6);
      R.text(name, at[0], at[1] - 32, { size: 26, weight: 900, align: 'center', spacing: 2 });
      R.text(what, at[0], at[1] - 9, { size: 15, weight: 800, align: 'center', spacing: 2, colour: 'rgba(255,255,255,0.7)' });
      c.restore();
    }
  };
  // the gap: green when the attacker is level or behind, red past the defender
  const gap = seg01(k, 27, 28.5);
  if (layer === 'ground' && gap > 0) {
    const on = v.margin >= 0, pts = eA && eD ? [[eA.X, 0], [eD.X, 0], [eD.X, 68], [eA.X, 68]].map(([x, y]) => cam.p(x, y, 0)) : [null];
    if (pts.every(Boolean)) { c.save(); c.globalAlpha = gap; c.fillStyle = on ? GREEN : 'rgba(255,59,59,0.3)'; c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) c.lineTo(p[0], p[1]); c.closePath(); c.fill(); c.restore(); }
  }
  line(eD, RED, seg01(k, 6, 13), v.defender, 'SECOND-LAST DEFENDER');
  line(eA, BLUE, seg01(k, 16, 23), v.player, 'ATTACKER', 96);
  if (layer !== 'top') return;
  // legend, top left under the score bug
  c.save(); c.globalAlpha = seg01(k, 1, 1.6);
  R.pill(70, 200, 470, 150, 'rgba(6,26,56,0.9)', 12);
  R.text('OFFSIDE CHECK', 96, 244, { size: 26, weight: 900, spacing: 3 });
  c.fillStyle = RED; c.fillRect(96, 270, 34, 4); R.text('Second-last defender', 146, 280, { size: 22, weight: 700 });
  c.fillStyle = BLUE; c.fillRect(96, 308, 34, 4); R.text('Attacker', 146, 318, { size: 22, weight: 700 });
  c.restore();
  // the verdict
  const vd = seg01(k, 32, 32.6);
  if (vd > 0) {
    const on = v.margin >= 0, txt = on ? 'ONSIDE' : 'OFFSIDE';
    c.save(); c.globalAlpha = vd; c.translate(W / 2, H - 190); c.scale(lerp(1.3, 1, easeOut(vd)), lerp(1.3, 1, easeOut(vd)));
    R.pill(-260, -58, 520, 116, on ? R.limeGrad(-260, 0, 260, 0) : RED, 16);
    R.text(txt, 0, 26, { size: 72, weight: 900, align: 'center', colour: DARK, spacing: 6 });
    c.restore();
    if (on && k > 36) { c.save(); c.globalAlpha = seg01(k, 36, 36.6); R.pill(W / 2 - 170, H - 108, 340, 46, 'rgba(6,26,56,0.92)', 10); R.text(`${Math.abs(v.margin).toFixed(1)} m ONSIDE`, W / 2, H - 76, { size: 24, weight: 900, align: 'center', spacing: 3 }); c.restore(); }
  }
}

// ------------------------------------------------ the decision
function decision(R, v, k) {
  const c = R.c, a = easeOut(seg01(k, 0, 0.6)) * (1 - seg01(k, 11, 12));
  if (a <= 0) return;
  c.save(); c.globalAlpha = a * 0.55; c.fillStyle = '#000'; c.fillRect(0, 0, W, H); c.restore();
  c.save(); c.globalAlpha = a;
  const y = H / 2 - 120, x0 = lerp(-900, 0, easeOut(seg01(k, 0, 0.7)));
  c.translate(x0, 0);
  R.pill(W / 2 - 520, y, 170, 240, '#fff', 18);
  R.text('VAR', W / 2 - 435, y + 148, { size: 76, weight: 900, align: 'center', colour: DARK, spacing: 2 });
  R.pill(W / 2 - 335, y, 855, 240, 'rgba(6,26,56,0.95)', 18);
  R.text('DECISION', W / 2 - 300, y + 70, { size: 40, weight: 900, spacing: 8, colour: 'rgba(255,255,255,0.75)' });
  const said = SAID[v.decision] || 'DECISION', g = seg01(k, 1, 1.4);
  c.save(); c.globalAlpha = a * g; c.translate(W / 2 - 300, y + 200); c.scale(lerp(1.25, 1, easeOut(g)), lerp(1.25, 1, easeOut(g)));
  c.fillStyle = R.limeGrad(0, -110, 600, 0);
  c.font = '900 140px Oswald, Figtree, system-ui, sans-serif'; c.fillText(said, 0, 0);
  c.restore();
  c.restore();
}
