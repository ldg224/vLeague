// Player names open the stats popup: links in lists, in running text, and the small stats button beside rows whose own tap does something else.
import test from 'node:test';
import assert from 'node:assert/strict';
const { plink, statsBtn, nameLinker } = await import('../js/player-link.js');
const players = [{ id: '1', name: 'Conor Kavanagh' }, { id: '2', name: "Sean O'Dea" }, { id: '3', name: 'Harry Martin' }, { id: '4', name: 'Stephen Martin' }, { id: '5', name: 'Twin Name' }, { id: '6', name: 'Twin Name' }, { id: '7', name: 'Luca Rossi' }];
const link = nameLinker(players), ids = html => [...html.matchAll(/data-pid="(\w+)"/g)].map(m => m[1]);

test('links full names, and a surname once the full name is there', () => {
  assert.deepEqual(ids(link('<p><b>Conor Kavanagh</b> scored. Kavanagh’s ninth.</p>')), ['1', '1']);
  assert.deepEqual(ids(link('Kavanagh scored.')), [], 'a surname alone says too little');
  assert.deepEqual(ids(link('Sean O&#39;Dea scored')), ['2'], 'escaped names');
});
test('never guesses between two players', () => {
  assert.deepEqual(ids(link('Harry Martin and Stephen Martin. Martin scored.')), ['3', '4']);
  assert.deepEqual(ids(link('Twin Name')), []);
});
test('leaves words, tags, links and buttons alone', () => {
  assert.equal(link('Conor Kavanaghs'), 'Conor Kavanaghs');
  assert.equal(link('<img alt="Luca Rossi">'), '<img alt="Luca Rossi">');
  assert.equal(link('<a href="x">Luca Rossi</a>'), '<a href="x">Luca Rossi</a>');
  assert.deepEqual(ids(link('<a href="x">Luca Rossi</a> and Luca Rossi')), ['7']);
  assert.equal(nameLinker([])('Luca Rossi'), 'Luca Rossi');
});
test('the text itself never changes', () => {
  const t = '<p>Conor Kavanagh, $& Luca Rossi &amp; Rossi</p>';
  assert.equal(link(t).replace(/<\/?span[^>]*>/g, ''), t);
});
test('the stats button is a button of its own with a name', () => {
  assert.match(statsBtn('1', 'A "B"'), /^<button type="button"[^>]*data-pid="1" aria-label="A &quot;B&quot;’s stats"/);
  assert.equal(plink(null, 'x'), 'x');
});
