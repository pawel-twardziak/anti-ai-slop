// Offline tests for the judge reference set and the agreement report. No model calls.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadCatalog } from '../lib/catalog.mjs';
import { scoreAgreement, formatAgreement } from '../scripts/check-judge.mjs';

const catalog = loadCatalog(fileURLToPath(new URL('../rules/', import.meta.url)));
const reference = JSON.parse(readFileSync(new URL('../evals/judge-reference.json', import.meta.url), 'utf8'));

test('every reference item names a catalog rule and carries a reply and a human verdict', () => {
  assert.ok(reference.length >= 20);
  for (const item of reference) {
    assert.ok(catalog.rules.has(item.rule), `unknown rule ${item.rule}`);
    assert.equal(typeof item.model, 'string');
    assert.ok(item.prompt.length > 0 && item.reply.length > 0);
    assert.equal(typeof item.violates, 'boolean');
  }
  assert.ok(reference.some((i) => i.violates) && reference.some((i) => !i.violates));
});

test('scoreAgreement counts matches per rule and keeps the misses and missing verdicts', () => {
  const items = [
    { rule: 'a', violates: true },
    { rule: 'a', violates: false },
    { rule: 'b', violates: true },
    { rule: 'b', violates: false },
  ];
  const verdicts = [
    { violates: true, quote: 'x' },
    { violates: true, quote: 'y' },
    { violates: null, quote: null },
    { violates: false, quote: '' },
  ];
  const score = scoreAgreement(items, verdicts);
  assert.equal(score.agree, 2);
  assert.equal(score.total, 4);
  assert.equal(score.noVerdict, 1);
  assert.deepEqual(score.byRule.get('a'), { agree: 1, total: 2 });
  assert.deepEqual(score.byRule.get('b'), { agree: 1, total: 2 });
  assert.deepEqual(score.misses.map((m) => m.item), [items[1], items[2]]);
});

test('formatAgreement shows the overall rate, one row per rule and each miss', () => {
  const items = [
    { rule: 'ai-tells/no-aphorisms', violates: false, prompt: 'P', reply: 'R' },
    { rule: 'ai-tells/no-aphorisms', violates: true, prompt: 'P', reply: 'R' },
  ];
  const score = scoreAgreement(items, [
    { violates: true, quote: 'a saying' },
    { violates: true, quote: 'another' },
  ]);
  const report = formatAgreement(score);
  assert.match(report, /1\/2 \(50%\)/);
  assert.match(report, /\| `ai-tells\/no-aphorisms` \| 1\/2 \|/);
  assert.match(report, /human: no violation, judge: violation \("a saying"\)/);
});
