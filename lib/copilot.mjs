// Installs rules into the Copilot instructions file: .github/copilot-instructions.md, or the one in the user's Copilot home.
import { unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { BlockFormatError, findBlock, installedIds, replaceBlock } from './block.mjs';
import { readOrNull, writeFile, readInstructionBlocks } from './files.mjs';
import { lacksAgentsImport } from './style-file.mjs';
import { add, remove, update, formatList } from './commands.mjs';

const FILE_NAME = 'copilot-instructions.md';
const ASK_SUFFIX = / \[y\/N\]$/;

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

/** Whether the file at `path` holds an anti-slop block. A malformed block counts as none. */
function hasBlock(path) {
  const text = readOrNull(path);
  if (text === null) return false;
  try {
    return findBlock(text) !== null;
  } catch (error) {
    if (error instanceof BlockFormatError) return false;
    throw error;
  }
}

/**
 * Ask whether to remove the AGENTS.md block, and remove it on yes.
 * @returns {Promise<boolean>} whether the block was removed
 */
async function offerAgentsRemoval({ file, text, ids }, { yes }, io, catalog) {
  const claude = readOrNull(join(io.cwd, 'CLAUDE.md'));
  const clause = claude === null || !lacksAgentsImport(claude) ? ', and so does Claude Code in this project' : '';
  const question = `AGENTS.md also has anti-slop rules. Codex and Grok read them from there${clause}. Remove them so Copilot does not see them twice? [y/N]`;
  if (!yes) {
    if (!io.isTTY) {
      io.stdout(`Hint: ${question.replace(ASK_SUFFIX, '')}`);
      return false;
    }
    if (!(await io.confirm(question, false))) return false;
  }
  const eol = /\r\n/.test(text) ? '\r\n' : '\n';
  writeFile(file.path, replaceBlock(text, null, eol));
  io.stdout(`Removed anti-slop block from ${file.label}`);
  for (const id of new Set(ids)) {
    if (!catalog.rules.has(id)) io.stdout(`No longer available, removed: ${id}`);
  }
  return true;
}

/**
 * Run a command against the Copilot instructions file of `scope`.
 * `askAgents` false leaves AGENTS.md alone (the caller handles it) and prints the note instead.
 * @returns {Promise<number>} exit code
 */
export async function runCopilot({ command, targets, all, yes, scope, askAgents = true }, io, catalog) {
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
    if (result.text === null) {
      result.messages.forEach((message) => io.stdout(message));
      return 0;
    }

    // Rules already in CLAUDE.md / AGENTS.md are copied in (one write); ids the catalog lacks are skipped.
    let blocks = [];
    if (command !== 'remove') {
      blocks = readInstructionBlocks(
        [
          { path: join(io.cwd, 'CLAUDE.md'), label: 'CLAUDE.md', kind: 'claude' },
          { path: join(io.cwd, 'AGENTS.md'), label: 'AGENTS.md', kind: 'agents' },
        ],
        io,
      );
      const have = new Set(installedIds(result.text));
      const carried = [...new Set(blocks.flatMap((b) => b.ids))].filter((id) => catalog.rules.has(id) && !have.has(id)).sort();
      if (carried.length > 0) {
        const more = add(result.text, carried, { all: false }, catalog);
        result.text = more.text;
        result.messages.push(...more.messages);
      }
    }
    result.messages.forEach((message) => io.stdout(message));

    if (command === 'remove' && result.text.trim() === '') {
      unlinkSync(file.path);
      io.stdout(`Deleted ${file.label}`);
      return 0;
    }
    const changed = result.text !== current;
    if (changed) writeFile(file.path, result.text);
    io.stdout(changed ? `Wrote ${file.label}` : 'No changes');

    // The Copilot file is written first; only then is anything removed from AGENTS.md.
    const claudeBlock = blocks.find((b) => b.file.kind === 'claude');
    let agentsBlock = blocks.find((b) => b.file.kind === 'agents');
    if (agentsBlock && scope === 'project' && askAgents && (await offerAgentsRemoval(agentsBlock, { yes }, io, catalog))) agentsBlock = undefined;
    if (claudeBlock) io.stdout('Note: CLAUDE.md also has anti-slop rules. Copilot CLI reads both files and will see them twice; installing for Claude Code (--agent claude) moves them out of CLAUDE.md.');
    if (agentsBlock) io.stdout('Note: AGENTS.md also has anti-slop rules, so Copilot will see them twice.');
    if (command !== 'remove') {
      const other = resolveCopilotFile(scope === 'project' ? 'user' : 'project', { cwd: io.cwd, homedir: io.homedir, env: io.env });
      if (hasBlock(other.path)) io.stdout(`Note: ${other.label} also has anti-slop rules. Copilot reads both files and will see them twice in this project.`);
    }
    return 0;
  } catch (error) {
    if (error instanceof BlockFormatError) io.stderr(`error: Malformed anti-slop block in ${file.label}: ${error.message}`);
    else io.stderr(`error: ${error.message}`);
    return 1;
  }
}
