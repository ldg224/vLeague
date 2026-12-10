// Run with:  node --test "tests/*.test.mjs"
import test from 'node:test';
import assert from 'node:assert/strict';
import { CLIPS, clipFor, clipTime } from '../js/viewer/half-time-clip.js';

test('only a club with a clip has one', () => {
  assert.equal(clipFor('LFC'), CLIPS.LFC);
  for (const code of ['TUR', undefined, 'constructor']) assert.equal(clipFor(code), null);
});
test('the clip plays once, at its time, inside the two minutes of half-time', () => {
  for (const s of Object.values(CLIPS)) {
    assert.ok(s.at > 0 && s.at + s.dur < 110);
    assert.equal(clipTime(s, s.at - 0.1), null); assert.equal(clipTime(s, s.at), 0);
    assert.ok(clipTime(s, s.at + s.dur - 0.1) > 0); assert.equal(clipTime(s, s.at + s.dur), null);
  }
  assert.equal(clipTime(null, 30), null);
});
