// Reads Claude Code settings files and changes only their `outputStyle` key. Works on file text; no I/O.

export class SettingsFormatError extends Error {}

const BOM = '\uFEFF';

/**
 * Parse settings text. `null` (no file) gives `{}`.
 * @param {string | null} text
 * @returns {Record<string, unknown>}
 */
export function parseSettings(text) {
  if (text === null) return {};
  let data;
  try {
    data = JSON.parse(text.startsWith(BOM) ? text.slice(1) : text);
  } catch (error) {
    throw new SettingsFormatError(`invalid JSON: ${error.message}`);
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    throw new SettingsFormatError('top level is not a JSON object');
  }
  return data;
}

/**
 * Return the file text with only `outputStyle` set (string) or removed (null).
 * An existing key keeps its position; a new key goes last. BOM, indentation and line ending are kept.
 * @param {string | null} text null means a new file
 * @param {string | null} value
 */
export function setOutputStyle(text, value) {
  const data = parseSettings(text);
  if (value === null) delete data.outputStyle;
  else data.outputStyle = value;
  const source = text ?? '';
  const indent = /^[ \t]+(?=\S)/m.exec(source)?.[0] ?? '  ';
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  const json = JSON.stringify(data, null, indent).replace(/\n/g, eol) + eol;
  return (source.startsWith(BOM) ? BOM : '') + json;
}

/**
 * The first layer (highest precedence first) whose outputStyle is a string.
 * @param {Array<{ data: Record<string, unknown> | null }>} layers
 * @returns {{ value: string, index: number } | null}
 */
export function effectiveOutputStyle(layers) {
  for (let index = 0; index < layers.length; index++) {
    const value = layers[index].data?.outputStyle;
    if (typeof value === 'string') return { value, index };
  }
  return null;
}
