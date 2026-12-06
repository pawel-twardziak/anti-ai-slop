// renderBlock produces LF text; findBlock, installedIds and replaceBlock accept LF or CRLF text.
import { VERSION } from './version.mjs';

/** The opening marker line, recording which anti-slop version wrote the block. */
export function startMarker(version) {
  return `<!-- anti-slop:start v${version} — managed by anti-slop; edits inside will be overwritten -->`;
}

export const START_MARKER = startMarker(VERSION);
export const END_MARKER = '<!-- anti-slop:end -->';
const START_PREFIX = '<!-- anti-slop:start';
const START_VERSION = /^<!-- anti-slop:start v(\S+)/;
const RULE_MARKER = /^<!-- rule: (.+?) -->$/;
const PREVIOUS_STYLE = /^<!-- anti-slop:previous-output-style (".*") -->$/;
const previousStyleLine = (value) => `<!-- anti-slop:previous-output-style ${JSON.stringify(value)} -->`;
// Markdown that cannot continue the title's line: a list, heading, quote, code fence or table.
const BLOCK_START = /^([-*+] |\d+[.)] |#|>|```|~~~|\|)/;

export class BlockFormatError extends Error {}

/** One list item: bold title, then the directive with two-space continuation lines. */
function renderRule(rule) {
  const title = /[.!?]$/.test(rule.title) ? rule.title : `${rule.title}.`;
  const lines = rule.directive.split('\n');
  const indent = (line) => (line.trim() === '' ? '' : `  ${line}`);
  const marker = `<!-- rule: ${rule.id} -->`;
  if (BLOCK_START.test(lines[0])) return [marker, `- **${title}**`, ...lines.map(indent)];
  return [marker, `- **${title}** ${lines[0]}`, ...lines.slice(1).map(indent)];
}

/**
 * Render the managed block (without a trailing newline).
 * @param {string[]} ids rule ids; all must exist in the catalog
 * @param {import('./catalog.mjs').Catalog} catalog
 * @param {string} [version] recorded in the start marker; defaults to this package's version
 * @param {string | null} [previous] output style to record right after the start marker
 */
export function renderBlock(ids, catalog, version = VERSION, previous = null) {
  const wanted = new Set(ids);
  const lines = [startMarker(version)];
  if (typeof previous === 'string') lines.push(previousStyleLine(previous));
  lines.push('## Anti-slop rules');
  for (const category of catalog.categories) {
    const installed = category.ruleIds.filter((id) => wanted.has(id));
    if (installed.length === 0) continue;
    lines.push('', `### ${category.title}`, '');
    for (const id of installed) lines.push(...renderRule(catalog.rules.get(id)));
  }
  lines.push(END_MARKER);
  return lines.join('\n');
}

/**
 * Locate the managed block. Markers count only at the start of a line (so indented code is skipped)
 * and outside fenced code blocks. Works on LF and CRLF text.
 * @returns {{ start: number, end: number } | null}
 */
export function findBlock(text) {
  const starts = [];
  const ends = [];
  let fence = null;
  let offset = 0;
  for (const rawLine of text.split('\n')) {
    const next = offset + rawLine.length + 1;
    const bom = offset === 0 && rawLine.startsWith('\uFEFF') ? 1 : 0;
    const line = rawLine.slice(bom).replace(/\r$/, '');
    const fenceMatch = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (fence) {
      if (fenceMatch && fenceMatch[1][0] === fence[0] && fenceMatch[1].length >= fence.length) fence = null;
    } else if (fenceMatch) {
      fence = fenceMatch[1];
    } else if (line.startsWith(START_PREFIX)) {
      starts.push(offset + bom);
    } else if (line.trimEnd() === END_MARKER) {
      ends.push(Math.min(next, text.length));
    }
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

/**
 * The version recorded in the start marker, or null when there is no block or no version.
 * @returns {string | null}
 */
export function installedVersion(text) {
  const found = findBlock(text);
  if (!found) return null;
  const firstLine = text.slice(found.start).split('\n', 1)[0];
  return START_VERSION.exec(firstLine)?.[1] ?? null;
}

/**
 * The output style recorded inside the block, or null when there is no block or no such line.
 * @returns {string | null}
 */
export function previousOutputStyle(text) {
  const found = findBlock(text);
  if (!found) return null;
  for (const line of text.slice(found.start, found.end).split('\n')) {
    const match = PREVIOUS_STYLE.exec(line.replace(/\r$/, ''));
    if (match) {
      try {
        const value = JSON.parse(match[1]);
        if (typeof value === 'string') return value;
      } catch {
        // a damaged line counts as absent
      }
    }
  }
  return null;
}

/**
 * Set, replace or (for null) remove the previous-style line in the existing block.
 * Text outside the block is untouched; returns `text` unchanged when there is no block.
 * @param {string} text
 * @param {string | null} value
 */
export function withPreviousOutputStyle(text, value) {
  const found = findBlock(text);
  if (!found) return text;
  const block = text.slice(found.start, found.end);
  const eol = /^[^\n]*\r\n/.test(block) ? '\r\n' : '\n';
  const lines = block.split(eol).filter((line) => !PREVIOUS_STYLE.test(line));
  if (value !== null) lines.splice(1, 0, previousStyleLine(value));
  return text.slice(0, found.start) + lines.join(eol) + text.slice(found.end);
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
 * Text outside the block is kept byte-for-byte; only the line ending `eol` is used for what this adds.
 * @param {string} text
 * @param {string | null} block already using `eol`
 * @param {'\n' | '\r\n'} [eol]
 */
export function replaceBlock(text, block, eol = '\n') {
  const found = findBlock(text);
  if (block !== null) {
    if (found) return text.slice(0, found.start) + block + eol + text.slice(found.end);
    if (text.trim() === '') return block + eol;
    return (text.endsWith('\n') ? text : text + eol) + eol + block + eol;
  }
  if (!found) return text;
  let before = text.slice(0, found.start);
  // Drop the one blank line that separates the block from the text above it, nothing more.
  const withoutSeparator = before.slice(0, -eol.length);
  if (before.endsWith(eol) && (withoutSeparator === '' || withoutSeparator.endsWith('\n'))) before = withoutSeparator;
  return before + text.slice(found.end);
}
