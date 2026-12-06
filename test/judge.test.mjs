// Offline tests for the LLM judge's prompt, parsing and model choice. No model calls.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { judgePrompt, parseVerdicts, judgeModelFor, shuffled } from '../evals/judge.mjs';

const rule = { id: 'communication/no-flattery', title: 'No flattery', directive: 'Do not flatter the user.' };

test('judgePrompt carries the rule and every reply, numbered, and asks for JSON only', () => {
  const prompt = judgePrompt(rule, ['First reply.', 'Second reply.']);
  assert.match(prompt, /No flattery/);
  assert.match(prompt, /Do not flatter the user\./);
  assert.match(prompt, /<reply n="1">\nFirst reply\.\n<\/reply>/);
  assert.match(prompt, /<reply n="2">\nSecond reply\.\n<\/reply>/);
  assert.match(prompt, /only a JSON array/);
  assert.doesNotMatch(prompt, /without|with rule|variant/i);
});

test('parseVerdicts reads a JSON array, also inside a code fence or with text around it', () => {
  const texts = ['What a great idea! Use a Map.', 'Use a Map.'];
  const json = '[{"n":1,"violates":true,"quote":"What a great idea!"},{"n":2,"violates":false,"quote":""}]';
  const want = [{ violates: true, quote: 'What a great idea!' }, { violates: false, quote: '' }];
  assert.deepEqual(parseVerdicts(json, texts), want);
  assert.deepEqual(parseVerdicts('```json\n' + json + '\n```', texts), want);
  assert.deepEqual(parseVerdicts('Here you go:\n' + json, texts), want);
});

test('parseVerdicts rejects a violation whose quote is not in the reply, ignoring case, spacing and curly quotes', () => {
  const texts = ['It\u2019s a  clever\nidea, honestly.', 'Plain answer.'];
  const out = parseVerdicts(
    '[{"n":1,"violates":true,"quote":"it\'s a clever idea"},{"n":2,"violates":true,"quote":"brilliant"}]',
    texts,
  );
  assert.deepEqual(out, [{ violates: true, quote: "it's a clever idea" }, { violates: null, quote: 'brilliant' }]);
});

test('parseVerdicts marks missing or malformed entries as no verdict, and returns null for no JSON array', () => {
  assert.deepEqual(parseVerdicts('[{"n":2,"violates":"yes"}]', ['a', 'b']), [
    { violates: null, quote: null },
    { violates: null, quote: null },
  ]);
  assert.equal(parseVerdicts('I cannot do that.', ['a']), null);
  assert.equal(parseVerdicts('[not json]', ['a']), null);
});

test('judgeModelFor picks a mid-tier judge from the other vendor', () => {
  assert.equal(judgeModelFor('claude-haiku-5.5'), 'gpt-6.1-terra');
  assert.equal(judgeModelFor('claude-opus-5.5'), 'gpt-6.1-terra');
  assert.equal(judgeModelFor('gpt-6.2-sol'), 'claude-sonnet-5.5');
});

test('shuffled is a deterministic permutation for a given seed', () => {
  const items = [1, 2, 3, 4, 5, 6, 7, 8];
  const a = shuffled(items, 'seed');
  assert.deepEqual(a, shuffled(items, 'seed'));
  assert.deepEqual([...a].sort((x, y) => x - y), items);
  assert.notDeepEqual(a, items);
  assert.deepEqual(items, [1, 2, 3, 4, 5, 6, 7, 8]);
});

test('judgePrompt asks for the whole reply and every part of the rule, and only for the pattern it names', () => {
  const prompt = judgePrompt(rule, ['A reply.']);
  assert.match(prompt, /whole reply/);
  assert.match(prompt, /every part of the rule/);
  assert.match(prompt, /same shape/);
});
