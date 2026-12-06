import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadCatalog } from '../lib/catalog.mjs';
import { formatDump } from '../scripts/dump-rules.mjs';

const catalog = loadCatalog(fileURLToPath(new URL('./fixtures/rules/', import.meta.url)));

test('formatDump lists every category and rule with id, title and full directive', () => {
  const out = formatDump(catalog);
  assert.ok(out.startsWith('3 rules in 2 categories.\n\n# Alpha rules (alpha)\n\nRules used by the tests.\n\n## alpha/one: Rule one\n\nDo the first thing.\n'));
  assert.ok(out.includes('## alpha/two: Rule two!\n\nDo the second thing.\nKeep it short.\n\n- first point\n- second point\n'));
  assert.ok(out.includes('# beta (beta)\n\n## beta/three: Rule three\n'));
  assert.ok(!out.includes('ignored'));
});
