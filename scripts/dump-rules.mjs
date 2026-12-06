#!/usr/bin/env node
// Prints the rule and category counts, then every category and rule (id, title, installed directive) as Markdown, for reviewing the catalog as a whole.
// Usage: node scripts/dump-rules.mjs [rules-dir]
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCatalog } from '../lib/catalog.mjs';

/** @param {import('../lib/catalog.mjs').Catalog} catalog */
export function formatDump(catalog) {
  const parts = [`${catalog.rules.size} rules in ${catalog.categories.length} categories.`];
  for (const category of catalog.categories) {
    parts.push(`# ${category.title} (${category.slug})`);
    if (category.description) parts.push(category.description);
    for (const id of category.ruleIds) {
      const rule = catalog.rules.get(id);
      parts.push(`## ${id}: ${rule.title}`, rule.directive);
    }
  }
  return parts.join('\n\n') + '\n';
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2] ?? fileURLToPath(new URL('../rules/', import.meta.url));
  const catalog = loadCatalog(dir);
  catalog.warnings.forEach((warning) => console.error(`warning: ${warning}`));
  process.stdout.write(formatDump(catalog));
}
