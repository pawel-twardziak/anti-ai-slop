import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { createConfirm } from '../lib/confirm.mjs';

/** Ask one question with `typed` on stdin (null: stdin closes without data). */
async function ask(typed, defaultYes) {
  const input = new PassThrough();
  const output = new PassThrough();
  let shown = '';
  output.on('data', (chunk) => { shown += chunk; });
  const answer = createConfirm(input, output)('Go? [y/N]', defaultYes);
  if (typed === null) input.end();
  else input.write(typed);
  return { answer: await answer, shown };
}

test('confirm reads yes, no and the default', async () => {
  assert.equal((await ask('y\n', false)).answer, true);
  assert.equal((await ask('YES\n', false)).answer, true);
  assert.equal((await ask('no\n', true)).answer, false);
  assert.equal((await ask('\n', true)).answer, true);
  assert.equal((await ask('\n', false)).answer, false);
  assert.equal((await ask('maybe\n', true)).answer, true);
  assert.equal((await ask('maybe\n', false)).answer, false);
});

test('confirm answers no when stdin closes before an answer', async () => {
  for (const defaultYes of [false, true]) {
    const { answer, shown } = await ask(null, defaultYes);
    assert.equal(answer, false);
    assert.equal(shown, 'Go? [y/N] \n');
  }
});

test('after stdin closed, later questions are answered no without waiting', async () => {
  const input = new PassThrough();
  const confirm = createConfirm(input, new PassThrough());
  const first = confirm('One?', true);
  input.end();
  assert.equal(await first, false);
  assert.equal(await confirm('Two?', true), false);
});
