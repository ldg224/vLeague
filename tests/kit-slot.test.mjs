// Run with:  node --test "tests/*.test.mjs"
// The +1 kit unlock (S-53, Advent door 18, db 0106): a fourth special kit, slot special4, only for a club holding a kit_slot item.
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.location ??= { hostname: '', search: '', href: 'http://localhost/' };
const { SLOTS, SPECIALS, FIELD_SLOTS, SLOT_ITEM, kitUnlocked, specialsFor, kitName } = await import('../js/kit.js');
const { matchKits } = await import('../js/kits-data.js');
const { normaliseSheet } = await import('../js/pitch.js');
const { itemsCardHtml } = await import('../js/advent.js');

test('special4 is a special kit an outfield team can wear, named Special 4', () => {
  assert.deepEqual(SPECIALS, ['special', 'special2', 'special3', 'special4']);
  assert.ok(FIELD_SLOTS.includes('special4'));
  assert.ok(SLOTS.some(([s]) => s === 'special4'));
  assert.equal(kitName('special4'), 'Special 4');
  assert.equal(kitName('special4', { name: 'Christmas' }), 'Christmas');
  assert.equal(SLOT_ITEM.special4, 'kit_slot');
});

test('only a club holding the +1 kit unlock can use the fourth special', () => {
  assert.equal(kitUnlocked('special4', []), false);
  assert.equal(kitUnlocked('special4', null), false);
  assert.equal(kitUnlocked('special4', [{ item: 'sports_drink' }, { item: 'santa_hats' }]), false);
  assert.equal(kitUnlocked('special4', [{ item: 'kit_slot', used_week: null }]), true);
  assert.equal(kitUnlocked('special4', ['kit_slot']), true);
  for (const s of ['home', 'away', 'gk', 'special', 'special2', 'special3']) assert.equal(kitUnlocked(s, []), true, s);
  assert.deepEqual(specialsFor([]), ['special', 'special2', 'special3']);
  assert.deepEqual(specialsFor([{ item: 'kit_slot' }]), ['special', 'special2', 'special3', 'special4']);
});

test('a team picked to wear its fourth special wears it in the match views', () => {
  const d = c => ({ design: { colours: [c, '#ffffff', '#000000'] }, logoUrl: '', artUrl: '' });
  const kits = { AAA: { home: d('#e53935') }, BBB: { home: d('#1e3a8a'), special4: d('#22c55e') } };
  assert.equal(matchKits(kits, 'AAA', 'BBB', {}, { BBB: 'special4' }).away.field.main, '#22c55e');
  assert.equal(matchKits(kits, 'BBB', 'AAA', {}, { BBB: 'special4' }).home.field.main, '#22c55e');
  assert.equal(matchKits(kits, 'AAA', 'BBB', {}, {}).away.field.main, '#1e3a8a');   // no pick: its home kit, no clash
  // A clash with no away kit: the fourth special counts among the specials that can tell the shirts apart.
  const clash = { AAA: { home: d('#1e3a8a') }, BBB: { home: d('#1e3a8a'), special4: d('#facc15') } };
  assert.equal(matchKits(clash, 'AAA', 'BBB').away.field.main, '#facc15');
});

test('a saved team sheet keeps special4 as its kit', () => {
  assert.equal(normaliseSheet({ kit: 'special4' }, []).kit, 'special4');
  assert.equal(normaliseSheet({ kit: 'special5' }, []).kit, null);
});

test('the Items card points the +1 kit unlock to the Kits page', () => {
  const html = itemsCardHtml([{ item: 'kit_slot', used_week: null, source: 'advent:18' }]);
  assert.match(html, /<a class="ad-st is-on" href="kits\.html">Unlocked on Kits<\/a>/);
  assert.doesNotMatch(html, /Coming soon/);
});
