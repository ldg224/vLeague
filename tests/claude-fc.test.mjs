// Run with:  node --test "tests/*.test.mjs"
import test from 'node:test';
import assert from 'node:assert/strict';
import { withClaudeFC, CLAUDE_FC, GAME_PLANS } from '../js/claude-fc.js';
import { isFormation } from '../js/pitch.js';

const season = level => ({ teams: [{ code: 'TUR', name: 'FC Turtle' }], players: Array.from({ length: 16 }, (_, i) => ({ id: i + 1, name: `Player ${i}`, team: 'TUR', position: ['GK', 'DEF', 'MID', 'FWD'][i % 4], offense: level, defense: level })) });

test('Claude FC has a full squad at the level of the club it plays, and the season is left alone', () => {
  for (const level of [4, 6, 8]) {
    const s = season(level), both = withClaudeFC(s, 'TUR'), squad = both.players.filter(p => p.team === CLAUDE_FC);
    assert.equal(squad.length, 18);
    for (const pos of ['GK', 'DEF', 'MID', 'FWD']) assert.ok(squad.some(p => p.position === pos), pos);
    const mean = squad.reduce((a, p) => a + (p.offense + p.defense) / 2, 0) / 18;
    assert.ok(Math.abs(mean - level) < .4, `${mean} v ${level}`);
    assert.equal(new Set(both.players.map(p => String(p.id))).size, 34);
    assert.equal(s.players.length, 16); assert.equal(s.teams.length, 1);
  }
});
test('its game plans can all be played', () => { for (const p of GAME_PLANS) { assert.ok(isFormation(p.formation)); assert.equal(Object.keys(p.tactics).length, 5); } });
