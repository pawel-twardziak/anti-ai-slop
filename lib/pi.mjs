// The Pi agent: its instructions file is APPEND_SYSTEM.md, in .pi/ of the project or in the Pi agent directory.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { BlockFormatError, installedIds } from './block.mjs';
import { hasBlock, readOrNull } from './files.mjs';

/** @typedef {import('./copilot.mjs').Places} Places */
/** @typedef {import('./copilot.mjs').FileRef} FileRef */

const FILE_NAME = 'APPEND_SYSTEM.md';
const PROJECT_LABEL = `.pi/${FILE_NAME}`;
const CLAUDE_NOTE = 'Note: CLAUDE.md also has anti-slop rules. Pi reads it and will see them twice; installing for Claude Code (--agent claude) moves them out of CLAUDE.md.';
const AGENTS_NOTE = 'Note: AGENTS.md also has anti-slop rules, so Pi will see them twice.';

/**
 * Where the Pi APPEND_SYSTEM.md of `scope` ("project" or "user") lives.
 * @returns {FileRef}
 */
export function resolvePiFile(scope, { cwd, homedir, env = {} }) {
  if (scope === 'project') return { path: join(cwd, '.pi', FILE_NAME), label: PROJECT_LABEL };
  if (env.PI_CODING_AGENT_DIR) {
    const dir = env.PI_CODING_AGENT_DIR;
    const path = join(/^~([/\\]|$)/.test(dir) ? join(homedir, dir.slice(1)) : dir, FILE_NAME);
    return { path, label: path };
  }
  return { path: join(homedir, '.pi', 'agent', FILE_NAME), label: `~/.pi/agent/${FILE_NAME}` };
}

/** Ids in the block of the file at `path`; a malformed block counts as none. */
function blockIds(path) {
  try {
    return installedIds(readOrNull(path) ?? '');
  } catch (error) {
    if (error instanceof BlockFormatError) return [];
    throw error;
  }
}

export const pi = {
  id: 'pi',
  name: 'Pi',
  resolveFile: resolvePiFile,
  loadedFiles(places) {
    const project = resolvePiFile('project', places);
    return [existsSync(project.path) ? project : resolvePiFile('user', places)];
  },
  reads(name, cwd) {
    if (existsSync(join(cwd, 'AGENTS.override.md'))) return false;
    if (name === 'CLAUDE.md') return !existsSync(join(cwd, 'AGENTS.md')) && !existsSync(join(cwd, 'AGENTS.MD'));
    return true;
  },
  claudeNote: CLAUDE_NOTE,
  agentsNote: AGENTS_NOTE,
  otherScopeNotes(scope, places) {
    const project = resolvePiFile('project', places);
    const user = resolvePiFile('user', places);
    const instead = `${project.label} instead of ${user.label}`;
    if (scope === 'user') {
      if (!existsSync(project.path)) return [];
      return hasBlock(project.path)
        ? [`Note: Pi reads ${instead} in this project once you trust it; the rules there apply here.`]
        : [`Note: Pi reads ${instead} in this project once you trust it, and that file has no anti-slop rules. Run "anti-slop add <rules> --agent pi" here to add them.`];
    }
    const have = new Set(blockIds(project.path));
    const lost = blockIds(user.path).filter((id) => !have.has(id)).sort();
    return lost.length === 0 ? [] : [`Note: in this project Pi reads ${instead} once you trust it, so these rules from ${user.label} do not apply here: ${lost.join(', ')}.`];
  },
};
