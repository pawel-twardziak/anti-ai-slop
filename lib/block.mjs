// All functions in this module operate on LF-only text.

export const START_MARKER = '<!-- anti-slop:start — managed by anti-slop; edits inside will be overwritten -->';
export const END_MARKER = '<!-- anti-slop:end -->';
const START_PREFIX = '<!-- anti-slop:start';
const RULE_MARKER = /^<!-- rule: (.+?) -->$/;

export class BlockFormatError extends Error {}

/** One list item: bold title, then the directive with two-space continuation lines. */
function renderRule(rule) {
  const title = /[.!?]$/.test(rule.title) ? rule.title : `${rule.title}.`;
  const [first, ...rest] = rule.directive.split('\n');
  const continuation = rest.map((line) => (line.trim() === '' ? '' : `  ${line}`));
  return [`<!-- rule: ${rule.id} -->`, `- **${title}** ${first}`, ...continuation];
}

/**
 * Render the managed block (without a trailing newline).
 * @param {string[]} ids rule ids; all must exist in the catalog
 * @param {import('./catalog.mjs').Catalog} catalog
 */
export function renderBlock(ids, catalog) {
  const wanted = new Set(ids);
  const lines = [START_MARKER, '## Anti-slop rules'];
  for (const category of catalog.categories) {
    const installed = category.ruleIds.filter((id) => wanted.has(id));
    if (installed.length === 0) continue;
    lines.push('', `### ${category.title}`, '');
    for (const id of installed) lines.push(...renderRule(catalog.rules.get(id)));
  }
  lines.push(END_MARKER);
  return lines.join('\n');
}

/** @returns {{ start: number, end: number } | null} */
export function findBlock(text) {
  const starts = [];
  const ends = [];
  let offset = 0;
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    const next = offset + line.length + 1;
    if (trimmed.startsWith(START_PREFIX)) starts.push(offset);
    else if (trimmed === END_MARKER) ends.push(Math.min(next, text.length));
    offset = next;
  }
  if (starts.length > 1) throw new BlockFormatError('multiple start markers');
  if (ends.length > 1) throw new BlockFormatError('multiple end markers');
  if (starts.length === 1 && ends.length === 0) throw new BlockFormatError('start marker without end marker');
  if (starts.length === 0 && ends.length === 1) throw new BlockFormatError('end marker without start marker');
  if (starts.length === 0) return null;
  if (ends[0] <= starts[0]) throw new BlockFormatError('end marker before start marker');
  return { start: starts[0], end: ends[0] };
}

/** @returns {string[]} */
export function installedIds(text) {
  const found = findBlock(text);
  if (!found) return [];
  return text
    .slice(found.start, found.end)
    .split('\n')
    .map((line) => RULE_MARKER.exec(line.trim()))
    .filter(Boolean)
    .map((match) => match[1]);
}

/**
 * Put `block` in place of the existing block, append it, or (when `block` is null) remove the block.
 * @param {string} text
 * @param {string | null} block
 */
export function replaceBlock(text, block) {
  const found = findBlock(text);
  if (block !== null) {
    if (found) return text.slice(0, found.start) + block + '\n' + text.slice(found.end);
    if (text.trim() === '') return block + '\n';
    return (text.endsWith('\n') ? text : text + '\n') + '\n' + block + '\n';
  }
  if (!found) return text;
  const before = text.slice(0, found.start).replace(/\n+$/, '');
  const after = text.slice(found.end);
  const result = before ? before + '\n' + (after ? '\n' + after : '') : after;
  return result.trim() === '' ? '' : result;
}
