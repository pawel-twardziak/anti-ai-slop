import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCatalog } from '../lib/catalog.mjs';
import { renderBlock } from '../lib/block.mjs';
import { readOrNull, writeFile, readInstructionBlocks } from '../lib/files.mjs';

const tmp = () => mkdtempSync(join(tmpdir(), 'anti-slop-files-'));

test('readOrNull returns null for a missing file', () => {
  const dir = tmp();
  assert.equal(readOrNull(join(dir, 'missing.md')), null);
  writeFileSync(join(dir, 'there.md'), 'hello');
  assert.equal(readOrNull(join(dir, 'there.md')), 'hello');
});

test('writeFile creates directories', () => {
  const path = join(tmp(), 'a', 'b', 'file.md');
  writeFile(path, 'text');
  assert.equal(readFileSync(path, 'utf8'), 'text');
});

test('readInstructionBlocks skips files without a block and warns on a malformed one', () => {
  const dir = tmp();
  const catalog = loadCatalog(fileURLToPath(new URL('./fixtures/rules/', import.meta.url)));
  const [first] = [...catalog.rules.keys()];
  const withBlock = { path: join(dir, 'with.md'), label: 'with.md' };
  const plain = { path: join(dir, 'plain.md'), label: 'plain.md' };
  const broken = { path: join(dir, 'broken.md'), label: 'broken.md' };
  const missing = { path: join(dir, 'missing.md'), label: 'missing.md' };
  writeFileSync(withBlock.path, `# Title\n\n${renderBlock([first], catalog)}\n`);
  writeFileSync(plain.path, '# Nothing here\n');
  writeFileSync(broken.path, '<!-- anti-slop:start v1.0.0 -->\nno end\n');
  const warnings = [];
  const found = readInstructionBlocks([withBlock, plain, broken, missing], { stderr: (line) => warnings.push(line) });
  assert.equal(found.length, 1);
  assert.equal(found[0].file, withBlock);
  assert.deepEqual(found[0].ids, [first]);
  assert.deepEqual(warnings, ['warning: Malformed anti-slop block in broken.md: start marker without end marker; leaving it alone']);
});
