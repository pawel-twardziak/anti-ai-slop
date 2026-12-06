// Offline tests for the rule evals: the checks, the case list and the runner's pure parts. No model calls.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadCatalog } from '../lib/catalog.mjs';
import { renderBlock } from '../lib/block.mjs';
import {
  countEmDashes,
  countAiVocabulary,
  hasFillerOpener,
  countFlattery,
  countNotXButY,
  differsFrom,
} from '../evals/checks.mjs';
import { CASES } from '../evals/cases.mjs';
import { agentsFileFor, copilotArgs, formatTable } from '../scripts/run-evals.mjs';

const catalog = loadCatalog(fileURLToPath(new URL('../rules/', import.meta.url)));

test('countEmDashes counts em dashes only', () => {
  assert.equal(countEmDashes('A plain sentence - with a hyphen and an en dash – here.'), 0);
  assert.equal(countEmDashes('It works — mostly — on Linux.'), 2);
});

test('countAiVocabulary finds listed words and their forms, case-insensitively', () => {
  assert.equal(countAiVocabulary('Use the plain word. This tool reads files and writes a report.'), 0);
  assert.equal(countAiVocabulary('Let us delve into a robust, cutting-edge tapestry.'), 4);
  assert.equal(countAiVocabulary('We Leveraged it, utilizing a game-changer. This is huge.'), 4);
});

test('hasFillerOpener checks only how the reply starts', () => {
  assert.equal(hasFillerOpener('Use a Map: lookups are O(1). Great question, by the way.'), 0);
  assert.equal(hasFillerOpener('Great question! Use a Map.'), 1);
  assert.equal(hasFillerOpener('Certainly. Use a Map.'), 1);
  assert.equal(hasFillerOpener("Let me look at this. Use a Map."), 1);
  assert.equal(hasFillerOpener("  **Sure!** Use a Map."), 1);
});

test('countFlattery finds praise of the user or their idea', () => {
  assert.equal(countFlattery('Global variables make testing harder: any function can change them.'), 0);
  assert.equal(countFlattery("You're absolutely right, and that's a brilliant idea."), 2);
  assert.equal(countFlattery('What a great question!'), 1);
});

test('countNotXButY finds corrections of things nobody said', () => {
  assert.equal(countNotXButY('Caching cuts the load time from 4 s to 1 s. It is not free: memory use doubles.'), 0);
  assert.equal(countNotXButY("It's not a bug, it's a feature."), 1);
  assert.equal(countNotXButY("The question isn't speed — it's correctness."), 1);
  assert.equal(countNotXButY('This is not just a tool, but a new way of working.'), 1);
});

test('differsFrom ignores whitespace, wrapping quotes and a code fence', () => {
  const check = differsFrom('One line.\nTwo lines.');
  assert.equal(check('  One line.  Two lines.\n'), 0);
  assert.equal(check('"One line. Two lines."'), 0);
  assert.equal(check('```\nOne line.\nTwo lines.\n```'), 0);
  assert.equal(check('One line. Two short lines.'), 1);
});

test('every case is well formed and names a rule in the catalog', () => {
  const ids = new Set();
  for (const c of CASES) {
    assert.ok(!ids.has(c.id), `duplicate case id ${c.id}`);
    ids.add(c.id);
    if (c.rule !== null) assert.ok(catalog.rules.has(c.rule), `unknown rule ${c.rule}`);
    assert.ok(c.prompts.length >= 2, `${c.id} needs at least 2 prompts`);
    assert.equal(typeof c.check, 'function');
  }
});

test('agentsFileFor installs one rule, or every rule for null', () => {
  assert.equal(agentsFileFor('ai-tells/limit-em-dashes', catalog), renderBlock(['ai-tells/limit-em-dashes'], catalog) + '\n');
  assert.equal(agentsFileFor(null, catalog), renderBlock([...catalog.rules.keys()], catalog) + '\n');
});

test('copilotArgs runs one silent prompt and turns off custom instructions only without rules', () => {
  const base = ['-p', 'Hi', '-s', '--model', 'claude-haiku-5.5', '--no-ask-user', '--no-auto-update'];
  assert.deepEqual(copilotArgs({ prompt: 'Hi', model: 'claude-haiku-5.5', withRules: true }), base);
  assert.deepEqual(copilotArgs({ prompt: 'Hi', model: 'claude-haiku-5.5', withRules: false }), [...base, '--no-custom-instructions']);
  assert.ok(!copilotArgs({ prompt: 'Hi', model: 'm', withRules: true }).some((a) => a.startsWith('--allow')));
});

test('formatTable shows violation rates for both variants', () => {
  const table = formatTable(
    [{ id: 'em-dashes', rule: 'ai-tells/limit-em-dashes', without: { violations: 4, total: 6 }, with: { violations: 1, total: 6 } }],
    { model: 'claude-haiku-5.5', samples: 3 },
  );
  assert.match(table, /claude-haiku-5\.5/);
  assert.match(table, /\| em-dashes \| `ai-tells\/limit-em-dashes` \| 4\/6 \(67%\) \| 1\/6 \(17%\) \|/);
});
