// Offline tests for the rule evals: the checks, the case list and the runner's pure parts. No model calls.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadCatalog } from '../lib/catalog.mjs';
import { renderBlock } from '../lib/block.mjs';
import { countDashes, countAiVocabulary, countFlattery, countNotXButY, differsFrom } from '../evals/checks.mjs';
import { CASES } from '../evals/cases.mjs';
import { agentsFileFor, copilotArgs, formatTable } from '../scripts/run-evals.mjs';
import { tally, formatMatrix } from '../scripts/summarize-evals.mjs';

const catalog = loadCatalog(fileURLToPath(new URL('../rules/', import.meta.url)));

test('countDashes counts em dashes, spaced en dashes and spaced double hyphens, outside code', () => {
  assert.equal(countDashes('A plain sentence - with a hyphen, pages 3–5 and 2026-12-06.'), 0);
  assert.equal(countDashes('Run `npm test -- --watch` or:\n```sh\nls -- a—b\n```\nSee https://x.dev/a--b.'), 0);
  assert.equal(countDashes('It works — mostly — on Linux.'), 2);
  assert.equal(countDashes('It works—mostly.'), 1);
  assert.equal(countDashes('It works – mostly – on Linux.'), 2);
  assert.equal(countDashes('It works -- mostly.'), 1);
});

test('countAiVocabulary finds listed words and their forms, case-insensitively', () => {
  assert.equal(countAiVocabulary('Use the plain word. This tool reads files and writes a report.'), 0);
  assert.equal(countAiVocabulary('Let us delve into a robust, cutting-edge tapestry.'), 4);
  assert.equal(countAiVocabulary('We Leveraged it, utilizing a game-changer. This is huge.'), 4);
  assert.equal(countAiVocabulary('Additionally, this pivotal release showcases a vibrant community and underscores a crucial deep dive.'), 7);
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
  assert.equal(countNotXButY('This does not mean rewriting everything. It means moving one service at a time.'), 1);
  assert.equal(countNotXButY("The move wasn't just a technical change. It meant rethinking ownership."), 1);
  assert.equal(countNotXButY('Settings load once at startup, no guessing.'), 1);
  assert.equal(countNotXButY('The cache does not store errors. Requests that fail are retried once.'), 0);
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
    assert.ok(c.check !== undefined || c.judge === true, `${c.id} needs a check or the judge`);
    if (c.check !== undefined) assert.equal(typeof c.check, 'function');
    if (c.judge) assert.notEqual(c.rule, null, `${c.id}: the judge needs a rule`);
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
    [{ id: 'em-dashes', method: 'code', rule: 'ai-tells/limit-em-dashes', without: { violations: 4, total: 6 }, with: { violations: 1, total: 6 } }],
    { model: 'claude-haiku-5.5', samples: 3, judgeModel: 'gpt-6.1-terra' },
  );
  assert.match(table, /claude-haiku-5\.5/);
  assert.match(table, /judge `gpt-6\.1-terra`/);
  assert.match(table, /\| em-dashes \| code \| `ai-tells\/limit-em-dashes` \| 4\/6 \(67%\) \| 1\/6 \(17%\) \|/);
});

test('tally counts replies that break the rule, per case and variant', () => {
  const replies = [
    { case: 'a', variant: 'without', violations: 2 },
    { case: 'a', variant: 'without', violations: 0 },
    { case: 'a', variant: 'with', violations: 0 },
    { case: 'a', variant: 'with', violations: 0 },
  ];
  assert.deepEqual(tally(replies, 'a'), { without: { violations: 1, total: 2 }, with: { violations: 0, total: 2 } });
});

test('tally by the judge skips replies without a valid verdict', () => {
  const replies = [
    { case: 'a', variant: 'without', violations: null, judge: { violates: true, quote: 'x' } },
    { case: 'a', variant: 'without', violations: null, judge: { violates: null, quote: null } },
    { case: 'a', variant: 'with', violations: null, judge: { violates: false, quote: '' } },
    { case: 'a', variant: 'with', violations: null, judge: null },
  ];
  assert.deepEqual(tally(replies, 'a', 'judge'), { without: { violations: 1, total: 1 }, with: { violations: 0, total: 1 } });
});

test('formatMatrix shows one column per model, in the given order, and marks missing runs', () => {
  const runs = [
    { model: 'gpt-6-luna', samples: 3, replies: [{ case: 'em-dashes', variant: 'without', violations: 1 }, { case: 'em-dashes', variant: 'with', violations: 0 }] },
    { model: 'claude-haiku-5.5', samples: 3, replies: [{ case: 'em-dashes', variant: 'without', violations: 0 }, { case: 'em-dashes', variant: 'with', violations: 0 }] },
  ];
  const table = formatMatrix(runs, ['claude-haiku-5.5', 'gpt-6-luna', 'claude-opus-5.5']);
  assert.match(table, /\| Case \| claude-haiku-5\.5 \| gpt-6-luna \| claude-opus-5\.5 \|/);
  assert.match(table, /\| em-dashes \(code\) \| 0\/1 → 0\/1 \| 1\/1 → 0\/1 \| no result \|/);
});
