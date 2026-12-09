// Match engine survey (9 Dec 2026, the user): a link-only page (nothing links to it; the office sends the address). About a minute of taps:
// four quick "how does it feel" questions, up to three things that bother you, an optional example from one of your recent matches, and the
// vote on which way to take the engine. One answer per account (supabase engine_survey, migration 0118); coming back shows your answer to change.
// The office also sees every club's answers: who has answered, the counts for each question and the written examples.
import { enterPlace, styleCards } from './shell.js';
import { esc, clubs } from './member.js';
import { db } from './auth.js';

const HAPPY = [[1, 'Very unhappy'], [2, 'Unhappy'], [3, 'Okay'], [4, 'Happy'], [5, 'Very happy']];
const PICKS = {
  priority: { q: 'What matters most to you in a match?', opts: [['real', 'Realistic'], ['exciting', 'Exciting'], ['fair', 'Fair']], note: 'Realistic: like real football. Exciting: goals and drama. Fair: the better team usually wins.' },
  fair: { q: 'How do results feel?', opts: [['random', 'Too random'], ['right', 'About right'], ['predictable', 'Too predictable']] },
  goals: { q: 'How many goals are there?', opts: [['few', 'Too few'], ['right', 'About right'], ['many', 'Too many']] },
  pace: { q: 'How does the pace of a match feel?', opts: [['slow', 'Too slow'], ['right', 'About right'], ['frantic', 'Too frantic']] },
  tactics: { q: 'Do your tactics and line-up change results?', opts: [['no', 'Not really'], ['bit', 'A bit'], ['lot', 'A lot']] },
};
const WATCH = {
  follow: { q: 'How do you usually follow your matches?', opts: [['live', 'Watch live'], ['later', 'Watch later'], ['result', 'Just the result']] },
  device: { q: 'Do matches play smoothly on your device?', opts: [['smooth', 'Yes'], ['stutter', 'Sometimes stutters'], ['struggle', 'Struggles or crashes']] },
};
const REQUIRED = ['priority', 'happy', 'fair', 'goals', 'pace', 'tactics', 'follow', 'device', 'direction'];
const ISSUES = [
  ['crosses', 'Goals from crosses and headers'], ['offside', 'Offside calls'], ['keepers', 'Goalkeepers'],
  ['shots', 'Too many shots, or silly ones'], ['passing', 'Passing and giving the ball away'], ['shape', 'Players out of position'],
  ['dead', 'Dead, slow games'], ['runaway', 'Runaway scorelines'], ['strong', 'One club is too strong'], ['broadcast', 'How the broadcast looks'],
  ['other', 'Something else'],
];
const WAYS = [
  ['A', 'Keep fixing it', 'Keep the engine and fix it between rounds, as now.'],
  ['B', 'Fix it and show more', 'As A, plus onside lines on replays and stats that explain each result.'],
  ['C', 'New engine next season', 'Bug fixes only for now, and a new engine built for next season.'],
];
const MAX_ISSUES = 3;
const day = iso => new Date(iso).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' });

const ctx = await enterPlace('survey');
if (ctx) await run(ctx);

async function run({ main, me, club }) {
  const office = me.profile?.role === 'office', preview = me.user?.id === 'preview';
  const c = await db();
  const since = new Date(Date.now() - 2 * 3600e3).toISOString();   // a match is "played" two hours after kick-off (live replays included)
  const [mine, matches] = await Promise.all([
    preview ? null : c.from('engine_survey').select('*').eq('user_id', me.user.id).maybeSingle().then(r => r.data).catch(() => null),
    c.from('fixtures').select('id, home, away, starts_at').lt('starts_at', since).order('starts_at', { ascending: false }).range(0, 1999)
      .then(r => r.data || []).catch(() => []),
  ]);
  const ours = m => club && (m.home === club.code || m.away === club.code);
  const recent = matches.filter(ours).slice(0, 6);
  const older = matches.filter(m => !recent.includes(m));
  const a = mine ? { ...mine, issues: [...(mine.issues || [])] } : { issues: [] };
  const openList = Boolean(a.fixture) && !recent.some(m => m.id === a.fixture);
  const canAnswer = Boolean(club) || preview;

  const choice = (name, v, label, sub = '') => `<label class="sv-opt"><input type="radio" name="${name}" value="${esc(v)}"${String(a[name] ?? '') === String(v) ? ' checked' : ''}>
      <span>${sub ? `<b>${esc(sub)}</b>` : ''}${esc(label)}</span></label>`;
  const q = (id, title, body, note = '') => `<fieldset class="sv-q" id="q-${id}"><legend>${esc(title)}</legend>${note ? `<p class="sv-hint">${esc(note)}</p>` : ''}${body}
      <p class="sv-miss" role="alert" hidden>Pick one to carry on.</p></fieldset>`;

  const segs = list => list.map(([k, p]) => q(k, p.q, `<div class="sv-seg">${p.opts.map(([v, l]) => choice(k, v, l)).join('')}</div>`, p.note)).join('');
  const mchip = m => `<label class="sv-chip${ours(m) ? ' is-ours' : ''}"><input type="radio" name="fixture" value="${esc(m.id)}"${a.fixture === m.id ? ' checked' : ''}>
      <span><b>${esc(m.home)} v ${esc(m.away)}</b> ${esc(day(m.starts_at))}</span></label>`;
  const byDay = list => { const out = []; for (const m of list) { const d = day(m.starts_at); if (out.at(-1)?.[0] !== d) out.push([d, []]); out.at(-1)[1].push(m); } return out; };
  const form = () => `<form class="sv-form" id="sv" novalidate>
    <section class="lg-card sv-card" aria-labelledby="sv-feel">
      <div class="lg-card-head"><h2 id="sv-feel">How matches feel</h2></div>
      ${segs(Object.entries(PICKS).filter(([k]) => k === 'priority'))}
      ${q('happy', 'Overall, how happy are you with how matches play out?', `<div class="sv-scale">${HAPPY.map(([v, l]) => choice('happy', v, l, String(v))).join('')}</div>`)}
      ${segs(Object.entries(PICKS).filter(([k]) => k !== 'priority'))}
    </section>
    <section class="lg-card sv-card" aria-labelledby="sv-watch">
      <div class="lg-card-head"><h2 id="sv-watch">How you watch</h2></div>
      ${segs(Object.entries(WATCH))}
    </section>
    <section class="lg-card sv-card" aria-labelledby="sv-wrong">
      <div class="lg-card-head"><h2 id="sv-wrong">What bothers you</h2><span class="sv-count" id="sv-count" aria-live="polite"></span></div>
      <fieldset class="sv-q" id="q-issues"><legend>Pick up to ${MAX_ISSUES} <small>Optional</small></legend>
        <div class="sv-chips">${ISSUES.map(([v, l]) => `<label class="sv-chip"><input type="checkbox" name="issues" value="${v}"${a.issues.includes(v) ? ' checked' : ''}><span>${esc(l)}</span></label>`).join('')}</div>
        <label class="sv-else-in" id="sv-else"${a.issues.includes('other') ? '' : ' hidden'}><span class="sv-hint">What else bothers you?</span>
          <input class="sv-field" type="text" name="issue_other" maxlength="300" placeholder="In a few words" value="${esc(a.issue_other ?? '')}"></label>
      </fieldset>
      <fieldset class="sv-q" id="q-example"><legend>Show us one moment <small>Optional, and the most useful thing you can give us</small></legend>
        ${matches.length ? `<p class="sv-hint">Which match?</p><div class="sv-chips sv-matches">${recent.map(mchip).join('')}
            ${older.length ? `<button type="button" class="sv-more" id="sv-more" aria-expanded="${openList}" aria-controls="sv-all">Another match</button>` : ''}</div>
          ${older.length ? `<div class="sv-all" id="sv-all"${openList ? '' : ' hidden'}>${byDay(older).map(([d, list]) => `<p class="sv-day">${esc(d)}</p><div class="sv-chips sv-matches">${list.map(mchip).join('')}</div>`).join('')}</div>` : ''}` : ''}
        <div class="sv-row">
          <label class="sv-min"><span class="sv-hint">Minute</span><input class="sv-field" type="number" name="minute" inputmode="numeric" min="1" max="130" placeholder="67" value="${esc(a.minute ?? '')}"></label>
          <label class="sv-what"><span class="sv-hint">What happened?</span><input class="sv-field" type="text" name="example" maxlength="1000" placeholder="Their striker was clearly offside and it stood" value="${esc(a.example ?? '')}"></label>
        </div>
      </fieldset>
    </section>
    <section class="lg-card sv-card" aria-labelledby="sv-next">
      <div class="lg-card-head"><h2 id="sv-next">Your vote</h2></div>
      ${q('direction', 'Which way should we take the engine?', `<div class="sv-ways">${WAYS.map(([v, t, d]) => `<label class="sv-way"><input type="radio" name="direction" value="${v}"${a.direction === v ? ' checked' : ''}>
          <span class="sv-way-l">${v}</span><span class="sv-way-t"><b>${esc(t)}</b>${esc(d)}</span></label>`).join('')}</div>`)}
      <fieldset class="sv-q" id="q-other"><legend>Anything else? <small>Optional</small></legend>
        <textarea class="sv-field sv-area" name="other" maxlength="1000" rows="3" placeholder="Ideas, other problems, what you like">${esc(a.other ?? '')}</textarea>
      </fieldset>
      <p class="sv-status" id="sv-status" role="status"></p>
      <button class="btn sv-go" type="submit"><span class="spin" aria-hidden="true"></span><span class="label">${mine ? 'Update my answers' : 'Send my answers'}</span></button>
    </section>
  </form>`;

  const intro = `<section class="lg-card sv-intro" aria-labelledby="sv-title">
      <h1 class="sv-title" id="sv-title" tabindex="-1">Match engine survey</h1>
      <p class="sv-lead">About a minute of taps. Your answers go to the league office only and decide what we fix next.${club ? ` You're answering for <b>${esc(club.name)}</b>.` : ''}</p>
      ${mine ? `<p class="sv-done">You answered on ${esc(day(mine.updated_at))}. Change anything and send it again.</p>` : ''}
    </section>`;

  main.innerHTML = `<div class="sv">${intro}${canAnswer ? form() : '<section class="lg-card sv-card"><p class="sv-lead">Only managers with a club can answer.</p></section>'}<div id="sv-results"></div></div>`;
  main.setAttribute('aria-busy', 'false');
  styleCards();

  const f = main.querySelector('#sv');
  if (f) wire(f, c, Boolean(mine));
  if (office && !preview) results(main.querySelector('#sv-results'), c);
}

function wire(f, c, had) {
  const status = f.querySelector('#sv-status'), go = f.querySelector('.sv-go');
  const boxes = [...f.querySelectorAll('input[name="issues"]')];
  const count = () => {
    const n = boxes.filter(b => b.checked).length;
    boxes.forEach(b => { b.disabled = !b.checked && n >= MAX_ISSUES; });
    f.querySelector('#sv-count').textContent = n ? `${n} of ${MAX_ISSUES}` : '';
  };
  const elseBox = f.querySelector('#sv-else');
  boxes.forEach(b => b.addEventListener('change', () => {
    count();
    if (b.value === 'other') { elseBox.hidden = !b.checked; if (b.checked) elseBox.querySelector('input').focus(); }
  }));
  count();
  const more = f.querySelector('#sv-more');
  more?.addEventListener('click', () => {
    const open = more.getAttribute('aria-expanded') !== 'true';
    more.setAttribute('aria-expanded', String(open));
    f.querySelector('#sv-all').hidden = !open;
  });
  // A match chip taps off again (radios can't be unticked by themselves)
  f.querySelectorAll('input[name="fixture"]').forEach(r => r.addEventListener('click', () => {
    if (r.dataset.was === '1') { r.checked = false; r.dataset.was = ''; } else { f.querySelectorAll('input[name="fixture"]').forEach(x => { x.dataset.was = ''; }); r.dataset.was = '1'; }
  }));
  f.querySelectorAll('input[name="fixture"]:checked').forEach(r => { r.dataset.was = '1'; });
  f.addEventListener('change', e => { const q = e.target.closest('.sv-q'); q?.classList.remove('is-missing'); q?.querySelector('.sv-miss')?.setAttribute('hidden', ''); status.textContent = ''; status.className = 'sv-status'; });

  f.addEventListener('submit', async e => {
    e.preventDefault();
    const val = n => f.querySelector(`[name="${n}"]:checked`)?.value ?? null;
    const missing = REQUIRED.filter(n => !val(n));
    f.querySelectorAll('.sv-q').forEach(q => { q.classList.remove('is-missing'); q.querySelector('.sv-miss')?.setAttribute('hidden', ''); });
    if (missing.length) {
      missing.forEach(n => { const q = f.querySelector(`#q-${n}`); q.classList.add('is-missing'); q.querySelector('.sv-miss').removeAttribute('hidden'); });
      status.className = 'sv-status is-err';
      status.textContent = missing.length === 1 ? 'One question still needs an answer.' : `${missing.length} questions still need an answer.`;
      f.querySelector(`#q-${missing[0]}`).scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    const minute = parseInt(f.minute.value, 10);
    const row = {
      happy: Number(val('happy')), fair: val('fair'), goals: val('goals'), tactics: val('tactics'), direction: val('direction'),
      priority: val('priority'), pace: val('pace'), follow: val('follow'), device: val('device'),
      issues: boxes.filter(b => b.checked).map(b => b.value), fixture: val('fixture'),
      issue_other: boxes.some(b => b.checked && b.value === 'other') ? f.issue_other.value.trim() || null : null,
      minute: minute >= 1 && minute <= 130 ? minute : null, example: f.example.value.trim() || null, other: f.other.value.trim() || null,
    };
    go.disabled = true; go.classList.add('is-busy');
    const { error } = await c.from('engine_survey').upsert(row, { onConflict: 'user_id' });
    go.disabled = false; go.classList.remove('is-busy');
    if (error) { status.className = 'sv-status is-err'; status.textContent = 'Your answers didn’t send. Check your connection and press the button again.'; return; }
    status.className = 'sv-status is-ok';
    status.textContent = had ? 'Answers updated. Thanks.' : 'Answers sent. Thanks, that helps a lot.';
    had = true;
    go.querySelector('.label').textContent = 'Update my answers';
    const res = document.getElementById('sv-results');
    if (res?.dataset.on) results(res, c);
  });
}

// The office's view: who has answered, the counts for each question, and every written answer.
async function results(el, c) {
  el.dataset.on = '1';
  const [{ data: rows, error }, all, fx] = await Promise.all([
    c.from('engine_survey').select('*').order('updated_at', { ascending: false }),
    clubs().catch(() => []),
    c.from('fixtures').select('id, home, away, starts_at').range(0, 1999).then(r => r.data || []).catch(() => []),
  ]);
  if (error) { el.innerHTML = '<section class="lg-card sv-card"><p class="sv-lead">The answers didn’t load.</p></section>'; return; }
  const n = rows.length, name = code => all.find(x => x.code === code)?.name || code || 'No club';
  const fxName = id => { const m = fx.find(x => x.id === id); return m ? `${m.home} v ${m.away}, ${day(m.starts_at)}` : ''; };
  const answered = new Set(rows.map(r => r.club));
  const waiting = all.filter(x => !answered.has(x.code));
  const bars = (list, pick) => `<ul class="sv-bars">${list.map(([v, l]) => {
    const k = rows.filter(r => pick(r, v)).length, pc = n ? Math.round(100 * k / n) : 0;
    return `<li><span class="sv-bar-l">${esc(l)}</span><span class="sv-bar"><i style="width:${pc}%"></i></span><b>${k}</b></li>`;
  }).join('')}</ul>`;
  const issueList = [...ISSUES].sort((x, y) => rows.filter(r => r.issues.includes(y[0])).length - rows.filter(r => r.issues.includes(x[0])).length);
  const avg = n ? (rows.reduce((s, r) => s + r.happy, 0) / n).toFixed(1) : '–';
  const words = rows.filter(r => r.example || r.other || r.fixture || r.issue_other);

  el.innerHTML = `<section class="lg-card sv-card sv-res" aria-labelledby="sv-res-t">
      <div class="lg-card-head"><h2 id="sv-res-t">Answers so far</h2><span class="sv-count">${n} of ${all.length} clubs</span></div>
      <p class="sv-lead">${waiting.length ? `Still to answer: ${waiting.map(x => esc(x.code)).join(', ')}.` : 'Every club has answered.'} Only the office sees this.</p>
      ${n ? `<h3 class="sv-strip">Your vote</h3>${bars(WAYS.map(([v, t]) => [v, `${v}: ${t}`]), (r, v) => r.direction === v)}
      <h3 class="sv-strip">Happy with matches <span>average ${avg} of 5</span></h3>${bars(HAPPY.map(([v, l]) => [v, `${v} ${l}`]), (r, v) => r.happy === v)}
      ${Object.entries({ ...PICKS, ...WATCH }).map(([k, p]) => `<h3 class="sv-strip">${esc(p.q)}</h3>${bars(p.opts, (r, v) => r[k] === v)}`).join('')}
      <h3 class="sv-strip">What bothers them</h3>${bars(issueList, (r, v) => r.issues.includes(v))}
      <h3 class="sv-strip">In their words <span>${words.length}</span></h3>
      <ul class="sv-words">${words.map(r => `<li><b>${esc(name(r.club))}</b>${r.fixture ? `<span class="sv-at">${esc(fxName(r.fixture))}${r.minute ? `, ${r.minute}'` : ''}</span>` : r.minute ? `<span class="sv-at">${r.minute}'</span>` : ''}
          ${r.example ? `<p>${esc(r.example)}</p>` : ''}${r.issue_other ? `<p><span class="sv-at">Also bothers them:</span> ${esc(r.issue_other)}</p>` : ''}${r.other ? `<p class="sv-else">${esc(r.other)}</p>` : ''}</li>`).join('') || '<li><p>No written answers yet.</p></li>'}</ul>` : ''}
    </section>`;
}
