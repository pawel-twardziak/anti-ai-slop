import { renderBlock, findBlock, installedIds, installedVersion, replaceBlock, previousOutputStyle } from './block.mjs';
import { VERSION } from './version.mjs';

/** @typedef {import('./catalog.mjs').Catalog} Catalog */
/** @typedef {{ text: string | null, messages: string[] }} Result */

export class UnknownTargetError extends Error {
  constructor(target) {
    super(`Unknown rule or category: ${target}. Run "anti-slop list" to see what is available.`);
  }
}

const NO_BLOCK = 'No anti-slop block found';

/**
 * Turn rule ids and category slugs (as typed by the user) into sorted, unique rule ids.
 * @returns {string[]}
 */
export function resolveTargets(targets, catalog) {
  const ids = new Set();
  for (const target of targets) {
    const name = target
      .replaceAll('\\', '/')
      .replace(/^rules\//, '')
      .replace(/\/+$/, '')
      .replace(/\.md$/, '');
    if (name.includes('/')) {
      if (!catalog.rules.has(name)) throw new UnknownTargetError(target);
      ids.add(name);
    } else {
      const category = catalog.categories.find((c) => c.slug === name);
      if (!category) throw new UnknownTargetError(target);
      category.ruleIds.forEach((id) => ids.add(id));
    }
  }
  return [...ids].sort();
}

/** File content plus the line ending for the block: CRLF if the file already uses it, else LF. */
function readText(fileText) {
  const text = fileText ?? '';
  return { text, eol: text.includes('\r\n') ? '\r\n' : '\n' };
}

/**
 * Re-render the block for `ids`, dropping ids the catalog no longer has.
 * Only the block changes; the rest of the text is kept byte-for-byte.
 * @returns {{ text: string, dropped: string[], kept: string[] }}
 */
function write(text, eol, ids, catalog) {
  const unique = [...new Set(ids)].sort();
  const kept = unique.filter((id) => catalog.rules.has(id));
  const dropped = unique.filter((id) => !catalog.rules.has(id)).map((id) => `No longer available, removed: ${id}`);
  const block = kept.length > 0 ? renderBlock(kept, catalog, undefined, previousOutputStyle(text)).replaceAll('\n', eol) : null;
  return { text: replaceBlock(text, block, eol), dropped, kept };
}

/** @returns {Result} */
export function add(fileText, targets, opts, catalog) {
  const ids = opts.all ? [...catalog.rules.keys()].sort() : resolveTargets(targets, catalog);
  const { text, eol } = readText(fileText);
  const current = new Set(installedIds(text));
  const messages = ids.map((id) => (current.has(id) ? `Already installed: ${id}` : `Added ${id}`));
  const result = write(text, eol, [...current, ...ids], catalog);
  return { text: result.text, messages: [...result.dropped, ...messages] };
}

/**
 * @param {{ all: boolean }} [opts] `all` removes every installed rule
 * @returns {Result}
 */
export function remove(fileText, targets, catalog, opts = { all: false }) {
  const resolved = opts.all ? [] : resolveTargets(targets, catalog);
  const { text, eol } = readText(fileText);
  if (!findBlock(text)) return { text: null, messages: [NO_BLOCK] };
  const current = new Set(installedIds(text));
  const ids = opts.all ? [...current].sort() : resolved;
  const messages = ids.map((id) => (current.has(id) ? `Removed ${id}` : `Not installed: ${id}`));
  const removed = new Set(ids);
  const result = write(text, eol, [...current].filter((id) => !removed.has(id)), catalog);
  return { text: result.text, messages: [...result.dropped, ...messages] };
}

/** @returns {Result} */
export function update(fileText, catalog) {
  const { text, eol } = readText(fileText);
  if (!findBlock(text)) return { text: null, messages: [NO_BLOCK] };
  const previous = installedVersion(text);
  const result = write(text, eol, installedIds(text), catalog);
  const change = previous && previous !== VERSION ? ` (v${previous} → v${VERSION})` : '';
  return { text: result.text, messages: [...result.dropped, `Updated ${result.kept.length} rule(s)${change}`] };
}

/** Human-readable catalog listing with install marks. */
export function formatList(catalog, installed) {
  return catalog.categories
    .map((category) => {
      let heading = category.title === category.slug ? category.slug : `${category.title} (${category.slug})`;
      if (category.description) heading += ` — ${category.description}`;
      const rules = category.ruleIds.map((id) => {
        const mark = installed.has(id) ? '[x]' : '[ ]';
        return `  ${mark} ${id}  ${catalog.rules.get(id).title}`;
      });
      return [heading, ...rules].join('\n');
    })
    .join('\n\n');
}
