// File helpers shared by the agent targets.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { BlockFormatError, findBlock, installedIds } from './block.mjs';

/** Read a UTF-8 file; null when it does not exist. Other errors are rethrown. */
export function readOrNull(path) {
  try {
    return readFileSync(path, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

/** Write a file, creating its parent directories. */
export function writeFile(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

/**
 * Read the instruction files that hold a block. A malformed block is reported and the file skipped.
 * @param {{ path: string, label: string }[]} files
 * @returns {{ file: object, text: string, ids: string[] }[]}
 */
export function readInstructionBlocks(files, io) {
  const found = [];
  for (const file of files) {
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
