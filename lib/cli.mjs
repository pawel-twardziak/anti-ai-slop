import { existsSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { loadCatalog } from './catalog.mjs';
import { BlockFormatError, installedIds } from './block.mjs';
import { hasBlock, readOrNull } from './files.mjs';
import { runAgentFile } from './agent-file.mjs';
import { AGENTS } from './agents.mjs';
import { copilot } from './copilot.mjs';
import { pi } from './pi.mjs';
import { runOutputStyle } from './output-style.mjs';
import { lacksAgentsImport, resolveScope } from './style-file.mjs';
import { add, remove, update, formatList } from './commands.mjs';

const USAGE = `Usage: anti-slop <list|add|remove|update> [ids or categories...] [--all] [--file <path>] [--agent <claude|copilot|pi|all>] [--scope <project|user>] [--yes]

  list                     show categories and rules; [x] marks rules installed in the target file
  add <id|category>...     install rules (--all installs every rule)
  remove <id|category>...  uninstall rules (--all removes every installed rule)
  update                   re-render installed rules from this version of anti-slop

  --agent <claude|copilot|pi|all>
                           install where that agent reads its rules: claude = output style,
                           copilot = copilot-instructions.md, pi = APPEND_SYSTEM.md,
                           all = every agent with its own place (default: all)
  --file <path>            work on this instruction file instead, for example AGENTS.md or CLAUDE.md
  --scope <project|user>   this project (default) or your user configuration; not with --file
  --output-style <project|user>
                           older spelling of --agent claude --scope <project|user>
  --yes                    answer yes to every question`;

const AGENTS_HINT_TAIL = ', or install them for each agent with "anti-slop add <rules>", which also copies in the rules from AGENTS.md.';
// Without --file, commands leave AGENTS.md alone; these say how to reach rules that are only there.
const AGENTS_HINTS = {
  list: `Hint: AGENTS.md has anti-slop rules. List them with "anti-slop list --file AGENTS.md"${AGENTS_HINT_TAIL}`,
  update: `Hint: AGENTS.md has anti-slop rules. Update them there with "anti-slop update --file AGENTS.md"${AGENTS_HINT_TAIL}`,
  remove: 'Hint: AGENTS.md has anti-slop rules. Remove them there with "anti-slop remove <rules> --file AGENTS.md".',
};
const HINT = 'Hint: CLAUDE.md exists here, so Claude Code does not read AGENTS.md. Add a line "@AGENTS.md" to CLAUDE.md, or install with --file CLAUDE.md.';
const DEFAULT_RULES_DIR = fileURLToPath(new URL('../rules/', import.meta.url));
const COMMANDS = new Set(['list', 'add', 'remove', 'update']);

class UsageError extends Error {}

/** True when Claude Code would ignore AGENTS.md because CLAUDE.md exists without importing it. */
function needsClaudeHint(cwd, targetPath) {
  if (targetPath !== resolve(cwd, 'AGENTS.md')) return false;
  const claude = readOrNull(resolve(cwd, 'CLAUDE.md'));
  return claude !== null && lacksAgentsImport(claude);
}

/** `--agent all`: the plain-file agents first (they leave CLAUDE.md and AGENTS.md to Claude Code), then Claude Code. */
async function runAllAgents(options, io, catalog) {
  const { scope } = options;
  const places = { cwd: io.cwd, homedir: io.homedir, env: io.env };
  const agentOptions = { ...options, askAgents: false };
  if (options.command === 'list') {
    const style = resolveScope(scope, places);
    let agentCode = 0;
    for (const agent of AGENTS) {
      io.stdout(`${agent.name} (${agent.resolveFile(scope, places).label}):`);
      const code = await runAgentFile(agent, agentOptions, io, catalog);
      if (agentCode === 0) agentCode = code;
      io.stdout('');
    }
    io.stdout(`Claude Code (${style.styleLabel}):`);
    const claudeCode = await runOutputStyle(options, io, catalog);
    printAgentsHint(options, io);
    return agentCode !== 0 ? agentCode : claudeCode;
  }
  for (const agent of AGENTS) {
    io.stdout(`${agent.name}:`);
    const code = await runAgentFile(agent, agentOptions, io, catalog);
    if (code !== 0) return code;
  }
  io.stdout('Claude Code:');
  const claudeCode = await runOutputStyle({ ...options, keepForAgents: true }, io, catalog);
  // The agent steps left CLAUDE.md and AGENTS.md to Claude Code: note only the blocks still there, and only
  // when the agent's file has a block (as its step would). With no block there, nothing is seen twice.
  if (options.command !== 'remove') {
    for (const agent of AGENTS) {
      if (!hasBlock(agent.resolveFile(scope, places).path)) continue;
      if (agent.reads('CLAUDE.md', io.cwd) && hasBlock(resolve(io.cwd, 'CLAUDE.md'))) io.stdout(agent.claudeNote);
      if (agent.reads('AGENTS.md', io.cwd) && hasBlock(resolve(io.cwd, 'AGENTS.md'))) io.stdout(agent.agentsNote);
    }
  }
  printAgentsHint(options, io);
  return claudeCode;
}

/** When no agent file has a block but AGENTS.md has one, say how to reach those rules; else they would look gone. */
function printAgentsHint({ command, scope }, io) {
  const hint = AGENTS_HINTS[command];
  if (hint === undefined || !hasBlock(resolve(io.cwd, 'AGENTS.md'))) return;
  const places = { cwd: io.cwd, homedir: io.homedir, env: io.env };
  if (AGENTS.some((agent) => hasBlock(agent.resolveFile(scope, places).path)) || hasBlock(resolveScope(scope, places).stylePath)) return;
  io.stdout(hint);
}

/**
 * Run the CLI.
 * @param {string[]} argv arguments after the program name
 * @param {{ cwd: string, env: Record<string, string | undefined>, stdout: (s: string) => void, stderr: (s: string) => void, homedir: string, isTTY: boolean, confirm: (question: string, defaultYes: boolean) => Promise<boolean> }} io
 * @returns {Promise<number>} exit code
 */
export async function main(argv, io) {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      strict: true,
      options: { all: { type: 'boolean' }, file: { type: 'string' }, help: { type: 'boolean' }, 'output-style': { type: 'string' }, agent: { type: 'string' }, scope: { type: 'string' }, yes: { type: 'boolean' } },
    });
  } catch (error) {
    io.stderr(`error: ${error.message}`);
    io.stderr(USAGE);
    return 1;
  }

  const [command, ...targets] = parsed.positionals;
  if (command === undefined || command === 'help' || parsed.values.help) {
    io.stdout(USAGE);
    return 0;
  }
  const fileName = parsed.values.file;

  try {
    if (!COMMANDS.has(command)) throw new UsageError(`unknown command: ${command}`);
    const outputStyle = parsed.values['output-style'];
    const { agent, scope } = parsed.values;
    if (agent !== undefined && agent !== 'claude' && agent !== 'copilot' && agent !== 'pi' && agent !== 'all') throw new UsageError('--agent must be "claude", "copilot", "pi" or "all"');
    if (scope !== undefined && scope !== 'project' && scope !== 'user') throw new UsageError('--scope must be "project" or "user"');
    if (scope !== undefined && (fileName !== undefined || outputStyle !== undefined)) throw new UsageError('--scope cannot be used with --file or --output-style');
    if (agent !== undefined && (fileName !== undefined || outputStyle !== undefined)) throw new UsageError('--agent cannot be used with --file or --output-style');
    if (outputStyle !== undefined) {
      if (outputStyle !== 'project' && outputStyle !== 'user') throw new UsageError('--output-style must be "project" or "user"');
      if (fileName !== undefined) throw new UsageError('--file and --output-style cannot be used together');
    }
    if ((command === 'add' || command === 'remove') && targets.length === 0 && !parsed.values.all) {
      throw new UsageError(`nothing to ${command}; give rule ids, categories or --all`);
    }
    if ((command === 'update' || command === 'list') && targets.length > 0) {
      throw new UsageError(`${command} takes no rule ids or categories`);
    }

    const catalog = loadCatalog(io.env.ANTI_SLOP_RULES_DIR ?? DEFAULT_RULES_DIR);
    catalog.warnings.forEach((warning) => io.stderr(`warning: ${warning}`));
    const options = { command, targets, all: Boolean(parsed.values.all), yes: Boolean(parsed.values.yes) };
    if (outputStyle !== undefined) return await runOutputStyle({ ...options, scope: outputStyle }, io, catalog);
    if (agent === 'claude') return await runOutputStyle({ ...options, scope: scope ?? 'project' }, io, catalog);
    if (agent === 'copilot') return await runAgentFile(copilot, { ...options, scope: scope ?? 'project' }, io, catalog);
    if (agent === 'pi') return await runAgentFile(pi, { ...options, scope: scope ?? 'project' }, io, catalog);
    // AGENTS.md and other plain instruction files are written only when named with --file.
    if (agent === 'all' || fileName === undefined) return await runAllAgents({ ...options, scope: scope ?? 'project' }, io, catalog);
    const targetPath = resolve(io.cwd, fileName);
    const current = readOrNull(targetPath);

    if (command === 'list') {
      const installed = new Set(installedIds(current ?? ''));
      io.stdout(formatList(catalog, installed));
      return 0;
    }

    const result =
      command === 'add' ? add(current, targets, { all: Boolean(parsed.values.all) }, catalog)
      : command === 'remove' ? remove(current, targets, catalog, { all: Boolean(parsed.values.all) })
      : update(current, catalog);
    // Write first, so a failed write is reported without claiming rules were added or removed.
    const changed = result.text !== null && result.text !== current;
    if (changed) writeFileSync(targetPath, result.text);
    result.messages.forEach((message) => io.stdout(message));
    if (result.text !== null) io.stdout(changed ? `Wrote ${fileName}` : 'No changes');
    if ((command === 'add' || command === 'update') && needsClaudeHint(io.cwd, targetPath)) io.stdout(HINT);
    return 0;
  } catch (error) {
    if (error instanceof BlockFormatError) {
      io.stderr(`error: Malformed anti-slop block in ${fileName}: ${error.message}`);
    } else {
      io.stderr(`error: ${error.message}`);
      if (error instanceof UsageError) io.stderr(USAGE);
    }
    return 1;
  }
}
