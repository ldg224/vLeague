// Claude FC: the club the computer runs in a live trial match (js/live.js). Eighteen made-up players at about the level of the squad they face, so the
// match is a fair one. In memory only: Claude FC is never in the league, and nobody else sees its players.
//   withClaudeFC(season, code) -> a copy of the season with Claude FC in it     code: the club it will play
//   GAME_PLANS                    how it sets up: one is picked at random before kick-off
import { generate } from './names.js';
import { PRESETS } from './pitch.js';

export const CLAUDE_FC = 'CLD';
export const GAME_PLANS = [['4-3-3', 'High press'], ['4-2-3-1', 'Possession'], ['4-4-2', 'Balanced'], ['3-5-2', 'Counter'], ['4-3-3', 'Balanced']].map(([formation, preset]) => ({ formation, tactics: PRESETS[preset] }));

export function withClaudeFC(season, code) {
  const squad = season.players.filter(p => p.team === code);
  // Its players' average (attack and defence) matches the best 14 it faces: a squad's worst reserves never play.
  const level = p => (Number(p.offense) + Number(p.defense)) / 2, best = squad.map(level).sort((a, b) => b - a).slice(0, 14);
  const mean = best.length ? best.reduce((a, b) => a + b, 0) / best.length : 5.5;
  const made = generate(18, season.players.map(p => p.name), { mean, spread: 1 });
  const off = mean - made.map(level).reduce((a, b) => a + b, 0) / made.length;   // take out the luck of the draw
  const fit = v => Math.min(10, Math.max(1, Math.round((Number(v) + off) * 10) / 10));
  const players = made.map((p, i) => ({ ...p, id: `cfc${i + 1}`, team: CLAUDE_FC, offense: fit(p.offense), defense: fit(p.defense) }));
  return { ...season, teams: [...season.teams, { code: CLAUDE_FC, name: 'Claude FC', colour: '#d97757' }], players: [...season.players, ...players] };
}
