// A club's own clip on the big screen at half-time of its home matches, on the live broadcast only (the matchday show, js/viewer/matchday-show.js).
// The video is in Supabase's private `clips` bucket (0122_half_time_clips.sql), never in this public repo: only signed-in managers can load it. It has no sound.
// If it can't be loaded or played, half-time simply shows the score and stats as usual.
//   clipFor(code)                       -> { file, at, dur } or null: `at` is the seconds into half-time (of 120) that it starts
//   loadClip(code)                      -> Promise<HalfTimeClip | null>
//   clip.draw(c, box, local)            -> true while the clip is on and drawn; everyone sees the same moment of it
//   clip.stop() / clip.destroy()
export const CLIPS = { LFC: { file: 'lfc-half-time.mp4', at: 25, dur: 31.5 } };
export const clipFor = code => (Object.hasOwn(CLIPS, code) ? CLIPS[code] : null);
export const clipTime = (spec, local) => (spec && local >= spec.at && local < spec.at + spec.dur ? local - spec.at : null);

export class HalfTimeClip {
  constructor(spec, url) {
    this.spec = spec; this.url = url;
    const v = this.v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
    v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.setAttribute('aria-hidden', 'true');
    v.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none';   // Safari only plays a video that is on the page
    document.body.append(v);
  }
  // Keeps the video on the shared moment, and fits it whole inside `box` ({ x, y, w, h }).
  draw(c, box, local) {
    const u = clipTime(this.spec, local), v = this.v;
    if (u == null || v.error) { this.stop(); return false; }
    if (Math.abs(v.currentTime - u) > 0.6 && !v.seeking) v.currentTime = u;
    if (v.paused && !v.ended) v.play().catch(() => {});
    if (v.readyState < 2 || !v.videoWidth) return false;
    const k = Math.min(box.w / v.videoWidth, box.h / v.videoHeight), w = v.videoWidth * k, h = v.videoHeight * k, x = box.x + (box.w - w) / 2, y = box.y + (box.h - h) / 2;
    c.save();
    c.beginPath(); c.roundRect(x, y, w, h, 20); c.clip();
    c.drawImage(v, x, y, w, h);
    c.restore();
    return true;
  }
  stop() { if (!this.v.paused) this.v.pause(); }
  destroy() { this.stop(); this.v.remove(); if (this.url.startsWith('blob:')) URL.revokeObjectURL(this.url); }
}

export async function loadClip(code) {
  const spec = clipFor(code);
  if (!spec) return null;
  try {
    const { db } = await import('../auth.js');
    const { data, error } = await (await db()).storage.from('clips').download(spec.file);
    return error || !data ? null : new HalfTimeClip(spec, URL.createObjectURL(data));
  } catch { return null; }
}
