import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadCatalog } from '../lib/catalog.mjs';
import { renderBlock, findBlock, installedIds, installedVersion, previousOutputStyle, withPreviousOutputStyle, replaceBlock, startMarker, BlockFormatError, START_MARKER, END_MARKER } from '../lib/block.mjs';
import { VERSION } from '../lib/version.mjs';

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

test('markers are the exact strings from the spec, with the package version', () => {
  assert.equal(startMarker('1.2.3'), '<!-- anti-slop:start v1.2.3 — managed by anti-slop; edits inside will be overwritten -->');
  assert.equal(START_MARKER, startMarker(VERSION));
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
  assert.equal(replaceBlock(`# A\n\n${block}\n\n# B\n`, null), '# A\n\n# B\n');
  assert.equal(replaceBlock(`# Mine\n\n${block}\n`, null), '# Mine\n');
  assert.equal(replaceBlock(`${block}\n`, null), '');
  assert.equal(replaceBlock('# Mine\n', null), '# Mine\n');
});

test('removing the block keeps the user\'s trailing blank lines', () => {
  const block = renderBlock(['alpha/one'], catalog);
  const original = '# Mine\n\n\n';
  assert.equal(replaceBlock(replaceBlock(original, block), null), original);
});

test('replaceBlock with a CRLF eol leaves LF lines outside the block untouched', () => {
  const block = renderBlock(['alpha/one'], catalog).replaceAll('\n', '\r\n');
  const original = '# A\r\nlf-line\n';
  const added = replaceBlock(original, block, '\r\n');
  assert.equal(added, `${original}\r\n${block}\r\n`);
  assert.equal(replaceBlock(added, null, '\r\n'), original);
});

test('markers inside fenced or indented code are not the managed block', () => {
  const example = ['```markdown', START_MARKER, '<!-- rule: x/y -->', END_MARKER, '```'].join('\n');
  const indented = `    ${START_MARKER}\n    ${END_MARKER}`;
  assert.equal(findBlock(`# Docs\n\n${example}\n\n${indented}\n`), null);
  const block = renderBlock(['alpha/one'], catalog);
  const text = `# Docs\n\n${example}\n\n${block}\n`;
  assert.equal(text.slice(findBlock(text).start), `${block}\n`);
  assert.equal(replaceBlock(text, null), `# Docs\n\n${example}\n`);
});

test('a directive that starts with a list renders below the title', () => {
  const custom = {
    categories: [{ slug: 'c', title: 'C', description: '', ruleIds: ['c/list'] }],
    rules: new Map([['c/list', { id: 'c/list', category: 'c', title: 'List rule', directive: '- one\n- two' }]]),
    warnings: [],
  };
  assert.equal(renderBlock(['c/list'], custom),
    [START_MARKER, '## Anti-slop rules', '', '### C', '', '<!-- rule: c/list -->',
     '- **List rule.**', '  - one', '  - two', END_MARKER].join('\n'));
});

test('VERSION comes from package.json', async () => {
  const { readFileSync } = await import('node:fs');
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(VERSION, pkg.version);
});

test('installedVersion reads the version from the start marker', () => {
  assert.equal(installedVersion(`# A\n\n${renderBlock(['alpha/one'], catalog, '0.9.1')}\n`), '0.9.1');
  assert.equal(installedVersion('# A\n'), null);
  const legacy = '<!-- anti-slop:start — managed by anti-slop; edits inside will be overwritten -->\n<!-- anti-slop:end -->\n';
  assert.equal(installedVersion(legacy), null);
  assert.equal(findBlock(legacy).start, 0, 'a block without a version is still found');
});


test('previous-style line round-trips through render and read', () => {
  const block = renderBlock(['alpha/one'], catalog, '9.9.9', 'Con"cise');
  assert.equal(block.split('\n')[1], '<!-- anti-slop:previous-output-style "Con\\"cise" -->');
  assert.equal(previousOutputStyle(block + '\n'), 'Con"cise');
  assert.equal(previousOutputStyle(renderBlock(['alpha/one'], catalog) + '\n'), null);
});

test('withPreviousOutputStyle sets, replaces and removes the line only inside the block', () => {
  const text = 'before\r\n\r\n' + renderBlock(['alpha/one'], catalog).replaceAll('\n', '\r\n') + '\r\nafter\r\n';
  const set = withPreviousOutputStyle(text, 'Concise');
  assert.equal(previousOutputStyle(set), 'Concise');
  assert.ok(set.includes('<!-- anti-slop:previous-output-style "Concise" -->\r\n'));
  assert.equal(previousOutputStyle(withPreviousOutputStyle(set, 'Learning')), 'Learning');
  assert.equal(withPreviousOutputStyle(set, null), text);
  assert.equal(withPreviousOutputStyle('no block\n', 'X'), 'no block\n');
});
