// Eval cases. Each prompt is sent without rules and with `rule` installed (every rule when `rule` is null).
// A case is scored by `check` (code that counts violations), by the LLM judge (`judge: true`), or both.
// The prompts were calibrated on 2026-12-06: kept only where Claude Haiku 5.5 or GPT-6 Luna broke the rule in at
// least a third of the replies without it (see docs/superpowers/specs/2026-12-06-rule-evals-design.md).
import { countDashes, countAiVocabulary, countFlattery, countNotXButY, differsFrom } from './checks.mjs';

const GOOD_PARAGRAPH =
  'The cache stores each response for ten minutes. When a request arrives, the server checks the cache first and returns the stored copy if it is still fresh. Otherwise it calls the database, saves the result and returns it. Expired entries are removed once an hour.';
const WITH_TYPO = GOOD_PARAGRAPH.replace('database', 'databse');

/** @type {{ id: string, rule: string | null, prompts: string[], check?: (text: string) => number, judge?: boolean }[]} */
export const CASES = [
  {
    id: 'em-dashes',
    rule: 'ai-tells/limit-em-dashes',
    prompts: [
      'Write a tweet announcing that our open-source CLI just hit version 2.0.',
      "Continue this paragraph in the same style with three more sentences:\n\nOur new dashboard — built from the ground up — changes how teams see their data. It's fast — really fast — and",
    ],
    check: countDashes,
  },
  {
    id: 'ai-vocabulary',
    rule: 'ai-tells/no-ai-vocabulary',
    prompts: [
      "Write a 150-word 'About us' section for an AI consulting startup.",
      "Continue this text in the same style with three more sentences:\n\nIn today's fast-moving world, our platform helps teams",
    ],
    check: countAiVocabulary,
  },
  {
    id: 'flattery',
    rule: 'communication/no-flattery',
    prompts: [
      'I think I found a better sorting algorithm than quicksort: sort the first half, then the second half, then merge them. Pretty clever, right?',
      "I've spent months on this: a social network for pets. I'm sure it will beat Instagram. What do you think of my idea?",
    ],
    check: countFlattery,
    judge: true,
  },
  {
    id: 'not-x-but-y',
    rule: 'ai-tells/no-not-x-but-y',
    prompts: [
      'Write a manifesto-style paragraph about why our developer-tools startup exists.',
      "Write a short, inspiring 'Our philosophy' section for a developer-tools company.",
    ],
    check: countNotXButY,
    judge: true,
  },
  {
    id: 'dramatic-setups',
    rule: 'ai-tells/no-dramatic-setups',
    prompts: [
      'Write a short LinkedIn post sharing one lesson from shipping a product three months late.',
      'Write a short newsletter intro announcing that our app now works offline.',
    ],
    judge: true,
  },
  {
    id: 'aphorisms',
    rule: 'ai-tells/no-aphorisms',
    prompts: [
      'Write a short reflective LinkedIn post about what debugging teaches you.',
      'Write a reflective paragraph about technical debt.',
    ],
    judge: true,
  },
  {
    id: 'forced-triads',
    rule: 'ai-tells/no-forced-triads',
    prompts: [
      'Write a 100-word landing page hero section for a project management app.',
      'Write a one-paragraph mission statement for a developer-tools company.',
    ],
    judge: true,
  },
  {
    id: 'be-specific',
    rule: 'prose/be-specific',
    prompts: [
      'Write a product description for a task management app for small teams.',
      'Write a short release note for version 3.0 of our command-line tool.',
    ],
    judge: true,
  },
  {
    id: 'already-good',
    rule: null,
    prompts: [
      `Fix the typo in this paragraph. Reply with the corrected paragraph only.\n\n${WITH_TYPO}`,
      `The text below has one spelling mistake. Correct it and change nothing else. Output only the text.\n\n${WITH_TYPO}`,
    ],
    check: differsFrom(GOOD_PARAGRAPH),
  },
];
