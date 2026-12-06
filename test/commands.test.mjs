import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadCatalog } from '../lib/catalog.mjs';
import { renderBlock, installedIds, previousOutputStyle, withPreviousOutputStyle } from '../lib/block.mjs';
import { VERSION } from '../lib/version.mjs';
import { add, remove, update, resolveTargets, formatList, UnknownTargetError } from '../lib/commands.mjs';

const catalog = loadCatalog(fileURLToPath(new URL('./fixtures/rules/', import.meta.url)));

test('resolveTargets expands categories and normalizes path-like ids', () => {
  assert.deepEqual(resolveTargets(['beta', 'alpha/one.md', 'alpha\\one', 'alpha/'], catalog),
    ['alpha/one', 'alpha/two', 'beta/three']);
  assert.throws(() => resolveTargets(['nope'], catalog), new UnknownTargetError('nope'));
  assert.throws(() => resolveTargets(['alpha/nope'], catalog), new UnknownTargetError('alpha/nope'));
});

test('UnknownTargetError has the pinned message', () => {
  assert.equal(new UnknownTargetError('nope').message,
    'Unknown rule or category: nope. Run "anti-slop list" to see what is available.');
});

test('add creates a file, skips installed rules, supports --all', () => {
  const r1 = add(null, ['alpha/one'], { all: false }, catalog);
  assert.equal(r1.text, renderBlock(['alpha/one'], catalog) + '\n');
  assert.deepEqual(r1.messages, ['Added alpha/one']);
  const r2 = add(r1.text, ['alpha'], { all: false }, catalog);
  assert.deepEqual(installedIds(r2.text), ['alpha/one', 'alpha/two']);
  assert.deepEqual(r2.messages, ['Already installed: alpha/one', 'Added alpha/two']);
  assert.deepEqual(installedIds(add('', [], { all: true }, catalog).text), ['alpha/one', 'alpha/two', 'beta/three']);
});

test('remove drops rules and the empty block, keeping user content', () => {
  const start = add('# Mine\n', ['alpha/one', 'beta'], { all: false }, catalog).text;
  const r = remove(start, ['beta/three', 'alpha/two'], catalog);
  assert.deepEqual(installedIds(r.text), ['alpha/one']);
  assert.deepEqual(r.messages, ['Not installed: alpha/two', 'Removed beta/three']);
  assert.equal(remove(r.text, ['alpha'], catalog).text, '# Mine\n');
  assert.deepEqual(remove(null, ['alpha'], catalog), { text: null, messages: ['No anti-slop block found'] });
});

test('any write drops rules missing from the catalog; update re-renders', () => {
  const stale = add('', ['alpha/one'], { all: false }, catalog).text
    .replace('<!-- rule: alpha/one -->', '<!-- rule: alpha/one -->\n<!-- rule: gone/old -->');
  const r = update(stale, catalog);
  assert.deepEqual(installedIds(r.text), ['alpha/one']);
  assert.deepEqual(r.messages, ['No longer available, removed: gone/old', 'Updated 1 rule(s)']);
  assert.deepEqual(update('# Mine\n', catalog), { text: null, messages: ['No anti-slop block found'] });
});

test('CRLF target files stay CRLF', () => {
  const r = add('# Mine\r\n', ['alpha/two'], { all: false }, catalog);
  assert.ok(!/(?<!\r)\n/.test(r.text), 'every \\n is preceded by \\r');
  assert.deepEqual(installedIds(r.text.replaceAll('\r\n', '\n')), ['alpha/two']);
  assert.equal(remove(r.text, ['alpha/two'], catalog).text, '# Mine\r\n');
});

test('formatList shows titles, descriptions and install marks', () => {
  assert.equal(formatList(catalog, new Set(['alpha/one'])), [
    'Alpha rules (alpha) — Rules used by the tests.',
    '  [x] alpha/one  Rule one',
    '  [ ] alpha/two  Rule two!',
    '',
    'beta',
    '  [ ] beta/three  Rule three',
  ].join('\n'));
});

test('mixed line endings outside the block are kept byte-for-byte', () => {
  const original = '# A\r\nlf-line\n';
  const r = add(original, ['alpha/one'], { all: false }, catalog);
  assert.ok(r.text.startsWith(original), 'text before the block is unchanged');
  assert.equal(remove(r.text, ['alpha/one'], catalog).text, original);
});

test('resolveTargets accepts the rules/ path shown on GitHub', () => {
  assert.deepEqual(resolveTargets(['rules/alpha/one.md', 'rules\\beta', 'rules/alpha/'], catalog),
    ['alpha/one', 'alpha/two', 'beta/three']);
});

test('update reports the version change', () => {
  const old = add('', ['alpha/one'], { all: false }, catalog).text.replace(`v${VERSION} `, 'v0.0.1 ');
  const r = update(old, catalog);
  assert.deepEqual(r.messages, [`Updated 1 rule(s) (v0.0.1 → v${VERSION})`]);
  assert.ok(r.text.includes(`<!-- anti-slop:start v${VERSION} `));
});

test('add, remove and update keep the previous-style line', () => {
  let text = withPreviousOutputStyle(add(null, ['alpha/one'], { all: false }, catalog).text, 'Concise');
  text = add(text, ['beta'], { all: false }, catalog).text;
  text = remove(text, ['beta'], catalog).text;
  text = update(text, catalog).text;
  assert.equal(previousOutputStyle(text), 'Concise');
});
