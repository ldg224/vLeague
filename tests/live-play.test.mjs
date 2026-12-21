// Run with:  node --test "tests/*.test.mjs"
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { clockText } from '../js/live-play.js';

test('the live match clock', () => {
  const periods = [{ period: 1, start_t: 0, end_t: 2790 }, { period: 2, start_t: 2790 }];
  assert.equal(clockText([], 5), '0:00');
  assert.equal(clockText(periods, 0), '0:00');
  assert.equal(clockText(periods, 1421), '23:41');
  assert.equal(clockText(periods, 2761), '45+2');
  assert.equal(clockText(periods, 2790), '45:00');
  assert.equal(clockText(periods, 2790 + 2705), '90+1');
});

test('the page and the engine agree on the number of substitutions', () => {
  const read = f => readFileSync(new URL(f, import.meta.url), 'utf8');
  assert.equal(read('../js/live.js').match(/SUBS = (\d+)/)[1], read('../js/sim/hcl_sim/live.py').match(/MAX_SUBS = (\d+)/)[1]);
});
