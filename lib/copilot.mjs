// Installs rules into the Copilot instructions file: .github/copilot-instructions.md, or the one in the user's Copilot home.
import { unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { BlockFormatError, installedIds } from './block.mjs';
import { readOrNull, writeFile } from './files.mjs';
import { add, remove, update, formatList } from './commands.mjs';

const FILE_NAME = 'copilot-instructions.md';

/**
 * Where the Copilot instructions file of `scope` ("project" or "user") lives.
 * @returns {{ path: string, label: string }}
 */
export function resolveCopilotFile(scope, { cwd, homedir, env = {} }) {
  if (scope === 'project') return { path: join(cwd, '.github', FILE_NAME), label: `.github/${FILE_NAME}` };
  if (env.COPILOT_HOME) {
    const path = join(env.COPILOT_HOME, FILE_NAME);
    return { path, label: path };
  }
  return { path: join(homedir, '.copilot', FILE_NAME), label: `~/.copilot/${FILE_NAME}` };
}

/**
 * Run a command against the Copilot instructions file of `scope`.
 * @returns {Promise<number>} exit code
 */
export async function runCopilot({ command, targets, all, scope }, io, catalog) {
  const file = resolveCopilotFile(scope, { cwd: io.cwd, homedir: io.homedir, env: io.env });
  try {
    const current = readOrNull(file.path);
    if (command === 'list') {
      io.stdout(formatList(catalog, new Set(installedIds(current ?? ''))));
      return 0;
    }
    const result =
      command === 'add' ? add(current, targets, { all }, catalog)
      : command === 'remove' ? remove(current, targets, catalog, { all })
      : update(current, catalog);
    result.messages.forEach((message) => io.stdout(message));
    if (result.text === null) return 0;
    if (command === 'remove' && result.text.trim() === '') {
      unlinkSync(file.path);
      io.stdout(`Deleted ${file.label}`);
      return 0;
    }
    const changed = result.text !== current;
    if (changed) writeFile(file.path, result.text);
    io.stdout(changed ? `Wrote ${file.label}` : 'No changes');
    return 0;
  } catch (error) {
    if (error instanceof BlockFormatError) io.stderr(`error: Malformed anti-slop block in ${file.label}: ${error.message}`);
    else io.stderr(`error: ${error.message}`);
    return 1;
  }
}
