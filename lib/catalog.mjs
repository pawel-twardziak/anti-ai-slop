import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** @typedef {{ id: string, category: string, title: string, directive: string }} Rule */
/** @typedef {{ slug: string, title: string, description: string, ruleIds: string[] }} Category */
/** @typedef {{ categories: Category[], rules: Map<string, Rule>, warnings: string[] }} Catalog */

export class RuleFormatError extends Error {}

/** Strip a UTF-8 BOM and convert CRLF to LF. */
function normalize(text) {
  return text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
}

/**
 * Split Markdown into its "# " title and the lines that follow it.
 * Returns null when the first non-empty line is not a title.
 */
function splitTitle(text) {
  const lines = normalize(text).split('\n');
  const first = lines.findIndex((line) => line.trim() !== '');
  if (first === -1 || !lines[first].startsWith('# ')) return null;
  return { title: lines[first].slice(2).trim(), rest: lines.slice(first + 1) };
}

/** @returns {Rule} */
export function parseRule(text, id) {
  const parsed = splitTitle(text);
  if (!parsed) throw new RuleFormatError(`${id}: first non-empty line must be a "# " title`);
  const sectionStart = parsed.rest.findIndex((line) => line.startsWith('## '));
  const body = sectionStart === -1 ? parsed.rest : parsed.rest.slice(0, sectionStart);
  const directive = body.join('\n').trim();
  if (directive === '') {
    throw new RuleFormatError(`${id}: missing directive between the title and the first "## " section`);
  }
  return { id, category: id.split('/')[0], title: parsed.title, directive };
}

/** @returns {{ title: string, description: string }} */
export function parseCategoryReadme(text, slug) {
  const parsed = splitTitle(text);
  if (!parsed) return { title: slug, description: '' };
  const paragraph = [];
  for (const line of parsed.rest) {
    if (line.trim() === '') {
      if (paragraph.length > 0) break;
      continue;
    }
    if (line.startsWith('#')) break;
    paragraph.push(line.trim());
  }
  return { title: parsed.title, description: paragraph.join(' ') };
}

/** @returns {Catalog} */
export function loadCatalog(rulesDir) {
  const categories = [];
  const rules = new Map();
  const warnings = [];
  const slugs = readdirSync(rulesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  for (const slug of slugs) {
    const dir = join(rulesDir, slug);
    let title = slug;
    let description = '';
    const ruleIds = [];
    const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (entry.isDirectory()) {
        warnings.push(`Ignoring nested directory: ${slug}/${entry.name}`);
      } else if (entry.name === 'README.md') {
        ({ title, description } = parseCategoryReadme(readFileSync(join(dir, entry.name), 'utf8'), slug));
      } else if (entry.name.endsWith('.md')) {
        const id = `${slug}/${entry.name.slice(0, -3)}`;
        rules.set(id, parseRule(readFileSync(join(dir, entry.name), 'utf8'), id));
        ruleIds.push(id);
      }
    }
    categories.push({ slug, title, description, ruleIds: ruleIds.sort() });
  }
  return { categories, rules, warnings };
}
