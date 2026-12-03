// Editor -> History, the sums (no page code, so tests/history-edit.test.mjs can run them without a browser).
//
//   SOURCES                         where a trophy's winner can come from (history_competitions.source, 0114)
//   single(comp)                    true when a trophy has one holder and no runner-up (the Shield, the Wooden spoon)
//   placesOf(comp)                  [['winner', 'Winner'], ['runner_up', 'Runner-up']], or one place for a single holder
//   suggest(comp, season, opts)     what the results say for a trophy in the season being played:
//                                     { winner, runner_up?, why } once it is decided, { pending: why } before, null for a trophy filled in by hand
//   draftOf(record, h, opts)        a season's form state (opts.auto: add the trophies that fill themselves in): { name, league, notes, comps: [id], picks: { 'comp:place': 'c:TUR' | 'p:3' | '' }, art: { 'comp:place': path } }
//   changes(record, h, draft)       the award rows to write when a draft is saved: { put: [{ id?, competition, place, club, past_team, art_path }], drop: [id] }
import { grandFinal } from './seasons-tab.js';
import { shield, woodenSpoon } from './league-table.js';

export const SOURCES = [
  ['', 'By hand'],
  ['final', 'The Grand Final'],
  ['shield', 'Top of the table'],
  ['spoon', 'Bottom of the table'],
  ['cup', 'The cup final'],   // the season's cup with the same name as the trophy
];

export const single = c => c.source === 'shield' || c.source === 'spoon' || /spoon|shield/i.test(c.name || '');
export const placesOf = c => (single(c)
  ? [['winner', c.source === 'spoon' || /spoon/i.test(c.name || '') ? 'Last place' : 'Holder']]
  : [['winner', 'Winner'], ['runner_up', 'Runner-up']]);
export const key = (comp, place) => `${comp}:${place}`;
export const teamValue = a => (!a ? '' : a.club ? `c:${a.club}` : a.past_team ? `p:${a.past_team}` : '');

// The cup in this season with the trophy's name (the Summer Cup), and its final's result.
function cupFinal(comp, season) {
  const cup = (season.cups || []).find(c => c.name.trim().toLowerCase() === comp.name.trim().toLowerCase());
  if (!cup) return { pending: `No cup called ${comp.name} this season.` };
  const fx = season.fixtures.find(f => f.cup === cup.key && f.stage === 'GF' && !f.test);
  if (!fx) return { pending: `Decided by the ${cup.name} Final (not in the fixtures yet).` };
  const r = fx.result;
  if (!r || r.home == null) return { pending: `Decided by the ${cup.name} Final.` };
  const won = r.home > r.away ? fx.home : r.away > r.home ? fx.away : r.pens?.winner;
  if (!won) return { pending: `The ${cup.name} Final was drawn with no shootout recorded. Pick the winner.` };
  return { winner: won, runner_up: won === fx.home ? fx.away : fx.home, why: `From the ${cup.name} Final` };
}

export function suggest(comp, season, { now = new Date() } = {}) {
  if (!comp.source || !season) return null;
  if (comp.source === 'final') {
    const f = grandFinal(season.fixtures.filter(x => x.result));
    return f?.winner ? { winner: f.winner, runner_up: f.runnerUp, why: 'From the Grand Final' } : { pending: 'Decided by the Grand Final.' };
  }
  if (comp.source === 'shield') {
    const s = shield(season, { now });
    return s ? { winner: s.winner, why: 'Top of the table' } : { pending: 'Decided when every league match is played.' };
  }
  if (comp.source === 'spoon') {
    const s = woodenSpoon(season, { now });
    return s ? { winner: s.winner, why: 'Bottom of the table' } : { pending: 'Decided when every league match is played.' };
  }
  if (comp.source === 'cup') return cupFinal(comp, season);
  return null;
}

// record: the history_seasons row (null for a season not saved yet). h: { comps, awards }.
// A saved season shows the trophies it has winners for; a new one starts with the trophies that fill themselves in
// (only cups this season actually has, when it is the season being played).
export function draftOf(record, h, { league = null, name = '', season = null, auto = !record } = {}) {
  const mine = record ? h.awards.filter(a => a.season === record.id) : [];
  const picks = {}, art = {};
  for (const a of mine) { picks[key(a.competition, a.place)] = teamValue(a); if (a.art_path) art[key(a.competition, a.place)] = a.art_path; }
  let comps = h.comps.filter(c => mine.some(a => a.competition === c.id)).map(c => c.id);
  if (auto) {   // a new season, or the season being played: also every trophy that fills itself in
    const hasCup = c => (season?.cups || []).some(x => x.name.trim().toLowerCase() === c.name.trim().toLowerCase());
    comps = h.comps.filter(c => comps.includes(c.id) || (c.source && (c.source !== 'cup' || hasCup(c)))).map(c => c.id);
  }
  return { name: record?.name ?? name, league: record ? record.league : league, notes: record?.notes || '', comps, picks, art, newLeague: null };
}

export function changes(record, h, d) {
  const mine = record ? h.awards.filter(a => a.season === record.id) : [];
  const put = [], drop = [];
  for (const c of h.comps) {
    for (const [place] of [['winner'], ['runner_up']]) {
      const k = key(c.id, place), was = mine.find(a => a.competition === c.id && a.place === place);
      const keep = d.comps.includes(c.id) && placesOf(c).some(([p]) => p === place);
      const v = keep ? d.picks[k] || '' : '';
      if (!v) { if (was) drop.push(was.id); continue; }
      const who = v.startsWith('c:') ? { club: v.slice(2), past_team: null } : { club: null, past_team: Number(v.slice(2)) };
      const art_path = d.art[k] || null;
      if (was && teamValue(was) === v && (was.art_path || null) === art_path) continue;
      put.push({ ...(was ? { id: was.id } : {}), competition: c.id, place, ...who, art_path });
    }
  }
  return { put, drop };
}
