import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { main } from '../lib/cli.mjs';

const RULES = fileURLToPath(new URL('./fixtures/rules/', import.meta.url));
function run(argv, cwd = mkdtempSync(join(tmpdir(), 'anti-slop-'))) {
  const out = [], err = [];
  const code = main(argv, { cwd, env: { ANTI_SLOP_RULES_DIR: RULES }, stdout: s => out.push(s), stderr: s => err.push(s) });
  return { code, out, err, cwd };
}

test('add writes AGENTS.md by default and reports', () => {
  const r = run(['add', 'alpha/one']);
  assert.equal(r.code, 0);
  assert.match(readFileSync(join(r.cwd, 'AGENTS.md'), 'utf8'), /<!-- rule: alpha\/one -->/);
  assert.deepEqual(r.out, ['Added alpha/one', 'Wrote AGENTS.md']);
  assert.deepEqual(r.err, ['warning: Ignoring nested directory: beta/nested']);
});

test('--file targets another file and leaves AGENTS.md alone', () => {
  const r = run(['add', 'beta', '--file', 'CLAUDE.md']);
  assert.equal(r.code, 0);
  assert.ok(existsSync(join(r.cwd, 'CLAUDE.md')));
  assert.ok(!existsSync(join(r.cwd, 'AGENTS.md')));
  assert.deepEqual(r.out, ['Added beta/three', 'Wrote CLAUDE.md']);
});

test('unchanged content is not rewritten', () => {
  const { cwd } = run(['add', 'alpha/one']);
  assert.deepEqual(run(['add', 'alpha/one'], cwd).out, ['Already installed: alpha/one', 'No changes']);
});

test('help and no command print usage and exit 0', () => {
  for (const argv of [[], ['help'], ['--help']]) {
    const r = run(argv);
    assert.equal(r.code, 0);
    assert.match(r.out.join('\n'), /^Usage: anti-slop <list\|add\|remove\|update>/);
  }
});

test('errors exit 1 and write nothing', () => {
  const r = run(['add', 'nope']);
  assert.equal(r.code, 1);
  assert.ok(r.err.includes('error: Unknown rule or category: nope. Run "anti-slop list" to see what is available.'));
  assert.ok(!existsSync(join(r.cwd, 'AGENTS.md')));
  const empty = run(['add']);
  assert.equal(empty.code, 1);
  assert.ok(empty.err.includes('error: nothing to add; give rule ids, categories or --all'));
  assert.equal(run(['frobnicate']).code, 1);
  assert.equal(run(['add', 'alpha', '--bogus']).code, 1);
  const bad = run(['list']);
  writeFileSync(join(bad.cwd, 'AGENTS.md'), '<!-- anti-slop:end -->\n');
  const m = run(['add', 'alpha/one'], bad.cwd);
  assert.equal(m.code, 1);
  assert.ok(m.err.includes('error: Malformed anti-slop block in AGENTS.md: end marker without start marker'));
  assert.equal(readFileSync(join(bad.cwd, 'AGENTS.md'), 'utf8'), '<!-- anti-slop:end -->\n');
});

test('remove --all uninstalls everything; remove without targets is an error', () => {
  const { cwd } = run(['add', '--all']);
  const none = run(['remove'], cwd);
  assert.equal(none.code, 1);
  assert.ok(none.err.includes('error: nothing to remove; give rule ids, categories or --all'));
  const all = run(['remove', '--all'], cwd);
  assert.equal(all.code, 0);
  assert.deepEqual(all.out, ['Removed alpha/one', 'Removed alpha/two', 'Removed beta/three', 'Wrote AGENTS.md']);
  assert.equal(readFileSync(join(cwd, 'AGENTS.md'), 'utf8'), '');
});

test('Claude Code hint appears only when CLAUDE.md lacks @AGENTS.md', () => {
  const HINT = 'Hint: CLAUDE.md exists here, so Claude Code does not read AGENTS.md. Add a line "@AGENTS.md" to CLAUDE.md, or install with --file CLAUDE.md.';
  const a = run(['list']);
  writeFileSync(join(a.cwd, 'CLAUDE.md'), '# Notes\n');
  assert.ok(run(['add', 'alpha/one'], a.cwd).out.includes(HINT));
  writeFileSync(join(a.cwd, 'CLAUDE.md'), '# Notes\n@AGENTS.md\n');
  assert.ok(!run(['update'], a.cwd).out.includes(HINT));
});

test('list marks installed rules for the target file', () => {
  const { cwd } = run(['add', 'alpha/one']);
  assert.ok(run(['list'], cwd).out.join('\n').includes('  [x] alpha/one  Rule one'));
});

test('bin/anti-slop.mjs runs as a process', () => {
  const bin = fileURLToPath(new URL('../bin/anti-slop.mjs', import.meta.url));
  const p = spawnSync(process.execPath, [bin, 'list'], { env: { ...process.env, ANTI_SLOP_RULES_DIR: RULES }, encoding: 'utf8' });
  assert.equal(p.status, 0);
  assert.match(p.stdout, /Alpha rules \(alpha\)/);
});

test('update and list reject rule ids or categories', () => {
  for (const command of ['update', 'list']) {
    const r = run([command, 'alpha']);
    assert.equal(r.code, 1);
    assert.ok(r.err.includes(`error: ${command} takes no rule ids or categories`));
  }
});

test('a failed write prints no per-rule messages', () => {
  const r = run(['add', 'alpha/one', '--file', join('missing-dir', 'X.md')]);
  assert.equal(r.code, 1);
  assert.deepEqual(r.out, []);
  assert.match(r.err.join('\n'), /^error: ENOENT/m);
});
