import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadCatalog } from '../lib/catalog.mjs';
import { renderBlock, findBlock, installedIds, replaceBlock, BlockFormatError, START_MARKER, END_MARKER } from '../lib/block.mjs';

const catalog = loadCatalog(fileURLToPath(new URL('./fixtures/rules/', import.meta.url)));
const FULL = [
  START_MARKER,
  '## Anti-slop rules',
  '',
  '### Alpha rules',
  '',
  '<!-- rule: alpha/one -->',
  '- **Rule one.** Do the first thing.',
  '<!-- rule: alpha/two -->',
  '- **Rule two!** Do the second thing.',
  '  Keep it short.',
  '',
  '  - first point',
  '  - second point',
  '',
  '### beta',
  '',
  '<!-- rule: beta/three -->',
  '- **Rule three.** When writing a commit message, do the third thing.',
  END_MARKER,
].join('\n');

test('markers are the exact strings from the spec', () => {
  assert.equal(START_MARKER, '<!-- anti-slop:start — managed by anti-slop; edits inside will be overwritten -->');
  assert.equal(END_MARKER, '<!-- anti-slop:end -->');
});

test('renderBlock groups by category, sorted, regardless of input order', () => {
  assert.equal(renderBlock(['beta/three', 'alpha/two', 'alpha/one'], catalog), FULL);
});

test('renderBlock omits categories with no installed rules', () => {
  assert.equal(renderBlock(['beta/three'], catalog),
    [START_MARKER, '## Anti-slop rules', '', '### beta', '', '<!-- rule: beta/three -->',
     '- **Rule three.** When writing a commit message, do the third thing.', END_MARKER].join('\n'));
});

test('findBlock and installedIds locate the block', () => {
  const text = `# Mine\n\n${FULL}\n# After\n`;
  const { start, end } = findBlock(text);
  assert.equal(text.slice(start, end), FULL + '\n');
  assert.deepEqual(installedIds(text), ['alpha/one', 'alpha/two', 'beta/three']);
  assert.equal(findBlock('# Mine\n'), null);
  assert.deepEqual(installedIds('# Mine\n'), []);
});

test('findBlock rejects malformed markers', () => {
  for (const [text, reason] of [
    [`${START_MARKER}\n${START_MARKER}\n${END_MARKER}\n`, 'multiple start markers'],
    [`${START_MARKER}\n${END_MARKER}\n${END_MARKER}\n`, 'multiple end markers'],
    [`${START_MARKER}\n`, 'start marker without end marker'],
    [`${END_MARKER}\n`, 'end marker without start marker'],
    [`${END_MARKER}\n${START_MARKER}\n`, 'end marker before start marker'],
  ]) assert.throws(() => findBlock(text), new BlockFormatError(reason));
});

test('replaceBlock appends, replaces in place, and removes', () => {
  const block = renderBlock(['alpha/one'], catalog);
  assert.equal(replaceBlock('', block), block + '\n');
  assert.equal(replaceBlock('  \n', block), block + '\n');
  assert.equal(replaceBlock('# Mine', block), `# Mine\n\n${block}\n`);
  assert.equal(replaceBlock('# Mine\n', block), `# Mine\n\n${block}\n`);
  const other = renderBlock(['beta/three'], catalog);
  assert.equal(replaceBlock(`# A\n\n${block}\n# B\n`, other), `# A\n\n${other}\n# B\n`);
  assert.equal(replaceBlock(`# A\n\n${block}\n# B\n`, null), '# A\n\n# B\n');
  assert.equal(replaceBlock(`# Mine\n\n${block}\n`, null), '# Mine\n');
  assert.equal(replaceBlock(`${block}\n`, null), '');
  assert.equal(replaceBlock('# Mine\n', null), '# Mine\n');
});
