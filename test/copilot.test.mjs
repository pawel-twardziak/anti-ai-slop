import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { main } from '../lib/cli.mjs';
import { installedIds } from '../lib/block.mjs';

const RULES = fileURLToPath(new URL('./fixtures/rules/', import.meta.url));
const tmp = () => mkdtempSync(join(tmpdir(), 'anti-slop-cp-'));

async function run(argv, { cwd = tmp(), homedir = tmp(), answers = [], isTTY = true, env = {} } = {}) {
  const out = [], err = [], asked = [];
  const confirm = async (q, def) => { asked.push(q); return answers.length ? answers.shift() : def; };
  const code = await main(argv, { cwd, homedir, isTTY, confirm, env: { ANTI_SLOP_RULES_DIR: RULES, ...env }, stdout: (s) => out.push(s), stderr: (s) => err.push(s) });
  return { code, out, err, asked, cwd, homedir };
}
const put = (root, rel, text) => {
  const p = join(root, ...rel.split('/'));
  mkdirSync(join(p, '..'), { recursive: true });
  writeFileSync(p, text);
};
const read = (root, rel) => readFileSync(join(root, ...rel.split('/')), 'utf8');

test('project add creates .github/copilot-instructions.md', async () => {
  const r = await run(['add', 'alpha/one', '--agent', 'copilot']);
  assert.equal(r.code, 0);
  const text = read(r.cwd, '.github/copilot-instructions.md');
  assert.deepEqual(installedIds(text), ['alpha/one']);
  assert.ok(!text.startsWith('---'));
  assert.equal(r.out.at(-1), 'Wrote .github/copilot-instructions.md');
  assert.deepEqual(r.asked, []);
});

test('user add writes ~/.copilot/copilot-instructions.md', async () => {
  const r = await run(['add', 'alpha/one', '--agent', 'copilot', '--scope', 'user']);
  assert.equal(r.code, 0);
  assert.deepEqual(installedIds(read(r.homedir, '.copilot/copilot-instructions.md')), ['alpha/one']);
  assert.equal(r.out.at(-1), 'Wrote ~/.copilot/copilot-instructions.md');
});

test('COPILOT_HOME is honoured', async () => {
  const home = tmp();
  const r = await run(['add', 'alpha/one', '--agent', 'copilot', '--scope', 'user'], { env: { COPILOT_HOME: home } });
  assert.equal(r.code, 0);
  assert.deepEqual(installedIds(readFileSync(join(home, 'copilot-instructions.md'), 'utf8')), ['alpha/one']);
  assert.equal(r.out.at(-1), `Wrote ${join(home, 'copilot-instructions.md')}`);
  assert.ok(!existsSync(join(r.homedir, '.copilot')));
});

test('empty COPILOT_HOME means ~/.copilot', async () => {
  const r = await run(['add', 'alpha/one', '--agent', 'copilot', '--scope', 'user'], { env: { COPILOT_HOME: '' } });
  assert.equal(r.code, 0);
  assert.ok(existsSync(join(r.homedir, '.copilot', 'copilot-instructions.md')));
  assert.equal(r.out.at(-1), 'Wrote ~/.copilot/copilot-instructions.md');
});

test('user text in the Copilot file is kept', async () => {
  const cwd = tmp();
  put(cwd, '.github/copilot-instructions.md', '# Repo notes\n');
  await run(['add', 'alpha/one', '--agent', 'copilot'], { cwd });
  assert.ok(read(cwd, '.github/copilot-instructions.md').startsWith('# Repo notes\n'));
  const r = await run(['remove', '--all', '--agent', 'copilot'], { cwd });
  assert.equal(r.code, 0);
  assert.equal(read(cwd, '.github/copilot-instructions.md'), '# Repo notes\n');
});

test('remove of the last rule deletes a file with nothing else', async () => {
  const cwd = tmp();
  await run(['add', 'alpha/one', '--agent', 'copilot'], { cwd });
  const r = await run(['remove', 'alpha/one', '--agent', 'copilot'], { cwd });
  assert.equal(r.code, 0);
  assert.ok(r.out.includes('Deleted .github/copilot-instructions.md'));
  assert.ok(!existsSync(join(cwd, '.github', 'copilot-instructions.md')));
});

test('list reads the Copilot file', async () => {
  const cwd = tmp();
  await run(['add', 'alpha/one', '--agent', 'copilot'], { cwd });
  const r = await run(['list', '--agent', 'copilot'], { cwd });
  assert.equal(r.code, 0);
  assert.ok(r.out.join('\n').includes('[x] alpha/one'));
});

test('update without a block reports and writes nothing', async () => {
  const r = await run(['update', '--agent', 'copilot']);
  assert.equal(r.code, 0);
  assert.deepEqual(r.out, ['No anti-slop block found']);
  assert.ok(!existsSync(join(r.cwd, '.github')));
});

test('malformed Copilot block is an error', async () => {
  const cwd = tmp();
  put(cwd, '.github/copilot-instructions.md', '<!-- anti-slop:end -->\n');
  const r = await run(['add', 'alpha/one', '--agent', 'copilot'], { cwd });
  assert.equal(r.code, 1);
  assert.ok(r.err.at(-1).startsWith('error: Malformed anti-slop block in .github/copilot-instructions.md'));
});

test('no @AGENTS.md hint with --agent', async () => {
  const cwd = tmp();
  put(cwd, 'CLAUDE.md', '# Claude\n');
  const r = await run(['add', 'alpha/one', '--agent', 'copilot'], { cwd });
  assert.equal(r.code, 0);
  assert.ok(!r.out.some((line) => line.startsWith('Hint: CLAUDE.md exists here')));
});
