import { join, resolve } from 'node:path';

export const STYLE_NAME = 'Anti-slop';
export const STYLE_FILE = 'anti-slop.md';

export const FRONTMATTER = `---
name: Anti-slop
description: Anti-slop rules (managed by anti-slop)
keep-coding-instructions: true
---
`;

function splitFrontmatter(text) {
  const lines = text.replace(/^\uFEFF/, '').split('\n').map((l) => l.replace(/\r$/, ''));
  if (lines[0] !== '---') return null;
  const end = lines.indexOf('---', 1);
  if (end === -1) return null;
  return { lines, end };
}

function frontmatterLines(text) {
  const parts = splitFrontmatter(text);
  return parts && parts.lines.slice(1, parts.end);
}

export function readFrontmatter(text) {
  const fm = frontmatterLines(text);
  if (!fm) return { present: false, name: null, keepCodingInstructions: false };
  let name = null;
  let keepCodingInstructions = false;
  for (const line of fm) {
    const m = /^([A-Za-z][\w-]*):\s*(.*?)\s*$/.exec(line);
    if (!m) continue;
    if (m[1] === 'name') name = m[2].replace(/^(["'])(.*)\1$/, '$2');
    else if (m[1] === 'keep-coding-instructions') keepCodingInstructions = m[2] === 'true';
  }
  return { present: true, name, keepCodingInstructions };
}

export function ensureFrontmatter(text) {
  if (text == null || text.trim() === '') return FRONTMATTER;
  if (readFrontmatter(text).present) return text;
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  return FRONTMATTER.replace(/\n/g, eol) + eol + text;
}

export function styleName(text) {
  return readFrontmatter(text).name || 'anti-slop';
}

export function isEmptyStyle(text) {
  const parts = splitFrontmatter(text);
  const body = parts ? parts.lines.slice(parts.end + 1).join('\n') : text;
  return body.trim() === '';
}

/** A key that is equal for two paths naming the same file (case-insensitive on Windows). */
function pathKey(path) {
  const full = resolve(path);
  return process.platform === 'win32' ? full.toLowerCase() : full;
}

/**
 * Drop settings layers that name the same file as an earlier one, except the write layer, which is always kept.
 * @returns {{ settings: object[], writeIndex: number }}
 */
function uniqueSettings(settings, writeIndex) {
  const writeKey = pathKey(settings[writeIndex].path);
  const seen = new Set();
  const kept = settings.filter((entry, index) => {
    const key = pathKey(entry.path);
    if (index !== writeIndex && (key === writeKey || seen.has(key))) return false;
    seen.add(key);
    return true;
  });
  return { settings: kept, writeIndex: kept.indexOf(settings[writeIndex]) };
}

export function resolveScope(scope, { cwd, homedir, env = {} }) {
  const customConfig = Boolean(env.CLAUDE_CONFIG_DIR);
  const config = customConfig ? env.CLAUDE_CONFIG_DIR : join(homedir, '.claude');
  const configEntry = (rest) => ({
    path: join(config, ...rest.split('/')),
    label: customConfig ? join(config, ...rest.split('/')) : `~/.claude/${rest}`,
  });
  const projectEntry = (rel) => ({ path: join(cwd, ...rel.split('/')), label: rel });

  const settings = [
    projectEntry('.claude/settings.local.json'),
    projectEntry('.claude/settings.json'),
    configEntry('settings.json'),
  ];
  // `copilotReads`: Copilot CLI reads this file too, so its rules are carried to a set-up Copilot file before removal.
  const instructionFiles = [
    { ...projectEntry('CLAUDE.md'), kind: 'claude', copilotReads: true },
    { ...projectEntry('.claude/CLAUDE.md'), kind: 'claude' },
    { ...projectEntry('AGENTS.md'), kind: 'agents', copilotReads: true },
  ];

  const unique = () => {
    const seen = new Set();
    return instructionFiles.filter((f) => !seen.has(pathKey(f.path)) && seen.add(pathKey(f.path)));
  };

  if (scope === 'project') {
    const s = projectEntry(`.claude/output-styles/${STYLE_FILE}`);
    return { stylePath: s.path, styleLabel: s.label, ...uniqueSettings(settings, 1), instructionFiles: unique() };
  }
  const s = configEntry(`output-styles/${STYLE_FILE}`);
  instructionFiles.push({ ...configEntry('CLAUDE.md'), kind: 'claude' });
  return { stylePath: s.path, styleLabel: s.label, ...uniqueSettings(settings, 2), instructionFiles: unique() };
}

/** True when CLAUDE.md text has no `@AGENTS.md` import line, so Claude Code would ignore AGENTS.md. */
export function lacksAgentsImport(claudeText) {
  return !claudeText.split(/\r?\n/).some((line) => line.trim() === '@AGENTS.md');
}
