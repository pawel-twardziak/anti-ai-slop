// Installs rules as a Claude Code output style: the style file, and (after a confirmation) the `outputStyle` setting.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { BlockFormatError, installedIds, withPreviousOutputStyle } from './block.mjs';
import { add, update, formatList } from './commands.mjs';
import { SettingsFormatError, parseSettings, setOutputStyle, effectiveOutputStyle } from './settings.mjs';
import { STYLE_NAME, readFrontmatter, ensureFrontmatter, styleName, resolveScope } from './style-file.mjs';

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
    const text = readOrNull(entry.path);
    try {
      return { ...entry, text, data: parseSettings(text) };
    } catch (error) {
      if (!(error instanceof SettingsFormatError)) throw error;
      if (index === scope.writeIndex) {
        throw new SettingsFormatError(`${entry.label} is not valid JSON: ${error.message.replace(/^invalid JSON: /, '')}`);
      }
      io.stderr(`warning: ${entry.label} is not valid JSON; ignoring it`);
      return { ...entry, text, data: {} };
    }
  });
}

/**
 * Do the work and report the outcome. `active` is whether the effective outputStyle equals the style's
 * name after this run; null when nothing was decided (list, or update without a block).
 * @returns {Promise<{ code: number, active: boolean | null, styleText: string | null }>}
 */
export async function installOutputStyle({ command, targets, all, yes, scope: scopeName }, io, catalog) {
  const scope = resolveScope(scopeName, { cwd: io.cwd, homedir: io.homedir, env: io.env });
  try {
    const layers = readLayers(scope, io);
    const current = readOrNull(scope.stylePath);

    if (command === 'list') {
      io.stdout(formatList(catalog, new Set(installedIds(current ?? ''))));
      return { code: 0, active: null, styleText: current };
    }

    const result = command === 'add' ? add(current, targets, { all }, catalog) : update(current, catalog);
    if (result.text === null) {
      result.messages.forEach((message) => io.stdout(message));
      return { code: 0, active: null, styleText: current };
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
    if (effective?.value === name) {
      // already active
    } else if (effective && effective.index < scope.writeIndex) {
      io.stderr(`warning: ${layers[effective.index].label} sets outputStyle to "${effective.value}", which overrides ${writeLayer.label}`);
    } else {
      const question = effective
        ? `outputStyle is "${effective.value}" in ${layers[effective.index].label}. Switch to "${name}"? [y/N]`
        : `Claude Code is not using the "${name}" output style. Enable it in ${writeLayer.label}? [y/N]`;
      if (yes) enable = true;
      else if (!io.isTTY) {
        hint = `Hint: ${question.replace(/ \[y\/N\]$/, '')} To enable it by hand, run /config in Claude Code or set "outputStyle": "${name}" in ${writeLayer.label}.`;
      } else enable = await io.confirm(question, false);
    }

    if (enable) {
      const own = writeLayer.data.outputStyle;
      if (typeof own === 'string' && own !== name) text = withPreviousOutputStyle(text, own);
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
        writeFile(writeLayer.path, setOutputStyle(writeLayer.text, name));
      } catch (error) {
        io.stderr(`error: ${error.message}. The style is installed in ${scope.styleLabel} but not enabled.`);
        return { code: 1, active: false, styleText: text };
      }
      io.stdout(`Wrote ${writeLayer.label}`);
      activeValue = name;
    }
    return { code: 0, active: activeValue === name, styleText: text };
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
