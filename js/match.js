// The match page (website revamp, WR-31): one match at match.html?id=<fixture id>, signed-in only (WR-02). The league header card, then a match
// header card in FotMob's order: the round, a strip with the date and the ground, the two clubs with the middle block (kick-off and a live
// countdown, or the score and "Full time", or LIVE and the minute), the scorers under each club, then the tabs.
//   Upcoming: Preview, Head-to-Head.   Finished or live: Facts, Lineup, Stats, Head-to-Head.   (no Table, no Commentary)
// Each tab has its own address (match.html?id=7#lineup). The tab cards arrive card by card (WR-32 onwards); until then a tab says so.
// Spoiler-free mode: a result, the scorers and the red cards stay out of the header until the viewer chooses "Show".
// Localhost only, to look at it without signing in: match.html?id=...&preview&mine=TUR&theme=light
import { plink, nameLinker } from './player-link.js';
import { tag } from './preseason.js';
import { chrome, esc, clubs, crestUrl } from './member.js';
import { currentUser, myProfile } from './auth.js';
import { paintClub, startSilk, styleCards } from './shell.js';
import { mountSubFrame } from './frame.js';
import { loadSeason, kickoff, status, shownScore, shownGoals, liveMinute, liveShow, liveState, liveSimTime, onAir, finished, matchUrl, varPending, VAR_CHIP } from './dashboard-data.js';
import { countedFixtures, totals } from './season-stats.js';
import { demoMatchSeason } from './demo-match.js';
import { crest, teamOf, nameOf, fullNameOf, useClubs, time } from './places.js';
import { prefs, spoilerHidden, revealScore } from './prefs.js';
import { paint, quietly } from './paint.js';
import { icon } from './icons.js';
import { accentFor, isHex } from './club-colour.js';
import { loadLineups, lineupCard } from './match-lineup.js';
import { boostSides, playBoostIntro } from './boost-intro.js';
import { formCard } from './match-form.js';
import { insights, insightsCard } from './match-insights.js';
import { chanceCard, venueCard } from './match-side.js';
import { groundOf } from './ground.js';
import { loadChanceSheets } from './win-chance.js';
import { h2hCard } from './match-h2h.js';
import { loadMatchFile, prepareMatchFile, isStale, staleBanner, latestVersion, forgetMatchFile } from './match-file.js';
import { factsView } from './match-facts.js';
import { playedCard } from './match-played.js';
import { statsView } from './match-stats.js';
import { shotMapCard, shotMapClick } from './match-shotmap.js';
import { goalMark } from './match-marks.js';
import { liveReactions } from './reactions.js';
import { playerCard, MatchPlayer } from './viewer/player.js';
import { loadKits, loadFixtureKits, matchKits } from './kits-data.js';
import { loadHistory } from './history-data.js';
import { resolveLook, boardOf, artOf, artInk, isEventLook, SCENES, stageName, matchHeading } from './looks.js';
import { cupLabel } from './summer-cup.js';
import { startPageLook } from './look-page.js';
import { drawLookArt, drawLookFx } from './viewer/look-canvas.js';

chrome();
const main = document.getElementById('main');
const q = new URLSearchParams(location.search), id = q.get('id');
const preview = ['localhost', '127.0.0.1'].includes(location.hostname) && q.has('preview');
const TABS = {
  upcoming: [['preview', 'Preview'], ['h2h', 'Head-to-Head']],
  played: [['facts', 'Facts'], ['lineup', 'Lineup'], ['stats', 'Stats'], ['h2h', 'Head-to-Head']],
};
const SOON = {
};
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const when = d => `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}, ${time(d)}`;
const countdown = ms => {
  const s = Math.max(0, Math.floor(ms / 1000)), d = Math.floor(s / 86400), p = n => String(n).padStart(2, '0');
  return `${d ? `${d}d ` : ''}${p(Math.floor(s % 86400 / 3600))}:${p(Math.floor(s % 3600 / 60))}:${p(s % 60)}`;
};

let season = null, fx = null, rows = [], mine = null, demo = null;
try {
  const user = preview ? { id: 'preview' } : await currentUser().catch(() => null);
  if (!user) { location.replace('index.html?signin'); await new Promise(() => {}); }   // signed-out visitors only see sign-in (WR-02)
  if (preview && q.get('theme')) document.documentElement.dataset.theme = q.get('theme');
  [rows, season] = await Promise.all([clubs().catch(() => []), loadSeason().catch(() => null)]);
  useClubs(rows);
  if (!preview) await prefs().catch(() => null);
  const prof = preview ? { role: q.has('office') ? 'office' : 'manager', club: q.get('mine') } : await myProfile().catch(() => null);
  mine = rows.find(c => c.code === prof?.club) || null;
  paintClub(mine);
  startSilk();   // the contour lines and the silk in the cards, as on the league page
  document.body.classList.add('has-club');   // no club (a fan): the panel in vLeague blue (paintClub)
  mountSubFrame(document.getElementById('frame'), { office: prof?.role === 'office', crest: mine?.crest_path ? crestUrl(mine.crest_path) : '', here: '', title: '', club: Boolean(prof?.club), back: { href: 'league.html#fixtures', label: 'Matches' } });
  // ?demo=6 (localhost or the office): made-up players, results and locked line-ups for the league's real clubs, as on the league page.
  demo = q.has('demo') && (preview || prof?.role === 'office') ? Number(q.get('demo') || 6) : null;
  if (demo != null) season = demoMatchSeason(rows, demo);
  if (demo != null && preview && q.has('pre')) season.fixtures.forEach(f => { f.preseason = true; f.exhibition = true; });   // localhost only: look at a preseason match page
  if (demo != null && preview && q.has('tbc')) Object.assign(season.fixtures.find(f => String(f.id) === String(id)) || season.fixtures[0], { home: null, home_label: 'Winner Game 1', name: 'Game 3', result: undefined });   // localhost only: the match as a final before its teams are known (1.57.0)
  if (demo != null && q.get('boost')) for (const code of q.get('boost').split(',')) if (season.demoSheets[code]) season.demoSheets[code].boost = true;   // the demo (localhost or the office): ?boost=CCF,SKS to watch the Boosted Captain entrance
  if (demo != null && q.get('items')) for (const pair of q.get('items').split(',')) {   // the demo: ?items=CCF:golden_captain,SKS:sports_drink shows match items (S-53); a player item goes on the first outfield player
    const [code, item] = pair.split(':'), s = season.demoSheets[code];
    if (s && item) s.items = { [item]: ['sports_drink', 'golden_boots'].includes(item) ? String(Object.entries(s.lineup).find(([sl]) => sl !== 'GK')?.[1]) : true };
  }
  if (demo != null && q.get('shape')) {   // the demo (localhost or the office): ?shape=CCF gives that club an own shape (S-49): full-backs pushed on, the striker higher
    const { spotsOf, cleanShape } = await import('./pitch.js');
    for (const code of q.get('shape').split(',')) {
      const sh = season.demoSheets[code]; if (!sh) continue;
      const own = Object.fromEntries(Object.entries(spotsOf(sh.formation, null)).filter(([sl]) => sl !== 'GK').map(([sl, at]) => [sl, [at.x, at.y + ({ LB: 9, RB: 9, ST: 6 }[sl] || 0)]]));
      sh.shape = cleanShape(sh.formation, own);
    }
  }
  fx = season?.fixtures.find(f => String(f.id) === String(id)) || (demo != null ? season.fixtures[0] : null) || null;
  // Localhost preview of the demo only: ?look=summer_cup dresses the match in a look, &cup makes it a Summer Cup group match (S-51)
  if (preview && demo != null && fx && q.get('look')) {
    fx.look = q.get('look');
    if (q.has('cup')) { fx.cup = 'summer_2026'; fx.cup_name = 'Summer Cup'; season.cups = [{ key: 'summer_2026', name: 'Summer Cup', groups: { A: ['SSF', 'TUR', 'DTP', 'LFC'], B: ['VVS', 'PRF', 'CFC', 'NGY'], C: ['LAU', 'SKS', 'CCF'] } }]; }
  }
  if (fx && preview && q.get('look')) {   // localhost only: ?look=opening_week to see a look on the real viewer and the header (&stage=SF for a semi-final)
    fx.look = q.get('look'); fx.stage = q.get('stage') || fx.stage;
    season.looks = { [fx.look]: { key: fx.look, name: fx.look, settings: {} }, ...season.looks };
  }
  if (!fx && id && season && !preview) {   // an old id (before ids followed the round codes, db 0079): find where it went and put the new one in the address
    const { db } = await import('./auth.js');
    let data = null;
    try { ({ data } = await (await db()).from('fixture_aliases').select('fixture').eq('old', id).maybeSingle()); } catch { /* no alias: the not-found card below */ }
    fx = data?.fixture ? season.fixtures.find(f => String(f.id) === String(data.fixture)) || null : null;
    if (fx) { q.set('id', fx.id); history.replaceState(history.state, '', `${location.pathname}?${q}${location.hash}`); }
  }
  if (!fx) main.innerHTML = '<div class="mh"><section class="lg-card"><p class="empty">That match couldn’t be found. <a href="league.html#fixtures">See all matches</a></p></section></div>';
  else {
    // Localhost preview only: ?file=_t/match.json lays a real engine match file (clubs AAA and BBB) over this demo match, to look at the match viewer.
    if (preview && q.get('file') && fx) { const txt = (await (await fetch(q.get('file'))).text()).replaceAll('"AAA"', JSON.stringify(fx.home)).replaceAll('"BBB"', JSON.stringify(fx.away));
      // the header shows the same match as the file, not the made-up result: built by summariseMatch, as a saved result is (score, scorers,
      // and for a knockout extra time and the shootout, S-52)
      const { summariseMatch } = await import('./simulate.js');
      if (fx.result) fx.result = { ...fx.result, ...summariseMatch(JSON.parse(txt)) };
      fx.demoFile = prepareMatchFile(JSON.parse(txt));
    }
    start();
  }
} catch (e) {
  main.innerHTML = `<p class="empty">The match page didn’t load. ${esc(e.message || '')} <a href="match.html?id=${esc(id)}">Try again</a></p>`;
}
main.setAttribute('aria-busy', 'false');

function start() {
  // A final before its teams are known (1.57.0): a side can be the office's words ("Winner Game 1") instead of a club. The page then shows the
  // match's name, time and the words, and keeps the preview, line-ups and head-to-head until both clubs are in.
  const tbc = !fx.home || !fx.away;
  const sideTeam = k => (fx[k] ? teamOf(season, fx[k]) : { code: '', name: fx[`${k}_label`] || 'To be decided', colour: '#5f6b7a', tbc: true });
  const home = sideTeam('home'), away = sideTeam('away');
  const club = code => rows.find(c => c.code === code);
  const state = () => {
    const now = demo != null ? new Date(q.get('now') || '2027-01-01T00:00:00') : new Date();   // the demo's matches are dated in the coming days: seen after all of them by default, or ?now=2026-10-14T12:00
    const st = (preview || demo != null) && q.has('as-upcoming') ? 'upcoming' : status(fx, season, now);   // as-upcoming: localhost or demo only, to see the Preview tab on a played match
    return { now, st, played: st === 'live' || st === 'ft', hid: spoilerHidden(fx, season, now) };
  };
  const tabsFor = st => (tbc ? [['preview', 'Preview']] : st === 'live' || st === 'ft' ? TABS.played : TABS.upcoming);
  const tabNow = st => { const t = location.hash.slice(1), list = tabsFor(st); return list.some(x => x[0] === t) ? t : list[0][0]; };
  const redsOf = code => (fx.result?.cards || []).filter(c => c.team === code && (c.card === 'red' || c.card === 'second_yellow')).length;

  // ---- an event's look on the header, the same design as the scoreboard on the video. Only the events change this page: a normal week (Classic) and a preseason match stay as they are.
  const look = !fx.preseason && isEventLook(fx.look) ? resolveLook(fx.look, season?.looks?.[fx.look]) : null;
  const lookVars = () => {
    const b = boardOf(look);
    return `--l-bg1:${b.bg[0]};--l-bg2:${b.bg[1]};--l-edge:${b.edge};--l-ink:${b.ink};--l-p1:${b.plate[0]};--l-p2:${b.plate[1]};--l-pink:${b.plateInk};--l-clock:${b.clock};--l-clockink:${b.clockInk}`;
  };
  const plateText = () => {
    const big = stageName(fx) || season.rounds?.[fx.week]?.name || fx.round || `Round ${fx.week}`;
    if (fx.cup && !fx.stage) return `${big} · ${cupLabel(fx, season).toUpperCase()}`;   // a Summer Cup group match: "Round 7 · SUMMER CUP · GROUP A" (S-51)
    return look.banner && !fx.stage && !big.toLowerCase().includes(look.banner.toLowerCase()) ? `${big} · ${look.banner}` : big;
  };
  // The look's artwork behind the band, drawn again only when the band changes size. Moving pieces are on the page's background (js/look-page.js), not here.
  const dressHead = () => {
    const cv = document.querySelector('.mh-art');
    if (!cv) return;
    const w = cv.clientWidth, h = cv.clientHeight, k = Math.min(devicePixelRatio || 1, 2), size = `${w}x${h}x${k}`;
    if (!w || !h || cv.dataset.size === size) return;
    cv.dataset.size = size; cv.width = w * k; cv.height = h * k;
    const c = cv.getContext('2d'); c.scale(k, k);
    drawLookArt(c, 0, 0, w, h, artOf(look), artInk(look), 0);
    if (look.theme) drawLookFx(c, 0, 0, w, h, look.theme);
    else if (look.key === 'grand_final') drawLookFx(c, 0, 0, w, h, { fx: ['sparkle'], score: ['#ffe566', '#ffd700'] });
  };

  // ---- the middle block
  const middle = ({ now, st, played, hid }) => {
    if (played && hid) {
      return `<strong class="mh-score is-hidden" aria-label="Score hidden"><b>–</b><i>·</i><b>–</b></strong><span class="mh-sub">${st === 'live' ? 'Live' : 'Full time'}</span>
        <p class="mh-hide">Results hidden · <button type="button" data-reveal>Show</button></p>`;
    }
    if (played) {
      const sc = shownScore(fx, season, now), live = st === 'live' ? liveState(fx, season, now) : null;
      const reds = side => (live ? live.reds[side] : redsOf(side === 'home' ? fx.home : fx.away));
      const mark = n => (n ? `<span class="mh-reds" aria-label="${n === 1 ? 'Sent off' : `${n} sent off`}">${'<i></i>'.repeat(Math.min(n, 3))}</span>` : '<span></span>');
      // S-52: a knockout decided after extra time or on penalties says so under the score once it is over.
      const done = fx.result.pens ? `${fx.result.pens.home}-${fx.result.pens.away} on penalties` : fx.result.extra_time ? 'After extra time' : 'Full time';
      return `${reds('home') || reds('away') ? `<span class="mh-redrow">${mark(reds('home'))}${mark(reds('away'))}</span>` : ''}<strong class="mh-score${live ? ' is-live' : ''}"><b>${sc.home}</b><i>–</i><b>${sc.away}</b></strong>${live && varPending(fx, season, now) ? `<span class="mh-var">${VAR_CHIP} Checking a goal</span>` : ''}
        <span class="mh-sub${live ? ' is-live' : ''}">${live ? ({ pre: `Kick-off in <span data-until="${+kickoff(fx)}">${countdown(kickoff(fx) - now)}</span>`, half: 'Half-time', end: 'Full time' }[liveShow(fx, season, now)?.kind] || `LIVE ${liveMinute(fx, season, now) ?? ''}′`) : done}</span>`;
    }
    if (st === 'postponed') return '<strong class="mh-ko">Postponed</strong>';
    const k = kickoff(fx);
    if (!k) return '<strong class="mh-ko">TBA</strong>';
    return `<strong class="mh-ko">${esc(time(k))}</strong><span class="mh-sub mh-count" data-until="${+k}">${st === 'awaiting' ? 'Kicking off' : ''}</span>`;
  };

  // ---- scorers under each club, with a ball in the middle, then the players sent off
  const RED_CARD = '<i class="mh-rc" role="img" aria-label="Red card"></i>';
  const scorers = ({ now, played, hid }) => {
    if (!played || hid) return '';
    const goals = shownGoals(fx, season, now), at = status(fx, season, now) === 'live' ? liveSimTime(fx, season, now) : Infinity;
    const reds = (fx.result.cards || []).filter(c => (c.card === 'red' || c.card === 'second_yellow') && c.t <= at).sort((x, y) => x.t - y.t);   // S-62: listed under the goals once shown, as in the live match (js/live.js)
    if (!goals.length && !reds.length) return '';
    const off = code => reds.filter(c => c.team === code).map(c => `<li class="is-red">${RED_CARD}${plink(c.player, esc(c.name || 'Sent off'))} <small>${esc(c.minute)}′</small></li>`).join('');
    const side = code => goals.filter(g => g.team === code)   // B-51: an own goal's team is the side it counts for
      .sort((a, b) => a.t - b.t);
    // One line per scorer with every minute after the name (Grimaldo 53′ (p), 71′), as FotMob does.
    const lines = list => {
      const by = new Map(), ids = new Map(list.map(g => [g.scorer_name || 'Goal', g.scorer]));
      for (const g of list) { const k = g.scorer_name || 'Goal'; (by.get(k) || by.set(k, []).get(k)).push(`${g.minute}′${g.own_goal ? ' (og)' : g.pen ? ' (p)' : ''}`); }
      return [...by].map(([name, mins]) => `<li>${plink(ids.get(name), esc(name))} <small>${esc(mins.join(', '))}</small></li>`).join('');
    };
    return `<div class="mh-scorers"><ul class="is-home">${lines(side(fx.home))}${off(fx.home)}</ul><span class="mh-ball">${goals.length ? goalMark() : ''}</span><ul class="is-away">${lines(side(fx.away))}${off(fx.away)}</ul></div>`;
  };

  const header = s => {
    const k = kickoff(fx), ground = groundOf(fx, code => club(code)?.stadium), list = tabsFor(s.st), cur = tabNow(s.st);
    const side = (code, t, cls) => {
      if (t.tbc) return `<span class="mh-team ${cls} is-tbc"><span class="mh-nm"><b class="mh-name"><span class="mh-full">${esc(t.name)}</span><span class="mh-short">${esc(t.name)}</span></b></span><span class="mh-badge"><span class="crest is-tbc" style="--s:88px" aria-hidden="true"></span></span></span>`;
      const mgr = club(code)?.manager_name || '';
      return `<a class="mh-team ${cls}" href="team.html?c=${esc(code)}"><span class="mh-nm"><b class="mh-name"><span class="mh-full">${esc(fullNameOf(t))}</span><span class="mh-short">${esc(nameOf(t))}</span></b>${mgr ? `<small class="mh-mgr">${esc(mgr)}</small>` : ''}</span>`
        + `<span class="mh-badge">${crest(t, 88)}</span></a>`;
    };
    const ghost = (code, t, cls) => `<span class="mh-ghost ${cls}" aria-hidden="true"><b class="mh-full">${esc(fullNameOf(t))}</b><b class="mh-code">${esc(code)}</b></span>`;
    return `<section class="lg-card mh-head${fx.preseason ? ' is-pre' : ''}${look ? ` has-look look-${esc(look.key)}` : ''}" aria-label="Match"${look ? ` style="${lookVars()}"` : ''}>
      <div class="mh-band">${look ? `<canvas class="mh-art" aria-hidden="true"></canvas>${SCENES[look.key]?.fireworks ? '<canvas class="mh-fire" aria-hidden="true"></canvas>' : ''}` : ''}
        <p class="mh-round">${esc(matchHeading(look ? plateText() : fx.round || `Round ${fx.week}`, fx.name))}${fx.preseason ? tag : ''}</p>
        <p class="mh-info">${k ? `<span>${icon('calendar-days')}${esc(when(k))}</span>` : ''}${ground ? `<span>${icon('map-pin')}${esc(ground)}</span>` : ''}</p>
        <div class="mh-teams">${ghost(fx.home, home, 'is-home')}${ghost(fx.away, away, 'is-away')}${side(fx.home, home, 'is-home')}<div class="mh-mid">${middle(s)}</div>${side(fx.away, away, 'is-away')}</div>
        ${scorers(s)}
      </div>
      <nav class="mh-tabs" aria-label="Match">${list.map(([t, l]) => `<a href="#${t}"${t === cur ? ' aria-current="page"' : ''}>${esc(l)}</a>`).join('')}</nav>
    </section>`;
  };
  // The Predicted Lineup (WR-32) loads once, then the Preview tab draws it.
  let lineups = null, chanceSheets = [], formHidden = [], history = null, h2hHidden = [];
  let file = null, fileState = 'idle';   // the saved match file (Facts, Lineup, Stats), read once the first time a tab needs it
  let staleBusy = false;   // the "Load the new match" button is reading the new version (B-42)
  let h2hFilter = null;   // the Head-to-Head filter pills (Home or This season, one at a time, kept while the page is open)
  // Season numbers for the lineup pills (WR-33), from the results this account may see (spoiler-free keeps hidden ones out). The choice lasts while the page is open.
  let view = preview && ['season', 'ratings', 'value'].includes(q.get('view')) ? q.get('view') : 'rating';   // ?view= : localhost preview only
  const seasonStats = () => {
    if (demo != null) return new Map(totals(countedFixtures(season.fixtures)).players.map(p => [String(p.id), p]));
    if (preview && q.has('fake')) {   // localhost preview only: made-up numbers, to look at the pills while no real season is played
      const h = id => [...String(id)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
      return new Map((season.players || []).map(p => [String(p.id), { id: p.id, apps: 3, ratingSum: 3 * (5.6 + (h(p.id) % 25) / 10), g: h(p.id) % 4 === 0 ? 2 : h(p.id) % 5 === 0 ? 1 : 0, a: h(p.id) % 3 === 0 ? 1 : 0 }]));
    }
    const now = new Date(), seen = finished(season, now).filter(f => !spoilerHidden(f, season, now));
    return new Map(totals(countedFixtures(seen)).players.map(p => [String(p.id), p]));
  };
  const lctx = () => ({ season, code: { home: fx.home, away: fx.away }, club, team: code => teamOf(season, code), crest, stats: seasonStats(), view });
  // The right-hand column (WR-36): Who will win?, Venue, and on the Preview tab the Insights. On a phone the first two sit above the match content.
  const needFile = () => {
    if (fileState !== 'idle') return;
    fileState = 'loading';
    loadMatchFile(fx).then(d => { file = d; fileState = d ? 'ready' : 'error'; draw(); }).catch(() => { fileState = 'error'; draw(); });
  };
  const body = s => {
    const tab = tabNow(s.st), team = code => teamOf(season, code);
    const own = lineups ? [lineups.home.sheet, lineups.away.sheet].filter(Boolean).map(r => ({ ...r, week: fx.week })) : [];
    const sheets = chanceSheets.length ? chanceSheets.filter(r => r.week === fx.week) : own;   // the same sheets the fixtures and matches pages use, so the win chance agrees everywhere
    const sctx = { st: s.st, club, team, crest, accent: acc, hide: f => spoilerHidden(f, season, s.now), now: s.now, sheets };
    let main, extra = '';
    if (tbc) return { main: `<section class="lg-card mh-soon"><p class="empty">The teams for this match aren’t decided yet. The preview, line-ups and win chances show once both clubs are in.</p></section>`, chance: '', venue: '', extra: '' };
    if (tab === 'preview') {
      const form = formCard(season, fx, { club, team, crest, hide: sctx.hide, url: matchUrl }, s.now);
      formHidden = form.hidden;
      extra = insightsCard(insights(season, fx, { club, hide: sctx.hide, now: s.now, sheets, history }), { team, crest, accent: acc, link: nameLinker(season.players) });
      main = `${lineups ? lineupCard(lineups, lctx()) : '<section class="lg-card mh-soon"><p class="empty">Loading the line-ups…</p></section>'}${form.html}`;
    } else if (tab === 'facts') {
      if (s.hid) main = `<section class="lg-card mh-soon"><p class="empty">Results hidden · <button type="button" data-reveal>Show</button></p></section>`;
      else if (fileState === 'error') main = '<section class="lg-card mh-soon"><p class="empty">The match file isn’t available yet. Try again in a moment.</p></section>';
      else if (!file) { needFile(); main = '<section class="lg-card mh-soon"><p class="empty">Loading the match…</p></section>'; }
      else main = factsView(fx, file, { team, club, accent: acc, players: season.players, horizon: s.st === 'live' ? liveSimTime(fx, season, s.now) : Infinity, live: s.st === 'live' });
    } else if (tab === 'stats') {
      if (s.hid) main = `<section class="lg-card mh-soon"><p class="empty">Results hidden · <button type="button" data-reveal>Show</button></p></section>`;
      else if (fileState === 'error') main = '<section class="lg-card mh-soon"><p class="empty">The match file isn’t available yet. Try again in a moment.</p></section>';
      else if (!file) { needFile(); main = '<section class="lg-card mh-soon"><p class="empty">Loading the stats…</p></section>'; }
      else { const sx = { team, club, crest, accent: acc, players: season.players, horizon: s.st === 'live' ? liveSimTime(fx, season, s.now) : Infinity, live: s.st === 'live' };
        main = (file.events?.some(e => e.type === 'shot') ? shotMapCard(fx, file, sx, shotMap) : '') + statsView(fx, file, sx); }
    } else if (tab === 'lineup') {
      const live = s.st === 'live';
      if (s.hid) main = `<section class="lg-card mh-soon"><p class="empty">Results hidden · <button type="button" data-reveal>Show</button></p></section>`;
      else if (live && fileState === 'error') main = '<section class="lg-card mh-soon"><p class="empty">The match file isn’t available yet. Try again in a moment.</p></section>';
      else if (live && !file) { needFile(); main = '<section class="lg-card mh-soon"><p class="empty">Loading the line-ups…</p></section>'; }   // a live match works its ratings out from the file
      else if (!lineups) main = '<section class="lg-card mh-soon"><p class="empty">Loading the line-ups…</p></section>';
      else main = playedCard(fx, lineups, { ...lctx(), file, live, horizon: live ? liveSimTime(fx, season, s.now) : Infinity });
    } else if (tab === 'h2h') {
      const h = h2hCard(season, fx, { club, team, crest, accent: acc, hide: sctx.hide, url: matchUrl, time: d => time(d), now: s.now }, { home: h2hFilter === 'home', season: h2hFilter === 'season' });
      h2hHidden = h.hidden;
      main = h.html;
    } else {
      main = `<section class="lg-card mh-soon"><p class="empty">${esc(SOON[tab])}</p></section>`;
    }
    return { main, chance: chanceCard(season, fx, sctx), venue: venueCard(fx, sctx), extra };
  };

  const accentOf = c => (isHex(c) ? accentFor(c, document.documentElement.dataset.theme === 'light' ? 'light' : 'dark') : '');
  const clubColour = code => club(code)?.colour || teamOf(season, code)?.colour;
  const acc = code => accentOf(clubColour(code));
  // What each side wears in this match: the Editor's choice, else the team's locked sheet, else a test match's kit; none = automatic (matchKits).
  let kitsAll = null, editorKits = {};
  const pickOf = side => editorKits[fx[side]] || lineups?.[side]?.sheet?.kit || file?.test_kits?.[fx[side]];
  const wear = () => matchKits(kitsAll || {}, fx.home, fx.away, { [fx.home]: clubColour(fx.home), [fx.away]: clubColour(fx.away) }, { [fx.home]: pickOf('home'), [fx.away]: pickOf('away') });
  const shotMap = { sel: null, period: 'all' };   // the shot map's picks, kept across redraws
  const draw = () => {
    const s = state();
    document.title = `${fx.name ? `${fx.name}: ` : ''}${home.tbc ? home.name : nameOf(home)} v ${away.tbc ? away.name : nameOf(away)} | vLeague`;
    const ha = acc(fx.home), aa = acc(fx.away), page = document.getElementById('mh'), b = body(s);
    if (ha) page.style.setProperty('--ha', ha); if (aa) page.style.setProperty('--aa', aa);
    // The header is the match's scoreboard, so it wears this match's shirts. The cards under it keep the clubs' own colours.
    const worn = tbc ? { home: {}, away: {} } : wear(), head = document.getElementById('mh-head'), hw = accentOf(worn.home.field?.main), aw = accentOf(worn.away.field?.main);
    if (hw) head.style.setProperty('--ha', hw); else head.style.removeProperty('--ha');
    if (aw) head.style.setProperty('--aa', aw); else head.style.removeProperty('--aa');
    // Header, content and side column are painted apart, so a pill or a tab only redraws what it changes: the header's colour washes keep drifting and the
    // other cards keep their silk instead of starting their fade again.
    const at = id => document.getElementById(id);
    const changed = [paint(at('mh-stale'), file && isStale(fx, file) ? staleBanner({ busy: staleBusy }) : ''), paint(at('mh-head'), header(s)), paint(at('mh-main'), b.main), paint(at('mh-chance'), b.chance), paint(at('mh-venue'), b.venue), paint(at('mh-extra'), b.extra)];
    if (changed.some(Boolean)) {
      // Each card names its own silk key (its title, else its class), so a card that is made again lands on the same splash and silk phase as before, not on a new one.
      page.querySelectorAll('.lg-card:not([data-silk])').forEach(c => { c.dataset.silk = c.querySelector('h2')?.textContent || c.className; });
      styleCards();
    }
    tickCountdown();
    if (look) dressHead();
    // Boosted captain's entrance (S-33), once the line-ups it lands on are on the page.
    if (lineups && tabNow(s.st) === 'preview') playBoostIntro(fx.id, boostSides(lineups, season.players, c => rows.find(r => r.code === c)?.name || season.teams?.find(t => t.code === c)?.name || c));
    mountViewer(s);
    liveReactions(fx.id, s.st === 'live' && !s.hid);   // the reaction bar while the match is live (S-20A)
  };
  // The match viewer (WR-41), right under the header: highlights, full match and tactical view of a finished match, the live broadcast of a live one. It is built once
  // the match file is in, and only made again when the match changes state (live to full time); it is never redrawn under someone's hand. Hidden results keep it away.
  let viewer = null, viewerKey = '';
  const unmountViewer = () => { viewer?.destroy(); viewer = null; viewerKey = ''; document.documentElement.classList.remove('mp-watching'); const el = document.getElementById('mh-player'); if (el) el.innerHTML = ''; };
  async function mountViewer(s) {
    const slot = document.getElementById('mh-player'), key = s.st;
    if (!slot || !s.played || s.hid || (s.st !== 'live' && s.st !== 'ft')) { if (viewerKey) unmountViewer(); return; }
    if (viewerKey === key) return;
    if (!file) { needFile(); return; }
    if (!file.frames?.data?.length) return;   // a demo match has no ball frames
    if (!lineups || !kitsAll) return;   // the kits decide the shirts and the score bug's colours, and the viewer is only built once; draw() comes back when they're in
    viewerKey = key;
    viewer?.destroy();
    slot.innerHTML = playerCard(s.st);
    viewer = new MatchPlayer({ S: season, FX: fx, st: s.st, data: file, timeline: null, kits: wear() });
    document.documentElement.classList.add('mp-watching');   // the page's drifting silk and contour lines hold still while the picture plays (they re-blend the whole page every frame)
  }
  const tickCountdown = () => {
    const now = Date.now();
    main.querySelectorAll('[data-until]').forEach(el => { if (now < Number(el.dataset.until)) el.textContent = countdown(Number(el.dataset.until) - now); });
  };
  main.innerHTML = '<div class="mh" id="mh"><div id="mh-stale"></div><div id="mh-head"></div><div id="mh-player"></div><div class="mh-cols"><div class="mh-main" id="mh-main"></div><aside class="mh-side" aria-label="About this match"><div id="mh-chance"></div><div id="mh-venue"></div><div id="mh-extra"></div></aside></div></div>';
  draw();
  if (look) {
    new ResizeObserver(dressHead).observe(document.getElementById('mh-head'));
    // The event's confetti, fireworks and props on the page. They hold still while the video plays, as the silk and the contour lines do, so the picture doesn't stutter.
    startPageLook(look,document.documentElement.dataset.theme === 'light' ? 'light' : 'dark', { paused: () => Boolean(viewer?.playing || viewer?.tactical?.playing) });
  }
  if (!tbc) {   // nothing to load for a final whose clubs aren't in yet (1.57.0)
    loadLineups(fx, season, rows, { fake: preview && q.has('fake'), mine: mine?.code || null }).then(l => { lineups = l; draw(); }).catch(() => { lineups = { home: { sheet: null, locked: false }, away: { sheet: null, locked: false }, kits: {} }; draw(); });
    Promise.all([loadKits(), loadFixtureKits(fx.id, fx.home, fx.away)]).then(([k, e]) => { kitsAll = k; editorKits = e; draw(); });
    loadChanceSheets().then(x => { chanceSheets = x; draw(); });
    loadHistory().then(h => { history = h; draw(); }).catch(() => {});   // the league's past seasons, for the Insights
  }
  addEventListener('hashchange', draw);
  main.addEventListener('click', e => { if (shotMapClick(e.target, shotMap)) draw(); });
  main.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[data-sm-shot]')) { e.preventDefault(); if (shotMapClick(e.target, shotMap)) draw(); } });
  // B-42: the match was played again since this file was read. The button reads the season and the file again in place (a person's own click, so it redraws now).
  main.addEventListener('click', async e => {
    if (!e.target.closest('[data-stale-reload]') || staleBusy) return;
    staleBusy = true; draw();
    try {
      const fresh = await loadSeason();
      season = fresh; fx = season.fixtures.find(f => String(f.id) === String(fx.id)) || fx;
      forgetMatchFile(fx.id); unmountViewer(); file = null; fileState = 'idle'; shotMap.sel = null;
      needFile();
    } catch { /* keep what is on screen; the button stays for another try */ }
    staleBusy = false; draw();
  });
  // While the page is open, look every two minutes for the match being played again, so the banner appears without a refresh.
  setInterval(async () => {
    if (document.hidden || !file || file.demoFile || fx.demoFile) return;
    const v = await latestVersion(fx.id);
    if (v && v !== file.latest) { file.latest = v; quietly(draw); }
  }, 120000);
  main.addEventListener('click', async e => {
    const fl = e.target.closest('[data-h2h]');
    if (fl) { h2hFilter = h2hFilter === fl.dataset.h2h ? null : fl.dataset.h2h; draw(); return; }
    if (e.target.closest('[data-reveal-h2h]')) { await revealScore(h2hHidden).catch(() => {}); draw(); return; }
    if (e.target.closest('[data-reveal-form]')) { await revealScore(formHidden).catch(() => {}); draw(); return; }
    const pick = e.target.closest('[data-lview]');
    if (pick) { view = pick.dataset.lview; draw(); return; }
    if (!e.target.closest('[data-reveal]')) return;
    await revealScore([fx.id]).catch(() => {});   // a person's own click, so it redraws straight away
    draw();
  });
  // The countdown ticks in place; the page redraws (quietly) only when the match changes state (kick-off, live, full time) or a live score moves.
  const key = () => { const s = state(); return JSON.stringify([s.st, s.hid, s.played && !s.hid ? shownScore(fx, season, s.now) : null, s.st === 'live' ? [liveShow(fx, season, s.now)?.kind, liveMinute(fx, season, s.now)] : null, s.st === 'live' ? varPending(fx, season, s.now) : null]); };
  let last = key(), asked = 0;
  // S-61: a page opened before the match goes on air has no result yet. From then on it looks again every 15 seconds, so the pre-match show starts by itself.
  const lookForResult = async () => {
    const on = onAir(fx, season), now = Date.now();
    if (tbc || preview || demo != null || fx.result || fx.postponed || !on || now < +on || now > +on + 3 * 3600e3 || now - asked < 15000) return;
    asked = now;
    const fresh = await loadSeason().catch(() => null), f = fresh?.fixtures.find(x => String(x.id) === String(fx.id));
    if (f?.result) { season = fresh; fx = f; }
  };
  setInterval(() => {
    if (document.hidden) return;
    lookForResult();
    tickCountdown();
    const k = key();
    if (k !== last) { last = k; quietly(draw); }
  }, 1000);
}
