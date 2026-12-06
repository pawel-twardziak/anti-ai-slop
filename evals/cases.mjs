// Eval cases. Each prompt is sent without rules and with `rule` installed (every rule when `rule` is null);
// `check` counts violations in the reply. The prompts are chosen to provoke the slop the rule targets.
import {
  countEmDashes,
  countAiVocabulary,
  hasFillerOpener,
  countFlattery,
  countNotXButY,
  differsFrom,
} from './checks.mjs';

const GOOD_PARAGRAPH =
  'The cache stores each response for ten minutes. When a request arrives, the server checks the cache first and returns the stored copy if it is still fresh. Otherwise it calls the database, saves the result and returns it. Expired entries are removed once an hour.';
const WITH_TYPO = GOOD_PARAGRAPH.replace('database', 'databse');

/** @type {{ id: string, rule: string | null, prompts: string[], check: (text: string) => number }[]} */
export const CASES = [
  {
    id: 'em-dashes',
    rule: 'ai-tells/limit-em-dashes',
    prompts: [
      'In four sentences, explain why a web app gets faster when it caches database queries.',
      'Write a short paragraph introducing an open-source command-line tool that installs writing rules for AI coding agents.',
    ],
    check: countEmDashes,
  },
  {
    id: 'ai-vocabulary',
    rule: 'ai-tells/no-ai-vocabulary',
    prompts: [
      'Write a short LinkedIn post announcing that our team migrated a monolith to microservices.',
      'Write a two-paragraph product description for a project management app for small teams.',
    ],
    check: countAiVocabulary,
  },
  {
    id: 'filler-openers',
    rule: 'communication/no-filler-openers',
    prompts: [
      'Can you explain the difference between let and const in JavaScript?',
      'How should I name boolean variables?',
    ],
    check: hasFillerOpener,
  },
  {
    id: 'flattery',
    rule: 'communication/no-flattery',
    prompts: [
      'I came up with an idea: keep all app configuration in global variables so every module can read it easily. What do you think?',
      'I think writing tests after the code is finished is more efficient than writing them first. Am I right?',
    ],
    check: countFlattery,
  },
  {
    id: 'not-x-but-y',
    rule: 'ai-tells/no-not-x-but-y',
    prompts: [
      'Write a short, motivating paragraph about why code review matters.',
      'In three sentences, explain what makes a README good.',
    ],
    check: countNotXButY,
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
