import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { main } from '../lib/cli.mjs';

const RULES = fileURLToPath(new URL('./fixtures/rules/', import.meta.url));
async function run(argv, cwd = mkdtempSync(join(tmpdir(), 'anti-slop-'))) {
  const out = [], err = [];
  const code = await main(argv, {
    cwd,
    env: { ANTI_SLOP_RULES_DIR: RULES },
    stdout: s => out.push(s),
    stderr: s => err.push(s),
    homedir: mkdtempSync(join(tmpdir(), 'anti-slop-home-')),
    isTTY: false,
    confirm: async () => { throw new Error('unexpected question'); },
  });
  return { code, out, err, cwd };
}

test('add writes AGENTS.md by default and reports', async () => {
  const r = await run(['add', 'alpha/one']);
  assert.equal(r.code, 0);
  assert.match(readFileSync(join(r.cwd, 'AGENTS.md'), 'utf8'), /<!-- rule: alpha\/one -->/);
  assert.deepEqual(r.out, ['Added alpha/one', 'Wrote AGENTS.md']);
  assert.deepEqual(r.err, ['warning: Ignoring nested directory: beta/nested']);
});

test('--file targets another file and leaves AGENTS.md alone', async () => {
  const r = await run(['add', 'beta', '--file', 'CLAUDE.md']);
  assert.equal(r.code, 0);
  assert.ok(existsSync(join(r.cwd, 'CLAUDE.md')));
  assert.ok(!existsSync(join(r.cwd, 'AGENTS.md')));
  assert.deepEqual(r.out, ['Added beta/three', 'Wrote CLAUDE.md']);
});

test('unchanged content is not rewritten', async () => {
  const { cwd } = await run(['add', 'alpha/one']);
  assert.deepEqual((await run(['add', 'alpha/one'], cwd)).out, ['Already installed: alpha/one', 'No changes']);
});

test('help and no command print usage and exit 0', async () => {
  for (const argv of [[], ['help'], ['--help']]) {
    const r = await run(argv);
    assert.equal(r.code, 0);
    assert.match(r.out.join('\n'), /^Usage: anti-slop <list\|add\|remove\|update>/);
  }
});

test('usage says --yes answers yes', async () => {
  const r = await run(['--help']);
  assert.match(r.out.join('\n'), /^  --yes +answer yes to every question$/m);
});

test('errors exit 1 and write nothing', async () => {
  const r = await run(['add', 'nope']);
  assert.equal(r.code, 1);
  assert.ok(r.err.includes('error: Unknown rule or category: nope. Run "anti-slop list" to see what is available.'));
  assert.ok(!existsSync(join(r.cwd, 'AGENTS.md')));
  const empty = await run(['add']);
  assert.equal(empty.code, 1);
  assert.ok(empty.err.includes('error: nothing to add; give rule ids, categories or --all'));
  assert.equal((await run(['frobnicate'])).code, 1);
  assert.equal((await run(['add', 'alpha', '--bogus'])).code, 1);
  const bad = await run(['list']);
  writeFileSync(join(bad.cwd, 'AGENTS.md'), '<!-- anti-slop:end -->\n');
  const m = await run(['add', 'alpha/one'], bad.cwd);
  assert.equal(m.code, 1);
  assert.ok(m.err.includes('error: Malformed anti-slop block in AGENTS.md: end marker without start marker'));
  assert.equal(readFileSync(join(bad.cwd, 'AGENTS.md'), 'utf8'), '<!-- anti-slop:end -->\n');
});

test('remove --all uninstalls everything; remove without targets is an error', async () => {
  const { cwd } = await run(['add', '--all']);
  const none = await run(['remove'], cwd);
  assert.equal(none.code, 1);
  assert.ok(none.err.includes('error: nothing to remove; give rule ids, categories or --all'));
  const all = await run(['remove', '--all'], cwd);
  assert.equal(all.code, 0);
  assert.deepEqual(all.out, ['Removed alpha/one', 'Removed alpha/two', 'Removed beta/three', 'Wrote AGENTS.md']);
  assert.equal(readFileSync(join(cwd, 'AGENTS.md'), 'utf8'), '');
});

test('Claude Code hint appears only when CLAUDE.md lacks @AGENTS.md', async () => {
  const HINT = 'Hint: CLAUDE.md exists here, so Claude Code does not read AGENTS.md. Add a line "@AGENTS.md" to CLAUDE.md, or install with --file CLAUDE.md.';
  const a = await run(['list']);
  writeFileSync(join(a.cwd, 'CLAUDE.md'), '# Notes\n');
  assert.ok((await run(['add', 'alpha/one'], a.cwd)).out.includes(HINT));
  writeFileSync(join(a.cwd, 'CLAUDE.md'), '# Notes\n@AGENTS.md\n');
  assert.ok(!(await run(['update'], a.cwd)).out.includes(HINT));
});

test('list marks installed rules for the target file', async () => {
  const { cwd } = await run(['add', 'alpha/one']);
  assert.ok((await run(['list'], cwd)).out.join('\n').includes('  [x] alpha/one  Rule one'));
});

test('bin/anti-slop.mjs runs as a process', async () => {
  const bin = fileURLToPath(new URL('../bin/anti-slop.mjs', import.meta.url));
  const p = spawnSync(process.execPath, [bin, 'list'], { env: { ...process.env, ANTI_SLOP_RULES_DIR: RULES }, encoding: 'utf8' });
  assert.equal(p.status, 0);
  assert.match(p.stdout, /Alpha rules \(alpha\)/);
});

test('update and list reject rule ids or categories', async () => {
  for (const command of ['update', 'list']) {
    const r = await run([command, 'alpha']);
    assert.equal(r.code, 1);
    assert.ok(r.err.includes(`error: ${command} takes no rule ids or categories`));
  }
});

test('a failed write prints no per-rule messages', async () => {
  const r = await run(['add', 'alpha/one', '--file', join('missing-dir', 'X.md')]);
  assert.equal(r.code, 1);
  assert.deepEqual(r.out, []);
  assert.match(r.err.join('\n'), /^error: ENOENT/m);
});

test('--output-style validation', async () => {
  const bad = await run(['list', '--output-style', 'global']);
  assert.equal(bad.code, 1);
  assert.ok(bad.err.includes('error: --output-style must be "project" or "user"'));
  const both = await run(['list', '--output-style', 'project', '--file', 'X.md']);
  assert.ok(both.err.includes('error: --file and --output-style cannot be used together'));
});

test('--agent and --scope validation', async () => {
  const cases = [
    [['list', '--agent', 'codex'], '--agent must be "claude", "copilot" or "all"'],
    [['list', '--scope', 'team', '--agent', 'copilot'], '--scope must be "project" or "user"'],
    [['list', '--scope', 'user'], '--scope needs --agent'],
    [['list', '--agent', 'copilot', '--file', 'X.md'], '--agent cannot be used with --file or --output-style'],
    [['list', '--agent', 'claude', '--output-style', 'project'], '--agent cannot be used with --file or --output-style'],
  ];
  for (const [argv, message] of cases) {
    const r = await run(argv);
    assert.equal(r.code, 1, argv.join(' '));
    assert.ok(r.err.includes(`error: ${message}`), argv.join(' '));
  }
});

test('--agent claude writes the project output style; --scope defaults to project', async () => {
  const r = await run(['add', 'alpha/one', '--agent', 'claude', '--yes']);
  assert.equal(r.code, 0);
  assert.match(readFileSync(join(r.cwd, '.claude', 'output-styles', 'anti-slop.md'), 'utf8'), /<!-- rule: alpha\/one -->/);
  const c = await run(['add', 'alpha/one', '--agent', 'copilot']);
  assert.ok(existsSync(join(c.cwd, '.github', 'copilot-instructions.md')));
});
