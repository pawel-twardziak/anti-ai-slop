// Asks yes/no questions on a terminal.
import { createInterface } from 'node:readline/promises';

/**
 * Make a `confirm(question, defaultYes)` that writes the question to `output` and reads one line from `input`.
 * "y"/"yes" is yes, "n"/"no" is no, anything else the default. When `input` closes before an answer
 * (Ctrl-D, Ctrl-C), the answer is no, for this question and every later one.
 * @param {NodeJS.ReadableStream} input
 * @param {NodeJS.WritableStream} output
 * @returns {(question: string, defaultYes: boolean) => Promise<boolean>}
 */
export function createConfirm(input, output) {
  let closed = false;
  return async function confirm(question, defaultYes) {
    if (closed || input.readableEnded) return false;
    const rl = createInterface({ input, output });
    let settled = false;
    const interrupted = new Promise((resolve) => {
      rl.once('close', () => {
        if (settled) return;
        closed = true;
        output.write('\n');
        resolve(null);
      });
    });
    try {
      const answer = await Promise.race([rl.question(question + ' ').catch(() => null), interrupted]);
      if (answer === null) return false;
      const word = answer.trim().toLowerCase();
      if (word === 'y' || word === 'yes') return true;
      if (word === 'n' || word === 'no') return false;
      return defaultYes;
    } finally {
      settled = true;
      rl.close();
    }
  };
}
