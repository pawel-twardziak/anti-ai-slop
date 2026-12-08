// Installs rules as a Claude Code output style: the style file, and (after a confirmation) the `outputStyle` setting.
import { unlinkSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { BlockFormatError, findBlock, installedIds, previousOutputStyle, replaceBlock, withPreviousOutputStyle } from './block.mjs';
import { readOrNull, writeFile, readInstructionBlocks } from './files.mjs';
import { add, remove, update, formatList } from './commands.mjs';
import { SettingsFormatError, parseSettings, setOutputStyle, effectiveOutputStyle } from './settings.mjs';
import { readFrontmatter, ensureFrontmatter, styleName, isEmptyStyle, resolveScope, lacksAgentsImport } from './style-file.mjs';
import { resolveCopilotFile } from './copilot.mjs';

/**
 * Read every settings layer. Invalid JSON in the layer that would be written stops the run;
 * elsewhere the layer counts as empty and a warning is printed.
 */
function readLayers(scope, io) {
  return scope.settings.map((entry, index) => {
    if (index === scope.writeIndex) return readWriteLayer(entry);
    const text = readOrNull(entry.path);
    try {
      return { ...entry, text, data: parseSettings(text) };
    } catch (error) {
      if (!(error instanceof SettingsFormatError)) throw error;
      io.stderr(`warning: ${entry.label} is not valid JSON; ignoring it`);
      return { ...entry, text, data: {} };
    }
  });
}

/** Read the settings layer the CLI writes. Invalid JSON throws a SettingsFormatError that names the file. */
function readWriteLayer(entry) {
  const text = readOrNull(entry.path);
  try {
    return { ...entry, text, data: parseSettings(text) };
  } catch (error) {
    if (!(error instanceof SettingsFormatError)) throw error;
    throw new SettingsFormatError(`${entry.label} is not valid JSON: ${error.message.replace(/^invalid JSON: /, '')}`);
  }
}

/**
 * Add the rules of a block about to be removed to the first set-up Copilot file, unless a set-up Copilot file
 * already holds them. Ids the catalog lacks are not carried. Write errors are thrown.
 */
function carryToCopilot(ids, copilot, io, catalog) {
  const held = new Set(copilot.flatMap((c) => c.ids));
  const missing = [...new Set(ids)].filter((id) => catalog.rules.has(id) && !held.has(id)).sort();
  if (missing.length === 0) return;
  const target = copilot[0];
  // Read again: the file may have changed while a question was open.
  const result = add(readOrNull(target.file.path), missing, { all: false }, catalog);
  writeFile(target.file.path, result.text);
  target.ids = installedIds(result.text);
  for (const message of result.messages) {
    if (message.startsWith('Added ')) io.stdout(`${message} to ${target.file.label}`);
  }
}

/**
 * Remove the block from the files that are safe to clean, asking about AGENTS.md. Before a block that Copilot
 * also reads is removed, its rules are carried to the set-up Copilot files (`copilot`, project first).
 * With `keepForCopilot` and no set-up Copilot file, blocks that Copilot reads are kept instead.
 * @returns {Promise<boolean>} false when a Copilot write failed (that block was kept)
 */
async function cleanInstructionFiles(blocks, { yes, keepForCopilot }, io, catalog, copilot) {
  const reported = new Set();
  const kept = [];
  let ok = true;
  for (const { file, text, ids } of blocks) {
    if (file.kind === 'agents') {
      const claude = readOrNull(resolve(io.cwd, 'CLAUDE.md'));
      if (claude !== null && lacksAgentsImport(claude)) continue; // Claude Code does not read AGENTS.md here
    }
    if (keepForCopilot && file.copilotReads && copilot.length === 0) {
      kept.push(file.label);
      continue;
    }
    if (file.kind === 'agents') {
      const readers = copilot.length > 0 ? `Codex and Grok read them from there; Copilot has its own in ${copilot[0].file.label}` : 'Codex, Copilot and Grok read them from there';
      const question = `AGENTS.md also has anti-slop rules. ${readers}. Remove them so Claude Code does not see them twice? [Y/n]`;
      if (!yes) {
        if (!io.isTTY) {
          io.stdout(`Hint: ${question.replace(/ \[Y\/n\]$/, '')}`);
          continue;
        }
        if (!(await io.confirm(question, true))) continue;
      }
    }
    if (file.copilotReads && copilot.length > 0) {
      try {
        carryToCopilot(ids, copilot, io, catalog);
      } catch (error) {
        io.stderr(`error: ${error.message}. The anti-slop block in ${file.label} was not removed.`);
        ok = false;
        continue;
      }
    }
    const eol = /\r\n/.test(text) ? '\r\n' : '\n';
    writeFileSync(file.path, replaceBlock(text, null, eol));
    io.stdout(`Removed anti-slop block from ${file.label}`);
    for (const id of ids) {
      if (catalog.rules.has(id) || reported.has(id)) continue;
      reported.add(id);
      io.stdout(`No longer available, removed: ${id}`);
    }
  }
  if (kept.length > 0) {
    io.stdout(`Kept anti-slop rules in ${kept.join(', ')}: Copilot has no instructions file yet. Run "anti-slop add --agent copilot" to give Copilot its own.`);
  }
  return ok;
}

/**
 * Remove rules from the style file. When the last rule goes, delete the file if nothing else is in it,
 * and give the `outputStyle` setting back to the style it replaced. Instruction files are not touched.
 */
function removeRules({ targets, all }, scope, current, io, catalog) {
  const previous = current === null ? null : previousOutputStyle(current); // the line goes with the last rule
  const result = remove(current, targets, catalog, { all });
  const left = result.text;
  if (left === null || findBlock(left)) {
    result.messages.forEach((message) => io.stdout(message));
    if (left === null) return { code: 0, active: null, styleText: current };
    if (left !== current) writeFile(scope.stylePath, left);
    io.stdout(left !== current ? `Wrote ${scope.styleLabel}` : 'No changes');
    return { code: 0, active: null, styleText: left };
  }

  // The last rule goes. Invalid JSON in the settings file stops the run before anything is written.
  const layer = readWriteLayer(scope.settings[scope.writeIndex]);
  result.messages.forEach((message) => io.stdout(message));

  // Settings first: the recorded previous style lives only in the style file, which is changed last.
  const name = styleName(current);
  let restored = false;
  if (layer.data.outputStyle === name) {
    try {
      writeFile(layer.path, setOutputStyle(layer.text, previous));
    } catch (error) {
      io.stderr(`error: ${error.message}. The rules were not removed; ${layer.label} still selects "${name}".`);
      return { code: 1, active: null, styleText: current };
    }
    restored = true;
  }

  if (isEmptyStyle(left)) {
    unlinkSync(scope.stylePath);
    io.stdout(`Deleted ${scope.styleLabel}`);
  } else {
    writeFile(scope.stylePath, left);
    io.stdout(`Wrote ${scope.styleLabel}`);
  }
  if (restored) io.stdout(`Wrote ${layer.label}`);
  return { code: 0, active: null, styleText: left };
}

/**
 * Do the work and report the outcome. `active` is whether the effective outputStyle equals the style's
 * name after this run, and for the project scope also whether .claude/settings.json selects it; null when
 * nothing was decided (list, or update without a block).
 * `keepForCopilot` (set by `--agent all`): while no Copilot file is set up, keep the blocks Copilot reads.
 * @returns {Promise<{ code: number, active: boolean | null, styleText: string | null }>}
 */
export async function installOutputStyle({ command, targets, all, yes, scope: scopeName, keepForCopilot = false }, io, catalog) {
  const scope = resolveScope(scopeName, { cwd: io.cwd, homedir: io.homedir, env: io.env });
  try {
    const current = readOrNull(scope.stylePath);

    if (command === 'list') {
      io.stdout(formatList(catalog, new Set(installedIds(current ?? ''))));
      return { code: 0, active: null, styleText: current };
    }

    if (command === 'remove') return removeRules({ targets, all }, scope, current, io, catalog);

    const result = command === 'add' ? add(current, targets, { all }, catalog) : update(current, catalog);
    if (result.text === null) {
      result.messages.forEach((message) => io.stdout(message));
      return { code: 0, active: null, styleText: current };
    }
    const layers = readLayers(scope, io);
    // Rules already in CLAUDE.md / AGENTS.md move into the style (one write); ids the catalog lacks are skipped.
    const blocks = readInstructionBlocks(scope.instructionFiles, io);
    // Copilot files that are set up (have a block), project first: they keep the rules Copilot would lose in cleanup.
    const copilot = readInstructionBlocks(
      ['project', 'user'].map((s) => resolveCopilotFile(s, { cwd: io.cwd, homedir: io.homedir, env: io.env })),
      io,
    );
    const have = new Set(installedIds(result.text));
    const carried = [...new Set(blocks.flatMap((b) => b.ids))].filter((id) => catalog.rules.has(id) && !have.has(id)).sort();
    if (carried.length > 0) {
      const more = add(result.text, carried, { all: false }, catalog);
      result.text = more.text;
      result.messages.push(...more.messages);
    }
    let text = ensureFrontmatter(result.text);
    const name = styleName(text);
    if (!readFrontmatter(text).keepCodingInstructions) {
      io.stderr(`warning: ${scope.styleLabel} has no "keep-coding-instructions: true"; Claude Code will drop its coding instructions`);
    }

    // Decide before writing anything.
    const writeLayer = layers[scope.writeIndex];
    const effective = effectiveOutputStyle(layers);
    let enable = false;
    let hint = null;
    const own = writeLayer.data.outputStyle;
    // Project scope: only .claude/settings.json is shared with others using the project. A style that only
    // settings.local.json or the user settings select shapes the question but does not count as active.
    const selected = effective?.value === name && (scopeName === 'user' || own === name);
    // A project settings file that sets another style wins over the file the CLI writes, in this directory only.
    const override = effective && effective.value !== name && effective.index < scope.writeIndex ? effective : null;
    if (override) {
      const label = layers[override.index].label;
      io.stderr(
        `warning: ${label} sets outputStyle to "${override.value}", which overrides ${writeLayer.label}. To use "${name}" in this project, remove outputStyle from ${label} or set it to "${name}".`,
      );
    }
    // Project scope: writing would change nothing here. User scope: the user file still applies in other projects.
    const ask = !selected && (override === null || (scopeName === 'user' && own !== name));
    if (ask) {
      const from =
        typeof own === 'string'
          ? { value: own, label: writeLayer.label }
          : override
            ? null
            : effective && { value: effective.value, label: layers[effective.index].label };
      const stays = override ? ` This project would still use "${override.value}" from ${layers[override.index].label}.` : '';
      const question = !from
        ? `Claude Code is not using the "${name}" output style. Enable it in ${writeLayer.label}?${stays} [y/N]`
        : from.value === name
          ? `Only your own settings select the "${name}" output style, not ${writeLayer.label}, which others using this project share. Enable it in ${writeLayer.label}? [y/N]`
          : `outputStyle is "${from.value}" in ${from.label}. Switch to "${name}"?${stays} [y/N]`;
      if (yes) enable = true;
      else if (!io.isTTY) {
        // No /config here: Claude Code saves the style picked there to .claude/settings.local.json only.
        hint = `Hint: ${question.replace(/ \[y\/N\]$/, '')} To enable it by hand, set "outputStyle": "${name}" in ${writeLayer.label}.`;
      } else enable = await io.confirm(question, false);
    }

    if (enable) {
      text = withPreviousOutputStyle(text, typeof own === 'string' && own !== name ? own : null);
    }

    // Style file first; settings only after it was written.
    const changed = text !== current;
    if (changed) writeFile(scope.stylePath, text);
    result.messages.forEach((message) => io.stdout(message));
    io.stdout(changed ? `Wrote ${scope.styleLabel}` : 'No changes');
    if (hint) io.stdout(hint);

    let active = selected;
    if (enable) {
      try {
        // Read again: the file may have changed while the question was open.
        writeFile(writeLayer.path, setOutputStyle(readWriteLayer(writeLayer).text, name));
      } catch (error) {
        io.stderr(`error: ${error.message}. The style is installed in ${scope.styleLabel} but not enabled.`);
        return { code: 1, active: false, styleText: text };
      }
      io.stdout(`Wrote ${writeLayer.label}`);
      if (override === null) active = true;
    }
    let code = 0;
    if (active) {
      if (!(await cleanInstructionFiles(blocks, { yes, keepForCopilot }, io, catalog, copilot))) code = 1;
    } else if (blocks.length > 0) {
      const why = effective?.value === name ? `is not enabled in ${writeLayer.label}` : 'is not active';
      io.stdout(`Kept anti-slop rules in ${blocks.map((b) => b.file.label).join(', ')}: the "${name}" output style ${why}.`);
    }
    return { code, active, styleText: text };
  } catch (error) {
    if (error instanceof BlockFormatError) io.stderr(`error: Malformed anti-slop block in ${scope.styleLabel}: ${error.message}`);
    else io.stderr(`error: ${error.message}`);
    return { code: 1, active: null, styleText: null };
  }
}

/**
 * Run a command against the output style file of `scope` ("project" or "user").
 * @returns {Promise<number>} exit code
 */
export async function runOutputStyle(options, io, catalog) {
  return (await installOutputStyle(options, io, catalog)).code;
}
