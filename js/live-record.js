// Keeps how a live trial match went (live_trials) and what the managers thought (live_feedback), migration 0136. Written by the host's browser at
// kick-off, every 15 seconds, within about 5 seconds of a change, when the page is hidden or closed, at half-time and at full time, so a match that is
// left early is kept too (its status stays 'playing'). A failed write never stops the match: the next one carries everything again.
//   const rec = new Recorder({ kind, info, club, demo })   demo: a localhost preview, nothing is sent (the row is on window.liveRecord for tests)
//   rec.state(state) · rec.command(side, cmd, refused) · rec.note(what, detail) · rec.beat({ ms, gone }) · rec.failed(message)
//   sendFeedback(trial, { rating, league, comment })       throws in plain words
//   trials() -> [{ ...live_trials row, feedback: [...] }]  newest first (the office sees all of them)
import { db } from './auth.js';

const EVERY = 15000, SOON = 3000, MOST = 300;

export class Recorder {
  constructor({ kind, info, club, demo }) {
    Object.assign(this, { demo, on: false, dirty: false, last: 0, minute: 0, busy: Promise.resolve() });
    this.row = { id: info.trial, kind, home: info.home, away: info.away, minutes: info.minutes, status: 'playing', home_score: 0, away_score: 0, summary: null };
    this.sum = { changes: [], notes: [], worst_beat_ms: 0, longest_gap_ms: 0, beats: 0, device: /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ? 'phone' : 'computer', host: club || null };
    if (demo) window.liveRecord = this;
    this.leaving = () => { if (document.hidden && this.row.status === 'playing' && this.was) this.save(); };
    document.addEventListener('visibilitychange', this.leaving);
  }
  push(list, x) { if (list.length < MOST) list.push({ min: this.minute, ...x }); this.dirty = true; }
  command(side, { kind, ...detail }, refused) { this.push(this.sum.changes, { side, kind, ...detail, ...(refused ? { refused } : {}) }); }
  note(what, detail) { this.push(this.sum.notes, { what, ...(detail ? { detail } : {}) }); }
  beat({ ms, gone }) { this.sum.beats++; this.sum.worst_beat_ms = Math.max(this.sum.worst_beat_ms, ms); this.sum.longest_gap_ms = Math.max(this.sum.longest_gap_ms, gone); }
  state(s) {
    const p = s.periods[s.periods.length - 1];
    if (p) this.minute = Math.min(p.period * 45, (p.period - 1) * 45 + Math.floor((s.t - p.start_t) / 60));
    if (s.status === 'lobby') return;
    [this.row.home_score, this.row.away_score] = s.score;
    this.sum.stats = s.stats; this.sum.formations = s.sides.map(x => x.formation); this.sum.subs = s.sides.map(x => x.subs);
    this.sum.managers = s.managers.map(Boolean);
    const turn = s.status !== this.was; this.was = s.status;
    if (s.status === 'full_time') this.row.status = 'full_time';
    const since = Date.now() - this.last;
    if (turn || since > EVERY || (this.dirty && since > SOON)) this.save();
  }
  failed(message) { this.row.status = 'failed'; this.note('failed', String(message).slice(0, 300)); if (this.on || this.was) this.save(); }
  close() { document.removeEventListener('visibilitychange', this.leaving); }
  // One write at a time; the first makes the row.
  save() {
    this.last = Date.now(); this.dirty = false;
    this.busy = this.busy.then(async () => {
      const row = { ...this.row, summary: this.sum };
      if (this.demo) { this.on = true; this.saved = (this.saved || 0) + 1; return; }
      const t = (await db()).from('live_trials'), { id, ...rest } = row;
      const { error } = this.on ? await t.update(rest).eq('id', id) : await t.insert(row);
      if (error) console.warn('The match record didn’t save', error.message); else this.on = true;
    }).catch(e => console.warn('The match record didn’t save', e));
    return this.busy;
  }
}

export async function sendFeedback(trial, { rating, league, comment }) {
  const { error } = await (await db()).from('live_feedback').insert({ trial, rating, league, comment: comment || null, club: '-' });   // the server fills in the club
  if (!error) return;
  if (error.code === '23505') throw new Error('You’ve already sent feedback for this match.');
  throw new Error('That didn’t send. Check your connection and try again.');
}

export async function trials() {
  const c = await db();
  const [t, f] = await Promise.all([
    c.from('live_trials').select('id, club, kind, home, away, minutes, status, home_score, away_score, started_at, updated_at, summary').order('started_at', { ascending: false }).range(0, 99),
    c.from('live_feedback').select('trial, club, rating, league, comment, created_at').order('created_at', { ascending: false }).range(0, 499),
  ]);
  if (t.error || f.error) throw new Error('The trial matches didn’t load.');
  return t.data.map(x => ({ ...x, feedback: f.data.filter(y => y.trial === x.id) }));
}
