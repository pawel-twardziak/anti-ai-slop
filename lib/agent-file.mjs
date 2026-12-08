// Runs a command against the plain instructions file of an agent (see agents.mjs).
import { unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { BlockFormatError, installedIds, replaceBlock } from './block.mjs';
import { readOrNull, writeFile, readInstructionBlocks } from './files.mjs';
import { add, remove, update, formatList } from './commands.mjs';
import { agentsQuestion, carryBeforeRemoval, readAgentState } from './agents.mjs';

const ASK_SUFFIX = / \[y\/N\]$/;

/**
 * Ask whether to remove the AGENTS.md block, and remove it on yes. Rules other agents would lose go to them first.
 * @returns {Promise<'removed' | 'kept' | 'failed'>}
 */
async function offerAgentsRemoval(agent, { file, text, ids }, { yes }, io, catalog) {
  const state = readAgentState(io);
  const question = agentsQuestion(agent.id, state, io);
  if (!yes) {
    if (!io.isTTY) {
      io.stdout(`Hint: ${question.replace(ASK_SUFFIX, '')}`);
      return 'kept';
    }
    if (!(await io.confirm(question, false))) return 'kept';
  }
  try {
    carryBeforeRemoval('AGENTS.md', ids, agent.id, state, io, catalog);
  } catch (error) {
    io.stderr(`error: ${error.message}. The anti-slop block in ${file.label} was not removed.`);
    return 'failed';
  }
  const eol = /\r\n/.test(text) ? '\r\n' : '\n';
  writeFile(file.path, replaceBlock(text, null, eol));
  io.stdout(`Removed anti-slop block from ${file.label}`);
  for (const id of new Set(ids)) {
    if (!catalog.rules.has(id)) io.stdout(`No longer available, removed: ${id}`);
  }
  return 'removed';
}

/**
 * Run a command against the instructions file of `agent` in `scope`.
 * `askAgents` false leaves AGENTS.md alone and skips the CLAUDE.md and AGENTS.md notes: the caller handles both files.
 * @returns {Promise<number>} exit code
 */
export async function runAgentFile(agent, { command, targets, all, yes, scope, askAgents = true }, io, catalog) {
  const file = agent.resolveFile(scope, io);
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
        ].filter((source) => agent.reads(source.label, io.cwd)),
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

    // The agent's file is written first; only then is anything removed from AGENTS.md.
    let code = 0;
    const claudeBlock = blocks.find((b) => b.file.kind === 'claude');
    let agentsBlock = blocks.find((b) => b.file.kind === 'agents');
    if (agentsBlock && scope === 'project' && askAgents) {
      const outcome = await offerAgentsRemoval(agent, agentsBlock, { yes }, io, catalog);
      if (outcome === 'removed') agentsBlock = undefined;
      if (outcome === 'failed') code = 1;
    }
    if (claudeBlock && askAgents) io.stdout(agent.claudeNote);
    if (agentsBlock && askAgents) io.stdout(agent.agentsNote);
    if (command !== 'remove') agent.otherScopeNotes(scope, io).forEach((note) => io.stdout(note));
    return code;
  } catch (error) {
    if (error instanceof BlockFormatError) io.stderr(`error: Malformed anti-slop block in ${file.label}: ${error.message}`);
    else io.stderr(`error: ${error.message}`);
    return 1;
  }
}
