// Guards every rule added to the repository later.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCatalog } from '../lib/catalog.mjs';

const RULES = fileURLToPath(new URL('../rules/', import.meta.url));

test('every repository rule parses, with no warnings', () => {
  const c = loadCatalog(RULES);
  assert.deepEqual(c.warnings, []);
  assert.ok(c.rules.size >= 3);
});

test('every category has a README with a title', () => {
  for (const cat of loadCatalog(RULES).categories) {
    assert.ok(existsSync(join(RULES, cat.slug, 'README.md')), `${cat.slug}/README.md missing`);
    assert.notEqual(cat.title, cat.slug, `${cat.slug}/README.md needs a "# " title`);
  }
});
