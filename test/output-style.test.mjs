import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { main } from '../lib/cli.mjs';
import { previousOutputStyle } from '../lib/block.mjs';
import { FRONTMATTER } from '../lib/style-file.mjs';

const RULES = fileURLToPath(new URL('./fixtures/rules/', import.meta.url));
const tmp = () => mkdtempSync(join(tmpdir(), 'anti-slop-os-'));

async function run(argv, { cwd = tmp(), homedir = tmp(), answers = [], isTTY = true } = {}) {
  const out = [], err = [], asked = [];
  const confirm = async (q, def) => { asked.push(q); return answers.length ? answers.shift() : def; };
  const code = await main(argv, { cwd, homedir, isTTY, confirm, env: { ANTI_SLOP_RULES_DIR: RULES }, stdout: (s) => out.push(s), stderr: (s) => err.push(s) });
  return { code, out, err, asked, cwd, homedir };
}
const put = (root, rel, text) => {
  const p = join(root, ...rel.split('/'));
  mkdirSync(join(p, '..'), { recursive: true });
  writeFileSync(p, text);
};
const read = (root, rel) => readFileSync(join(root, ...rel.split('/')), 'utf8');

test('project add creates the style and enables it after yes', async () => {
  const r = await run(['add', 'alpha/one', '--output-style', 'project'], { answers: [true] });
  assert.equal(r.code, 0);
  assert.deepEqual(r.asked, ['Claude Code is not using the "Anti-slop" output style. Enable it in .claude/settings.json? [y/N]']);
  const style = read(r.cwd, '.claude/output-styles/anti-slop.md');
  assert.ok(style.startsWith(FRONTMATTER));
  assert.match(style, /<!-- rule: alpha\/one -->/);
  assert.equal(previousOutputStyle(style), null);
  assert.deepEqual(JSON.parse(read(r.cwd, '.claude/settings.json')), { outputStyle: 'Anti-slop' });
  assert.deepEqual(r.out, ['Added alpha/one', 'Wrote .claude/output-styles/anti-slop.md', 'Wrote .claude/settings.json']);
});

test('switching records the previous style; no leaves settings alone', async () => {
  const cwd = tmp();
  put(cwd, '.claude/settings.json', '{"outputStyle":"Concise"}');
  const no = await run(['add', 'alpha/one', '--output-style', 'project'], { cwd, answers: [false] });
  assert.deepEqual(no.asked, ['outputStyle is "Concise" in .claude/settings.json. Switch to "Anti-slop"? [y/N]']);
  assert.equal(read(cwd, '.claude/settings.json'), '{"outputStyle":"Concise"}');
  assert.equal(previousOutputStyle(read(cwd, '.claude/output-styles/anti-slop.md')), null);
  await run(['add', 'alpha/two', '--output-style', 'project'], { cwd, answers: [true] });
  assert.equal(previousOutputStyle(read(cwd, '.claude/output-styles/anti-slop.md')), 'Concise');
  assert.equal(JSON.parse(read(cwd, '.claude/settings.json')).outputStyle, 'Anti-slop');
});

test('--yes skips the question; no TTY prints a hint and changes nothing', async () => {
  const y = await run(['add', 'alpha/one', '--output-style', 'project', '--yes']);
  assert.deepEqual(y.asked, []);
  assert.ok(existsSync(join(y.cwd, '.claude/settings.json')));
  const n = await run(['add', 'alpha/one', '--output-style', 'project'], { isTTY: false });
  assert.deepEqual(n.asked, []);
  assert.ok(!existsSync(join(n.cwd, '.claude/settings.json')));
  assert.ok(existsSync(join(n.cwd, '.claude/output-styles/anti-slop.md')));
  assert.ok(n.out.some((l) => l.startsWith('Hint: Claude Code is not using the "Anti-slop" output style.') && l.includes('/config')));
});

test('second add asks nothing', async () => {
  const first = await run(['add', 'alpha/one', '--output-style', 'project', '--yes']);
  const again = await run(['add', 'alpha/one', '--output-style', 'project'], { cwd: first.cwd });
  assert.deepEqual(again.asked, []);
  assert.deepEqual(again.out, ['Already installed: alpha/one', 'No changes']);
  assert.equal(previousOutputStyle(read(first.cwd, '.claude/output-styles/anti-slop.md')), null);
});

test('settings.local.json override warns instead of asking', async () => {
  const cwd = tmp();
  put(cwd, '.claude/settings.local.json', '{"outputStyle":"Concise"}');
  const r = await run(['add', 'alpha/one', '--output-style', 'project'], { cwd });
  assert.equal(r.code, 0);
  assert.deepEqual(r.asked, []);
  assert.ok(r.err.includes('warning: .claude/settings.local.json sets outputStyle to "Concise", which overrides .claude/settings.json'));
  assert.ok(!existsSync(join(cwd, '.claude/settings.json')));
  assert.ok(existsSync(join(cwd, '.claude/output-styles/anti-slop.md')));
});

test('user-level value is asked about but not recorded', async () => {
  const homedir = tmp();
  put(homedir, '.claude/settings.json', '{"outputStyle":"Concise"}');
  const r = await run(['add', 'alpha/one', '--output-style', 'project'], { homedir, answers: [true] });
  assert.deepEqual(r.asked, ['outputStyle is "Concise" in ~/.claude/settings.json. Switch to "Anti-slop"? [y/N]']);
  assert.equal(previousOutputStyle(read(r.cwd, '.claude/output-styles/anti-slop.md')), null);
  assert.deepEqual(JSON.parse(read(r.cwd, '.claude/settings.json')), { outputStyle: 'Anti-slop' });
  assert.equal(JSON.parse(read(homedir, '.claude/settings.json')).outputStyle, 'Concise');
});

test('user scope writes under homedir', async () => {
  const r = await run(['add', 'alpha/one', '--output-style', 'user', '--yes']);
  assert.equal(r.code, 0);
  assert.ok(existsSync(join(r.homedir, '.claude/output-styles/anti-slop.md')));
  assert.deepEqual(JSON.parse(read(r.homedir, '.claude/settings.json')), { outputStyle: 'Anti-slop' });
  assert.ok(r.out.includes('Wrote ~/.claude/output-styles/anti-slop.md'));
  assert.ok(r.out.includes('Wrote ~/.claude/settings.json'));
  assert.ok(!existsSync(join(r.cwd, '.claude')));
});

test('invalid JSON in the write layer stops everything; elsewhere it warns', async () => {
  const cwd = tmp();
  put(cwd, '.claude/settings.json', '{');
  const bad = await run(['add', 'alpha/one', '--output-style', 'project', '--yes'], { cwd });
  assert.equal(bad.code, 1);
  assert.ok(bad.err.some((l) => l.startsWith('error: .claude/settings.json is not valid JSON: ')));
  assert.ok(!existsSync(join(cwd, '.claude/output-styles')));
  assert.equal(read(cwd, '.claude/settings.json'), '{');

  const homedir = tmp();
  put(homedir, '.claude/settings.json', '{');
  const ok = await run(['add', 'alpha/one', '--output-style', 'project', '--yes'], { homedir });
  assert.equal(ok.code, 0);
  assert.ok(ok.err.includes('warning: ~/.claude/settings.json is not valid JSON; ignoring it'));
  assert.deepEqual(JSON.parse(read(ok.cwd, '.claude/settings.json')), { outputStyle: 'Anti-slop' });
});

test('custom frontmatter name and missing keep-coding-instructions', async () => {
  const cwd = tmp();
  put(cwd, '.claude/output-styles/anti-slop.md', '---\nname: Mine\n---\n');
  const r = await run(['add', 'alpha/one', '--output-style', 'project', '--yes'], { cwd });
  assert.equal(r.code, 0);
  assert.deepEqual(JSON.parse(read(cwd, '.claude/settings.json')), { outputStyle: 'Mine' });
  assert.ok(r.err.includes('warning: .claude/output-styles/anti-slop.md has no "keep-coding-instructions: true"; Claude Code will drop its coding instructions'));
  assert.ok(read(cwd, '.claude/output-styles/anti-slop.md').startsWith('---\nname: Mine\n---\n'));
});

test('update without a style block does nothing; list reads the style file', async () => {
  const u = await run(['update', '--output-style', 'project']);
  assert.equal(u.code, 0);
  assert.deepEqual(u.out, ['No anti-slop block found']);
  assert.deepEqual(u.asked, []);
  assert.ok(!existsSync(join(u.cwd, '.claude')));
  const a = await run(['add', 'alpha/one', '--output-style', 'project', '--yes']);
  const l = await run(['list', '--output-style', 'project'], { cwd: a.cwd });
  assert.equal(l.code, 0);
  assert.match(l.out.join('\n'), /\[x\] alpha\/one/);
  assert.match(l.out.join('\n'), /\[ \] alpha\/two/);
});

test('update on an existing style re-renders and keeps the previous-style line', async () => {
  const cwd = tmp();
  put(cwd, '.claude/settings.json', '{"outputStyle":"Concise"}');
  await run(['add', 'alpha/one', '--output-style', 'project', '--yes'], { cwd });
  const r = await run(['update', '--output-style', 'project'], { cwd });
  assert.equal(r.code, 0);
  assert.deepEqual(r.asked, []);
  assert.equal(previousOutputStyle(read(cwd, '.claude/output-styles/anti-slop.md')), 'Concise');
});

test('a failed settings write reports the style as installed but not enabled', async () => {
  const cwd = tmp();
  const err = [];
  // The answer arrives after the settings file was read; a directory in its place makes the write fail.
  const confirm = async () => { mkdirSync(join(cwd, '.claude/settings.json'), { recursive: true }); return true; };
  const code = await main(['add', 'alpha/one', '--output-style', 'project'], { cwd, homedir: tmp(), isTTY: true, confirm, env: { ANTI_SLOP_RULES_DIR: RULES }, stdout: () => {}, stderr: (s) => err.push(s) });
  assert.equal(code, 1);
  assert.ok(existsSync(join(cwd, '.claude/output-styles/anti-slop.md')));
  assert.ok(err.some((l) => l.startsWith('error: ') && l.endsWith('The style is installed in .claude/output-styles/anti-slop.md but not enabled.')));
});

test('remove --output-style is not implemented yet', async () => {
  const r = await run(['remove', 'alpha/one', '--output-style', 'project']);
  assert.equal(r.code, 1);
  assert.deepEqual(r.err, ['error: remove --output-style is not implemented yet']);
});

test('a stale previous-style line is cleared when the write layer has no outputStyle', async () => {
  const cwd = tmp();
  put(cwd, '.claude/settings.json', '{"outputStyle":"Concise"}');
  await run(['add', 'alpha/one', '--output-style', 'project', '--yes'], { cwd });
  assert.equal(previousOutputStyle(read(cwd, '.claude/output-styles/anti-slop.md')), 'Concise');
  rmSync(join(cwd, '.claude/settings.json'));
  await run(['add', 'alpha/two', '--output-style', 'project', '--yes'], { cwd });
  assert.equal(previousOutputStyle(read(cwd, '.claude/output-styles/anti-slop.md')), null);
});

test('list and update without a block ignore invalid settings files', async () => {
  const cwd = tmp();
  put(cwd, '.claude/settings.json', '{');
  const l = await run(['list', '--output-style', 'project'], { cwd });
  assert.equal(l.code, 0);
  const u = await run(['update', '--output-style', 'project'], { cwd });
  assert.equal(u.code, 0);
  assert.deepEqual(u.out, ['No anti-slop block found']);
});
