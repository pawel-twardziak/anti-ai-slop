// Installs rules as a Claude Code output style: the style file, and (after a confirmation) the `outputStyle` setting.
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { BlockFormatError, findBlock, installedIds, previousOutputStyle, replaceBlock, withPreviousOutputStyle } from './block.mjs';
import { add, remove, update, formatList } from './commands.mjs';
import { SettingsFormatError, parseSettings, setOutputStyle, effectiveOutputStyle } from './settings.mjs';
import { readFrontmatter, ensureFrontmatter, styleName, isEmptyStyle, resolveScope, lacksAgentsImport } from './style-file.mjs';

function readOrNull(path) {
  try {
    return readFileSync(path, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

function writeFile(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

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
 * Read the instruction files that hold a block. A malformed block is reported and the file skipped.
 * @returns {{ file: object, text: string, ids: string[] }[]}
 */
function readInstructionBlocks(scope, io) {
  const found = [];
  for (const file of scope.instructionFiles) {
    const text = readOrNull(file.path);
    if (text === null) continue;
    try {
      if (findBlock(text)) found.push({ file, text, ids: installedIds(text) });
    } catch (error) {
      if (!(error instanceof BlockFormatError)) throw error;
      io.stderr(`warning: Malformed anti-slop block in ${file.label}: ${error.message}; leaving it alone`);
    }
  }
  return found;
}

/** Remove the block from the files that are safe to clean, asking about AGENTS.md. */
async function cleanInstructionFiles(blocks, { yes }, io, catalog) {
  const reported = new Set();
  for (const { file, text, ids } of blocks) {
    if (file.kind === 'agents') {
      const claude = readOrNull(resolve(io.cwd, 'CLAUDE.md'));
      if (claude !== null && lacksAgentsImport(claude)) continue; // Claude Code does not read AGENTS.md here
      const question = 'AGENTS.md also has anti-slop rules. Codex, Copilot and Grok read them from there. Remove them so Claude Code does not see them twice? [Y/n]';
      if (!yes) {
        if (!io.isTTY) {
          io.stdout(`Hint: ${question.replace(/ \[Y\/n\]$/, '')}`);
          continue;
        }
        if (!(await io.confirm(question, true))) continue;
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
 * name after this run; null when nothing was decided (list, or update without a block).
 * @returns {Promise<{ code: number, active: boolean | null, styleText: string | null }>}
 */
export async function installOutputStyle({ command, targets, all, yes, scope: scopeName }, io, catalog) {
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
    const blocks = readInstructionBlocks(scope, io);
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
    // A project settings file that sets another style wins over the file the CLI writes, in this directory only.
    const override = effective && effective.value !== name && effective.index < scope.writeIndex ? effective : null;
    if (override) {
      const label = layers[override.index].label;
      io.stderr(
        `warning: ${label} sets outputStyle to "${override.value}", which overrides ${writeLayer.label}. To use "${name}" in this project, remove outputStyle from ${label} or set it to "${name}".`,
      );
    }
    // Project scope: writing would change nothing here. User scope: the user file still applies in other projects.
    const ask = effective?.value !== name && (override === null || (scopeName === 'user' && own !== name));
    if (ask) {
      const from = override ? (typeof own === 'string' ? { value: own, label: writeLayer.label } : null) : effective && { value: effective.value, label: layers[effective.index].label };
      const stays = override ? ` This project would still use "${override.value}" from ${layers[override.index].label}.` : '';
      const question = from
        ? `outputStyle is "${from.value}" in ${from.label}. Switch to "${name}"?${stays} [y/N]`
        : `Claude Code is not using the "${name}" output style. Enable it in ${writeLayer.label}?${stays} [y/N]`;
      if (yes) enable = true;
      else if (!io.isTTY) {
        hint = `Hint: ${question.replace(/ \[y\/N\]$/, '')} To enable it by hand, run /config in Claude Code or set "outputStyle": "${name}" in ${writeLayer.label}.`;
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

    let activeValue = effective?.value ?? null;
    if (enable) {
      try {
        // Read again: the file may have changed while the question was open.
        writeFile(writeLayer.path, setOutputStyle(readWriteLayer(writeLayer).text, name));
      } catch (error) {
        io.stderr(`error: ${error.message}. The style is installed in ${scope.styleLabel} but not enabled.`);
        return { code: 1, active: false, styleText: text };
      }
      io.stdout(`Wrote ${writeLayer.label}`);
      if (override === null) activeValue = name;
    }
    const active = activeValue === name;
    if (active) await cleanInstructionFiles(blocks, { yes }, io, catalog);
    else if (blocks.length > 0) {
      io.stdout(`Kept anti-slop rules in ${blocks.map((b) => b.file.label).join(', ')}: the "${name}" output style is not active.`);
    }
    return { code: 0, active, styleText: text };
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
