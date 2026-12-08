// The Copilot agent: its instructions file is .github/copilot-instructions.md, or the one in the user's Copilot home.
import { join } from 'node:path';
import { hasBlock } from './files.mjs';

/** @typedef {{ cwd: string, homedir: string, env: Record<string, string | undefined> }} Places (io satisfies it) */
/** @typedef {{ path: string, label: string }} FileRef */

const FILE_NAME = 'copilot-instructions.md';
export const CLAUDE_NOTE = 'Note: CLAUDE.md also has anti-slop rules. Copilot CLI reads both files and will see them twice; installing for Claude Code (--agent claude) moves them out of CLAUDE.md.';
export const AGENTS_NOTE = 'Note: AGENTS.md also has anti-slop rules, so Copilot will see them twice.';

/**
 * Where the Copilot instructions file of `scope` ("project" or "user") lives.
 * @returns {FileRef}
 */
export function resolveCopilotFile(scope, { cwd, homedir, env = {} }) {
  if (scope === 'project') return { path: join(cwd, '.github', FILE_NAME), label: `.github/${FILE_NAME}` };
  if (env.COPILOT_HOME) {
    const path = join(env.COPILOT_HOME, FILE_NAME);
    return { path, label: path };
  }
  return { path: join(homedir, '.copilot', FILE_NAME), label: `~/.copilot/${FILE_NAME}` };
}

export const copilot = {
  id: 'copilot',
  name: 'Copilot',
  resolveFile: resolveCopilotFile,
  loadedFiles: (places) => [resolveCopilotFile('project', places), resolveCopilotFile('user', places)],
  reads: () => true,
  claudeNote: CLAUDE_NOTE,
  agentsNote: AGENTS_NOTE,
  otherScopeNotes(scope, places) {
    const other = resolveCopilotFile(scope === 'project' ? 'user' : 'project', places);
    return hasBlock(other.path) ? [`Note: ${other.label} also has anti-slop rules. Copilot reads both files and will see them twice in this project.`] : [];
  },
};
