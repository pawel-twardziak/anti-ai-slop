// The registry of agents that read a plain instructions file, and the rules they share about AGENTS.md.
import { join } from 'node:path';
import { installedIds } from './block.mjs';
import { add } from './commands.mjs';
import { copilot } from './copilot.mjs';
import { readInstructionBlocks, readOrNull, writeFile } from './files.mjs';
import { lacksAgentsImport } from './style-file.mjs';

export const AGENTS = [copilot];

/**
 * Join names as `A`, `A and B` or `A, B and C`.
 * @param {string[]} names
 */
export function joinNames(names) {
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/**
 * What each registered agent has installed: the first loaded file with a well-formed block is its carry target.
 * Malformed blocks warn once per file and count as no block.
 * @returns {Map<string, { agent: object, target: { file: { path: string, label: string }, ids: string[] } | null, held: Set<string> }>}
 */
export function readAgentState(io) {
  const state = new Map();
  const blocksByPath = new Map();
  for (const agent of AGENTS) {
    const files = agent.loadedFiles(io);
    for (const file of files) {
      if (!blocksByPath.has(file.path)) blocksByPath.set(file.path, readInstructionBlocks([file], io)[0] ?? null);
    }
    const setUp = files.map((file) => blocksByPath.get(file.path)).filter(Boolean);
    state.set(agent.id, {
      agent,
      target: setUp.length > 0 ? { file: setUp[0].file, ids: setUp[0].ids } : null,
      held: new Set(setUp.flatMap((b) => b.ids)),
    });
  }
  return state;
}

/**
 * Before a block that other agents also read is removed from `fileName`, add its rules to every set-up agent
 * but the running one that reads that file and lacks them. Ids the catalog lacks are not carried. Write errors are thrown.
 */
export function carryBeforeRemoval(fileName, ids, runningId, state, io, catalog) {
  for (const entry of state.values()) {
    if (entry.agent.id === runningId || !entry.target || !entry.agent.reads(fileName, io.cwd)) continue;
    const missing = [...new Set(ids)].filter((id) => catalog.rules.has(id) && !entry.held.has(id)).sort();
    if (missing.length === 0) continue;
    const { file } = entry.target;
    // Read again: the file may have changed while a question was open.
    const result = add(readOrNull(file.path), missing, { all: false }, catalog);
    writeFile(file.path, result.text);
    entry.target.ids = installedIds(result.text);
    for (const id of entry.target.ids) entry.held.add(id);
    for (const message of result.messages) {
      if (message.startsWith('Added ')) io.stdout(`${message} to ${file.label}`);
    }
  }
}

/**
 * The question asked before the AGENTS.md block is removed for the running agent.
 * @param {string | { id: string, name: string }} running 'claude' or an agent
 */
export function agentsQuestion(running, state, io) {
  const runningId = running === 'claude' ? running : running.id;
  const others = [...state.values()].filter((entry) => entry.agent.id !== runningId && entry.agent.reads('AGENTS.md', io.cwd));
  const readers = joinNames(['Codex', 'Grok', ...others.filter((e) => !e.target).map((e) => e.agent.name)].sort());
  const own = others.filter((e) => e.target).map((e) => `; ${e.agent.name} has its own in ${e.target.file.label}`).join('');
  if (runningId === 'claude') {
    return `AGENTS.md also has anti-slop rules. ${readers} read them from there${own}. Remove them so Claude Code does not see them twice? [Y/n]`;
  }
  const claude = readOrNull(join(io.cwd, 'CLAUDE.md'));
  const clause = claude === null || !lacksAgentsImport(claude) ? ', and so does Claude Code in this project' : '';
  return `AGENTS.md also has anti-slop rules. ${readers} read them from there${clause}${own}. Remove them so ${running.name} does not see them twice? [y/N]`;
}
