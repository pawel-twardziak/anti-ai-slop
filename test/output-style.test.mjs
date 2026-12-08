import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { main } from '../lib/cli.mjs';
import { previousOutputStyle, installedIds, renderBlock } from '../lib/block.mjs';
import { loadCatalog } from '../lib/catalog.mjs';
import { FRONTMATTER } from '../lib/style-file.mjs';

const RULES = fileURLToPath(new URL('./fixtures/rules/', import.meta.url));
const catalog = loadCatalog(RULES);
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
  assert.ok(
    n.out.includes(
      'Hint: Claude Code is not using the "Anti-slop" output style. Enable it in .claude/settings.json? To enable it by hand, set "outputStyle": "Anti-slop" in .claude/settings.json.',
    ),
  );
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
  assert.ok(r.err.includes('warning: .claude/settings.local.json sets outputStyle to "Concise", which overrides .claude/settings.json. To use "Anti-slop" in this project, remove outputStyle from .claude/settings.local.json or set it to "Anti-slop".'));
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

test('remove --all restores the recorded style and deletes the file', async () => {
  const cwd = tmp();
  put(cwd, '.claude/settings.json', '{\n  "outputStyle": "Concise"\n}\n');
  await run(['add', 'alpha/one', '--output-style', 'project', '--yes'], { cwd });
  const r = await run(['remove', '--all', '--output-style', 'project'], { cwd });
  assert.equal(r.code, 0);
  assert.deepEqual(r.asked, []);
  assert.ok(!existsSync(join(cwd, STYLE)));
  assert.equal(read(cwd, '.claude/settings.json'), '{\n  "outputStyle": "Concise"\n}\n');
  assert.deepEqual(r.out, ['Removed alpha/one', 'Deleted .claude/output-styles/anti-slop.md', 'Wrote .claude/settings.json']);
});

test('remove deletes the key when nothing was recorded', async () => {
  const cwd = tmp();
  await run(['add', 'alpha/one', '--output-style', 'project', '--yes'], { cwd });
  const r = await run(['remove', '--all', '--output-style', 'project'], { cwd });
  assert.equal(r.code, 0);
  assert.deepEqual(r.asked, []);
  assert.equal(read(cwd, '.claude/settings.json'), '{}\n');
  assert.ok(!existsSync(join(cwd, STYLE)));
});

test('remove leaves a style the user changed since', async () => {
  const cwd = tmp();
  await run(['add', 'alpha/one', '--output-style', 'project', '--yes'], { cwd });
  put(cwd, '.claude/settings.json', '{"outputStyle":"Learning"}');
  const r = await run(['remove', '--all', '--output-style', 'project'], { cwd });
  assert.equal(r.code, 0);
  assert.deepEqual(r.asked, []);
  assert.equal(read(cwd, '.claude/settings.json'), '{"outputStyle":"Learning"}');
  assert.ok(!existsSync(join(cwd, STYLE)));
  assert.ok(!r.out.includes('Wrote .claude/settings.json'));
});

test('remove of some rules keeps settings', async () => {
  const cwd = tmp();
  await run(['add', 'alpha', '--output-style', 'project', '--yes'], { cwd });
  const before = read(cwd, '.claude/settings.json');
  const r = await run(['remove', 'alpha/one', '--output-style', 'project'], { cwd });
  assert.equal(r.code, 0);
  assert.deepEqual(r.asked, []);
  assert.equal(read(cwd, '.claude/settings.json'), before);
  assert.equal(JSON.parse(before).outputStyle, 'Anti-slop');
  assert.ok(existsSync(join(cwd, STYLE)));
  assert.ok(!installedIds(read(cwd, STYLE)).includes('alpha/one'));
  assert.ok(installedIds(read(cwd, STYLE)).length > 0);
});

test('user text outside the block keeps the file', async () => {
  const cwd = tmp();
  await run(['add', 'alpha/one', '--output-style', 'project', '--yes'], { cwd });
  put(cwd, STYLE, read(cwd, STYLE) + 'my note\n');
  const r = await run(['remove', '--all', '--output-style', 'project'], { cwd });
  assert.equal(r.code, 0);
  const style = read(cwd, STYLE);
  assert.match(style, /my note/);
  assert.ok(!style.includes('anti-slop:start') && installedIds(style).length === 0);
  assert.ok(!r.out.some((l) => l.startsWith('Deleted')));
  assert.ok(r.out.includes('Wrote .claude/output-styles/anti-slop.md'));
  assert.equal(JSON.parse(read(cwd, '.claude/settings.json')).outputStyle, undefined);
});

test('remove without a style file changes nothing', async () => {
  const r = await run(['remove', '--all', '--output-style', 'project']);
  assert.equal(r.code, 0);
  assert.deepEqual(r.out, ['No anti-slop block found']);
  assert.deepEqual(r.asked, []);
  assert.ok(!existsSync(join(r.cwd, '.claude')));
});

test('remove of the last rule with invalid write-layer settings stops and writes nothing', async () => {
  const cwd = tmp();
  put(cwd, '.claude/settings.json', '{"outputStyle":"Concise"}');
  await run(['add', 'alpha/one', '--output-style', 'project', '--yes'], { cwd });
  const before = read(cwd, STYLE);
  put(cwd, '.claude/settings.json', '{');
  const r = await run(['remove', '--all', '--output-style', 'project'], { cwd });
  assert.equal(r.code, 1);
  assert.deepEqual(r.err.filter((l) => l.startsWith('error: ')).length, 1);
  assert.ok(r.err.some((l) => l.startsWith('error: .claude/settings.json is not valid JSON: ')), r.err.join('\n'));
  assert.ok(!r.out.some((l) => l.startsWith('Removed') || l.startsWith('Wrote') || l.startsWith('Deleted')), r.out.join('\n'));
  assert.equal(read(cwd, STYLE), before);
  assert.equal(previousOutputStyle(before), 'Concise');
  assert.equal(read(cwd, '.claude/settings.json'), '{');
});

test('remove of some rules does not read the settings', async () => {
  const cwd = tmp();
  await run(['add', 'alpha', '--output-style', 'project', '--yes'], { cwd });
  put(cwd, '.claude/settings.json', '{');
  const r = await run(['remove', 'alpha/one', '--output-style', 'project'], { cwd });
  assert.equal(r.code, 0);
  assert.ok(!installedIds(read(cwd, STYLE)).includes('alpha/one'));
  assert.equal(read(cwd, '.claude/settings.json'), '{');
});

test('remove does not touch CLAUDE.md or AGENTS.md and ignores other layers', async () => {
  const cwd = tmp();
  await run(['add', 'alpha/one', '--output-style', 'project', '--yes'], { cwd });
  put(cwd, 'CLAUDE.md', 'keep me\n');
  put(cwd, '.claude/settings.local.json', '{');
  const r = await run(['remove', '--all', '--output-style', 'project'], { cwd });
  assert.equal(r.code, 0);
  assert.deepEqual(r.asked, []);
  assert.ok(!r.err.some((l) => l.includes('JSON')));
  assert.equal(read(cwd, 'CLAUDE.md'), 'keep me\n');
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

const Q_AGENTS = 'AGENTS.md also has anti-slop rules. Codex, Copilot, Grok and Pi read them from there. Remove them so Claude Code does not see them twice? [Y/n]';
const STYLE = '.claude/output-styles/anti-slop.md';

function seed(cwd, { claude = '# Notes\n@AGENTS.md\n\n' + renderBlock(['alpha/two'], catalog) + '\n', agents = renderBlock(['beta/three'], catalog) + '\n' } = {}) {
  if (claude !== null) put(cwd, 'CLAUDE.md', claude);
  if (agents !== null) put(cwd, 'AGENTS.md', agents);
}

test('add moves rules out of CLAUDE.md and asks about AGENTS.md', async () => {
  const cwd = tmp();
  seed(cwd);
  const r = await run(['add', 'alpha/one', '--output-style', 'project'], { cwd, answers: [true, true] });
  assert.equal(r.code, 0);
  assert.deepEqual(installedIds(read(cwd, STYLE)), ['alpha/one', 'alpha/two', 'beta/three']);
  assert.equal(read(cwd, 'CLAUDE.md'), '# Notes\n@AGENTS.md\n');
  assert.equal(r.asked[1], Q_AGENTS);
  assert.equal(read(cwd, 'AGENTS.md'), '');
  assert.ok(r.out.includes('Removed anti-slop block from CLAUDE.md'));
  assert.ok(r.out.includes('Removed anti-slop block from AGENTS.md'));
  assert.ok(r.out.includes('Added alpha/two'));
});

test('no to AGENTS.md keeps it but still copies its rules', async () => {
  const cwd = tmp();
  seed(cwd);
  const agents = read(cwd, 'AGENTS.md');
  const r = await run(['add', 'alpha/one', '--output-style', 'project'], { cwd, answers: [true, false] });
  assert.equal(read(cwd, 'AGENTS.md'), agents);
  assert.ok(installedIds(read(cwd, STYLE)).includes('beta/three'));
  assert.equal(read(cwd, 'CLAUDE.md'), '# Notes\n@AGENTS.md\n');
  assert.ok(!r.out.some((l) => l.includes('Removed anti-slop block from AGENTS.md')));
});

test('AGENTS.md question skipped when CLAUDE.md does not import it', async () => {
  const cwd = tmp();
  seed(cwd, { claude: '# Notes\n' });
  const agents = read(cwd, 'AGENTS.md');
  const r = await run(['add', 'alpha/one', '--output-style', 'project', '--yes'], { cwd });
  assert.deepEqual(r.asked, []);
  assert.equal(read(cwd, 'AGENTS.md'), agents);
  assert.ok(!r.out.some((l) => l.startsWith('Hint:')));
});

test('nothing is cleaned when the style is not active', async () => {
  const cwd = tmp();
  seed(cwd, { agents: null });
  const claude = read(cwd, 'CLAUDE.md');
  const r = await run(['add', 'alpha/one', '--output-style', 'project'], { cwd, answers: [false] });
  assert.equal(read(cwd, 'CLAUDE.md'), claude);
  assert.deepEqual(r.out.filter((l) => l.startsWith('Kept')), ['Kept anti-slop rules in CLAUDE.md: the "Anti-slop" output style is not active.']);
  assert.ok(installedIds(read(cwd, STYLE)).includes('alpha/two'));
});

const PERSONAL_ONLY =
  'Only your own settings select the "Anti-slop" output style, not .claude/settings.json, which others using this project share. Enable it in .claude/settings.json? [y/N]';

test('project add asks to enable a style that only the user settings select, and cleans nothing after no', async () => {
  const cwd = tmp();
  const homedir = tmp();
  seed(cwd);
  put(homedir, '.claude/settings.json', '{"outputStyle":"Anti-slop"}');
  const claude = read(cwd, 'CLAUDE.md');
  const agents = read(cwd, 'AGENTS.md');
  const r = await run(['add', 'alpha/one', '--output-style', 'project'], { cwd, homedir, answers: [false] });
  assert.equal(r.code, 0);
  assert.deepEqual(r.asked, [PERSONAL_ONLY]);
  assert.ok(!existsSync(join(cwd, '.claude/settings.json')));
  assert.equal(read(cwd, 'CLAUDE.md'), claude);
  assert.equal(read(cwd, 'AGENTS.md'), agents);
  assert.ok(r.out.includes('Kept anti-slop rules in CLAUDE.md, AGENTS.md: the "Anti-slop" output style is not enabled in .claude/settings.json.'));
});

test('no TTY: a style that only the user settings select gets a hint and cleans nothing', async () => {
  const cwd = tmp();
  const homedir = tmp();
  seed(cwd, { agents: null });
  put(homedir, '.claude/settings.json', '{"outputStyle":"Anti-slop"}');
  const claude = read(cwd, 'CLAUDE.md');
  const r = await run(['add', 'alpha/one', '--output-style', 'project'], { cwd, homedir, isTTY: false });
  assert.equal(r.code, 0);
  assert.ok(
    r.out.includes(
      `Hint: ${PERSONAL_ONLY.replace(' [y/N]', '')} To enable it by hand, set "outputStyle": "Anti-slop" in .claude/settings.json.`,
    ),
  );
  assert.ok(!existsSync(join(cwd, '.claude/settings.json')));
  assert.equal(read(cwd, 'CLAUDE.md'), claude);
});

test('project add enables a style that only the user settings select after yes, then cleans', async () => {
  const cwd = tmp();
  const homedir = tmp();
  seed(cwd, { agents: null });
  put(homedir, '.claude/settings.json', '{"outputStyle":"Anti-slop"}');
  const r = await run(['add', 'alpha/one', '--output-style', 'project'], { cwd, homedir, answers: [true] });
  assert.equal(r.code, 0);
  assert.deepEqual(JSON.parse(read(cwd, '.claude/settings.json')), { outputStyle: 'Anti-slop' });
  assert.equal(previousOutputStyle(read(cwd, STYLE)), null);
  assert.equal(read(cwd, 'CLAUDE.md'), '# Notes\n@AGENTS.md\n');
});

test('project add treats a style selected only in settings.local.json like a user setting', async () => {
  const cwd = tmp();
  seed(cwd, { agents: null });
  put(cwd, '.claude/settings.local.json', '{"outputStyle":"Anti-slop"}');
  const claude = read(cwd, 'CLAUDE.md');
  const no = await run(['add', 'alpha/one', '--output-style', 'project'], { cwd, answers: [false] });
  assert.deepEqual(no.asked, [PERSONAL_ONLY]);
  assert.ok(!existsSync(join(cwd, '.claude/settings.json')));
  assert.equal(read(cwd, 'CLAUDE.md'), claude);
  assert.ok(no.out.includes('Kept anti-slop rules in CLAUDE.md: the "Anti-slop" output style is not enabled in .claude/settings.json.'));

  const yes = await run(['add', 'alpha/two', '--output-style', 'project'], { cwd, answers: [true] });
  assert.equal(yes.code, 0);
  assert.deepEqual(JSON.parse(read(cwd, '.claude/settings.json')), { outputStyle: 'Anti-slop' });
  assert.equal(read(cwd, 'CLAUDE.md'), '# Notes\n@AGENTS.md\n');
});

test('project add offers a switch when settings.local.json selects the style and settings.json another', async () => {
  const cwd = tmp();
  seed(cwd, { agents: null });
  put(cwd, '.claude/settings.local.json', '{"outputStyle":"Anti-slop"}');
  put(cwd, '.claude/settings.json', '{"outputStyle":"Concise"}');
  const claude = read(cwd, 'CLAUDE.md');
  const no = await run(['add', 'alpha/one', '--output-style', 'project'], { cwd, answers: [false] });
  assert.deepEqual(no.asked, ['outputStyle is "Concise" in .claude/settings.json. Switch to "Anti-slop"? [y/N]']);
  assert.equal(read(cwd, 'CLAUDE.md'), claude);
  assert.ok(no.out.includes('Kept anti-slop rules in CLAUDE.md: the "Anti-slop" output style is not enabled in .claude/settings.json.'));

  await run(['add', 'alpha/two', '--output-style', 'project'], { cwd, answers: [true] });
  assert.equal(JSON.parse(read(cwd, '.claude/settings.json')).outputStyle, 'Anti-slop');
  assert.equal(previousOutputStyle(read(cwd, STYLE)), 'Concise');
});

test('project add cleans nothing when settings.local.json overrides the style in settings.json', async () => {
  const cwd = tmp();
  seed(cwd, { agents: null });
  put(cwd, '.claude/settings.local.json', '{"outputStyle":"Concise"}');
  put(cwd, '.claude/settings.json', '{"outputStyle":"Anti-slop"}');
  const claude = read(cwd, 'CLAUDE.md');
  const r = await run(['add', 'alpha/one', '--output-style', 'project'], { cwd });
  assert.equal(r.code, 0);
  assert.deepEqual(r.asked, []);
  assert.equal(read(cwd, 'CLAUDE.md'), claude);
  assert.ok(r.out.includes('Kept anti-slop rules in CLAUDE.md: the "Anti-slop" output style is not active.'));
});

test('user add counts a style that the project settings select as active', async () => {
  const cwd = tmp();
  seed(cwd, { agents: null });
  put(cwd, '.claude/settings.json', '{"outputStyle":"Anti-slop"}');
  const r = await run(['add', 'alpha/one', '--output-style', 'user'], { cwd });
  assert.equal(r.code, 0);
  assert.deepEqual(r.asked, []);
  assert.equal(read(cwd, 'CLAUDE.md'), '# Notes\n@AGENTS.md\n');
});

test('no TTY: --yes cleans everything; without --yes nothing is enabled or cleaned', async () => {
  const withYes = tmp();
  seed(withYes);
  const y = await run(['add', 'alpha/one', '--output-style', 'project', '--yes'], { cwd: withYes, isTTY: false });
  assert.equal(read(withYes, 'CLAUDE.md'), '# Notes\n@AGENTS.md\n');
  assert.equal(read(withYes, 'AGENTS.md'), '');
  assert.deepEqual(y.asked, []);

  const without = tmp();
  seed(without);
  const claude = read(without, 'CLAUDE.md');
  const agents = read(without, 'AGENTS.md');
  const n = await run(['add', 'alpha/one', '--output-style', 'project'], { cwd: without, isTTY: false });
  assert.ok(!existsSync(join(without, '.claude/settings.json')));
  assert.equal(read(without, 'CLAUDE.md'), claude);
  assert.equal(read(without, 'AGENTS.md'), agents);
  assert.ok(n.out.includes('Kept anti-slop rules in CLAUDE.md, AGENTS.md: the "Anti-slop" output style is not active.'));
});

test('style already active, no TTY: CLAUDE.md cleaned, AGENTS.md only hinted', async () => {
  const cwd = tmp();
  seed(cwd);
  put(cwd, '.claude/settings.json', '{"outputStyle":"Anti-slop"}');
  const agents = read(cwd, 'AGENTS.md');
  const r = await run(['add', 'alpha/one', '--output-style', 'project'], { cwd, isTTY: false });
  assert.equal(read(cwd, 'CLAUDE.md'), '# Notes\n@AGENTS.md\n');
  assert.equal(read(cwd, 'AGENTS.md'), agents);
  assert.ok(r.out.some((l) => l.startsWith('Hint: AGENTS.md also has anti-slop rules.')));
  assert.deepEqual(r.asked, []);
});

test('.claude/CLAUDE.md and, for user scope, ~/.claude/CLAUDE.md are cleaned', async () => {
  const cwd = tmp();
  const homedir = tmp();
  const block = renderBlock(['alpha/two'], catalog) + '\n';
  put(cwd, '.claude/CLAUDE.md', block);
  put(homedir, '.claude/CLAUDE.md', '# Mine\n\n' + block);
  const r = await run(['add', 'alpha/one', '--output-style', 'user', '--yes'], { cwd, homedir });
  assert.equal(r.code, 0);
  assert.equal(read(cwd, '.claude/CLAUDE.md'), '');
  assert.equal(read(homedir, '.claude/CLAUDE.md'), '# Mine\n');
  assert.ok(r.out.includes('Removed anti-slop block from ~/.claude/CLAUDE.md'));
});

test('CRLF CLAUDE.md keeps its line endings', async () => {
  const cwd = tmp();
  put(cwd, 'CLAUDE.md', '# N\r\n\r\n' + renderBlock(['alpha/two'], catalog).replaceAll('\n', '\r\n') + '\r\n');
  await run(['add', 'alpha/one', '--output-style', 'project', '--yes'], { cwd });
  assert.equal(read(cwd, 'CLAUDE.md'), '# N\r\n');
});

test('a malformed block in CLAUDE.md is left alone with a warning', async () => {
  const cwd = tmp();
  put(cwd, 'CLAUDE.md', '<!-- anti-slop:end -->\n');
  const r = await run(['add', 'alpha/one', '--output-style', 'project', '--yes'], { cwd });
  assert.equal(r.code, 0);
  assert.ok(r.err.some((l) => l.startsWith('warning: Malformed anti-slop block in CLAUDE.md: ') && l.endsWith('; leaving it alone')));
  assert.equal(read(cwd, 'CLAUDE.md'), '<!-- anti-slop:end -->\n');
});

test('update also carries rules over; ids missing from the catalog are skipped', async () => {
  const cwd = tmp();
  await run(['add', 'alpha/one', '--output-style', 'project', '--yes'], { cwd });
  put(cwd, 'CLAUDE.md', renderBlock(['alpha/two'], catalog).replace('<!-- rule: alpha/two -->', '<!-- rule: alpha/two -->\n<!-- rule: gone/x -->') + '\n');
  const r = await run(['update', '--output-style', 'project'], { cwd });
  assert.deepEqual(installedIds(read(cwd, STYLE)), ['alpha/one', 'alpha/two']);
  assert.equal(read(cwd, 'CLAUDE.md'), '');
  assert.deepEqual(r.out.filter((l) => l.includes('gone/x')), ['No longer available, removed: gone/x']);
});

test('remove reports an unknown rule as an error line', async () => {
  const cwd = tmp();
  await run(['add', 'alpha/one', '--output-style', 'project', '--yes'], { cwd });
  const r = await run(['remove', 'no/such', '--output-style', 'project'], { cwd });
  assert.equal(r.code, 1);
  assert.deepEqual(r.err.filter((l) => !l.startsWith('warning:')), ['error: Unknown rule or category: no/such. Run "anti-slop list" to see what is available.']);
});

test('remove reports a malformed block as an error line', async () => {
  const cwd = tmp();
  put(cwd, STYLE, FRONTMATTER + '<!-- anti-slop:start v1 — managed by anti-slop; edits inside will be overwritten -->\nstuff\n');
  const r = await run(['remove', '--all', '--output-style', 'project'], { cwd });
  assert.equal(r.code, 1);
  assert.deepEqual(r.err.filter((l) => !l.startsWith('warning:')), ['error: Malformed anti-slop block in .claude/output-styles/anti-slop.md: start marker without end marker']);
});

test('remove writes settings first; a failed settings write keeps the style file', { skip: process.getuid?.() === 0 }, async () => {
  const cwd = tmp();
  put(cwd, '.claude/settings.json', '{"outputStyle":"Concise"}');
  await run(['add', 'alpha/one', '--output-style', 'project', '--yes'], { cwd });
  const before = read(cwd, STYLE);
  chmodSync(join(cwd, '.claude/settings.json'), 0o444);
  try {
    const r = await run(['remove', '--all', '--output-style', 'project'], { cwd });
    assert.equal(r.code, 1);
    const line = r.err.find((l) => l.startsWith('error: '));
    assert.ok(line.endsWith('. The rules were not removed; .claude/settings.json still selects "Anti-slop".'), line);
    assert.equal(read(cwd, STYLE), before);
    assert.equal(previousOutputStyle(before), 'Concise');
  } finally {
    chmodSync(join(cwd, '.claude/settings.json'), 0o644);
  }
});

test('remove restores settings for a style with a custom frontmatter name', async () => {
  const cwd = tmp();
  put(cwd, STYLE, FRONTMATTER.replace('name: Anti-slop', 'name: Mine'));
  put(cwd, '.claude/settings.json', '{"outputStyle":"Concise"}');
  await run(['add', 'alpha/one', '--output-style', 'project', '--yes'], { cwd });
  assert.equal(JSON.parse(read(cwd, '.claude/settings.json')).outputStyle, 'Mine');
  assert.equal(previousOutputStyle(read(cwd, STYLE)), 'Concise');
  const r = await run(['remove', '--all', '--output-style', 'project'], { cwd });
  assert.equal(r.code, 0);
  assert.equal(JSON.parse(read(cwd, '.claude/settings.json')).outputStyle, 'Concise');
  assert.ok(!existsSync(join(cwd, STYLE)));
});

test('user scope run from the home directory asks to switch instead of warning', async () => {
  const homedir = tmp();
  put(homedir, '.claude/settings.json', '{"outputStyle":"Concise"}');
  const r = await run(['add', 'alpha/one', '--output-style', 'user'], { cwd: homedir, homedir, answers: [true] });
  assert.equal(r.code, 0);
  assert.deepEqual(r.asked, ['outputStyle is "Concise" in ~/.claude/settings.json. Switch to "Anti-slop"? [y/N]']);
  assert.ok(!r.err.some((l) => l.includes('overrides')));
  assert.equal(JSON.parse(read(homedir, '.claude/settings.json')).outputStyle, 'Anti-slop');
  assert.equal(previousOutputStyle(read(homedir, STYLE)), 'Concise');
});

test('settings changed while the question was open are re-read before writing', async () => {
  const cwd = tmp();
  put(cwd, '.claude/settings.json', '{"outputStyle":"Concise"}');
  const confirm = async () => { put(cwd, '.claude/settings.json', '{"outputStyle":"Concise","model":"opus"}'); return true; };
  const code = await main(['add', 'alpha/one', '--output-style', 'project'], { cwd, homedir: tmp(), isTTY: true, confirm, env: { ANTI_SLOP_RULES_DIR: RULES }, stdout: () => {}, stderr: () => {} });
  assert.equal(code, 0);
  assert.deepEqual(JSON.parse(read(cwd, '.claude/settings.json')), { outputStyle: 'Anti-slop', model: 'opus' });
});

test('settings that became invalid while the question was open are not written', async () => {
  const cwd = tmp();
  const err = [];
  const confirm = async () => { put(cwd, '.claude/settings.json', '{'); return true; };
  const code = await main(['add', 'alpha/one', '--output-style', 'project'], { cwd, homedir: tmp(), isTTY: true, confirm, env: { ANTI_SLOP_RULES_DIR: RULES }, stdout: () => {}, stderr: (s) => err.push(s) });
  assert.equal(code, 1);
  assert.equal(read(cwd, '.claude/settings.json'), '{');
  assert.ok(existsSync(join(cwd, STYLE)));
  assert.ok(err.some((l) => l.startsWith('error: .claude/settings.json is not valid JSON: ') && l.endsWith('. The style is installed in .claude/output-styles/anti-slop.md but not enabled.')), err.join('\n'));
});

const LOCAL_WARNING_USER =
  'warning: .claude/settings.local.json sets outputStyle to "Concise", which overrides ~/.claude/settings.json. To use "Anti-slop" in this project, remove outputStyle from .claude/settings.local.json or set it to "Anti-slop".';

test("user scope still asks when this project overrides the user setting, and keeps this project's blocks", async () => {
  const cwd = tmp();
  const homedir = tmp();
  put(cwd, '.claude/settings.local.json', '{"outputStyle":"Concise"}');
  put(cwd, 'CLAUDE.md', renderBlock(['alpha/one'], catalog) + '\n');
  const r = await run(['add', 'alpha/one', '--output-style', 'user'], { cwd, homedir, answers: [true] });
  assert.equal(r.code, 0);
  assert.deepEqual(r.asked, [
    'Claude Code is not using the "Anti-slop" output style. Enable it in ~/.claude/settings.json? This project would still use "Concise" from .claude/settings.local.json. [y/N]',
  ]);
  assert.ok(r.err.includes(LOCAL_WARNING_USER));
  assert.deepEqual(JSON.parse(read(homedir, '.claude/settings.json')), { outputStyle: 'Anti-slop' });
  assert.equal(read(cwd, '.claude/settings.local.json'), '{"outputStyle":"Concise"}');
  assert.ok(r.out.includes('Wrote ~/.claude/settings.json'));
  assert.ok(r.out.includes('Kept anti-slop rules in CLAUDE.md: the "Anti-slop" output style is not active.'));
  assert.match(read(cwd, 'CLAUDE.md'), /<!-- rule: alpha\/one -->/);
});

test('user scope names the user setting it would switch from when this project overrides it', async () => {
  const cwd = tmp();
  const homedir = tmp();
  put(cwd, '.claude/settings.json', '{"outputStyle":"Concise"}');
  put(homedir, '.claude/settings.json', '{"outputStyle":"Terse"}');
  const r = await run(['add', 'alpha/one', '--output-style', 'user'], { cwd, homedir, answers: [true] });
  assert.deepEqual(r.asked, [
    'outputStyle is "Terse" in ~/.claude/settings.json. Switch to "Anti-slop"? This project would still use "Concise" from .claude/settings.json. [y/N]',
  ]);
  assert.equal(JSON.parse(read(homedir, '.claude/settings.json')).outputStyle, 'Anti-slop');
  assert.equal(previousOutputStyle(read(homedir, STYLE)), 'Terse');
});

test('user scope does not ask when the user setting already names the style but this project overrides it', async () => {
  const cwd = tmp();
  const homedir = tmp();
  put(cwd, '.claude/settings.local.json', '{"outputStyle":"Concise"}');
  put(homedir, '.claude/settings.json', '{"outputStyle":"Anti-slop"}');
  const r = await run(['add', 'alpha/one', '--output-style', 'user'], { cwd, homedir });
  assert.equal(r.code, 0);
  assert.deepEqual(r.asked, []);
  assert.ok(r.err.includes(LOCAL_WARNING_USER));
});

test('user scope without a terminal prints the overridden question as a hint', async () => {
  const cwd = tmp();
  const homedir = tmp();
  put(cwd, '.claude/settings.local.json', '{"outputStyle":"Concise"}');
  const r = await run(['add', 'alpha/one', '--output-style', 'user'], { cwd, homedir, isTTY: false });
  assert.deepEqual(r.asked, []);
  assert.ok(!existsSync(join(homedir, '.claude/settings.json')));
  assert.ok(r.out.some((l) => l.startsWith('Hint: Claude Code is not using the "Anti-slop" output style. Enable it in ~/.claude/settings.json? This project would still use "Concise"')));
});

const COPILOT = '.github/copilot-instructions.md';
const USER_COPILOT = '.copilot/copilot-instructions.md';
const qAgentsCopilot = (label) =>
  `AGENTS.md also has anti-slop rules. Codex, Grok and Pi read them from there; Copilot has its own in ${label}. Remove them so Claude Code does not see them twice? [Y/n]`;

test('rules from removed blocks go to the set-up Copilot file', async () => {
  const cwd = tmp();
  put(cwd, COPILOT, renderBlock(['alpha/one'], catalog) + '\n');
  seed(cwd);
  const r = await run(['add', 'alpha/one', '--output-style', 'project'], { cwd, answers: [true, true] });
  assert.equal(r.code, 0);
  assert.deepEqual(installedIds(read(cwd, COPILOT)), ['alpha/one', 'alpha/two', 'beta/three']);
  assert.ok(r.out.includes('Added alpha/two to .github/copilot-instructions.md'));
  assert.ok(r.out.includes('Added beta/three to .github/copilot-instructions.md'));
  assert.equal(r.asked[1], qAgentsCopilot('.github/copilot-instructions.md'));
  assert.equal(read(cwd, 'CLAUDE.md'), '# Notes\n@AGENTS.md\n');
  assert.equal(read(cwd, 'AGENTS.md'), '');
});

test('no to AGENTS.md carries nothing from it', async () => {
  const cwd = tmp();
  put(cwd, COPILOT, renderBlock(['alpha/one'], catalog) + '\n');
  seed(cwd);
  const r = await run(['add', 'alpha/one', '--output-style', 'project'], { cwd, answers: [true, false] });
  assert.equal(r.code, 0);
  assert.deepEqual(installedIds(read(cwd, COPILOT)), ['alpha/one', 'alpha/two']);
  assert.ok(!r.out.some((l) => l.startsWith('Added beta/three to ')));
});

test('project Copilot file preferred over the user file', async () => {
  const cwd = tmp();
  const homedir = tmp();
  put(cwd, COPILOT, renderBlock(['alpha/one'], catalog) + '\n');
  put(homedir, USER_COPILOT, renderBlock(['alpha/one'], catalog) + '\n');
  seed(cwd);
  const r = await run(['add', 'alpha/one', '--output-style', 'project'], { cwd, homedir, answers: [true, true] });
  assert.equal(r.code, 0);
  assert.deepEqual(installedIds(read(cwd, COPILOT)), ['alpha/one', 'alpha/two', 'beta/three']);
  assert.deepEqual(installedIds(read(homedir, USER_COPILOT)), ['alpha/one']);
  assert.equal(r.asked[1], qAgentsCopilot('.github/copilot-instructions.md'));
});

test('only the user Copilot file set up: rules go there and the question names it', async () => {
  const cwd = tmp();
  const homedir = tmp();
  put(homedir, USER_COPILOT, renderBlock(['alpha/one'], catalog) + '\n');
  seed(cwd);
  const r = await run(['add', 'alpha/one', '--output-style', 'project'], { cwd, homedir, answers: [true, true] });
  assert.equal(r.code, 0);
  assert.deepEqual(installedIds(read(homedir, USER_COPILOT)), ['alpha/one', 'alpha/two', 'beta/three']);
  assert.ok(r.out.includes('Added alpha/two to ~/.copilot/copilot-instructions.md'));
  assert.equal(r.asked[1], qAgentsCopilot('~/.copilot/copilot-instructions.md'));
  assert.ok(!existsSync(join(cwd, COPILOT)));
});

test('rules a set-up Copilot file already holds are not added again', async () => {
  const cwd = tmp();
  const homedir = tmp();
  put(cwd, COPILOT, renderBlock(['alpha/one'], catalog) + '\n');
  put(homedir, USER_COPILOT, renderBlock(['alpha/two'], catalog) + '\n');
  seed(cwd);
  const r = await run(['add', 'alpha/one', '--output-style', 'project', '--yes'], { cwd, homedir });
  assert.equal(r.code, 0);
  assert.deepEqual(installedIds(read(cwd, COPILOT)), ['alpha/one', 'beta/three']);
  assert.ok(!r.out.some((l) => l.startsWith('Added alpha/two to ')));
});

test('no Copilot file is created when none is set up', async () => {
  const cwd = tmp();
  const homedir = tmp();
  seed(cwd);
  const r = await run(['add', 'alpha/one', '--output-style', 'project'], { cwd, homedir, answers: [true, true] });
  assert.equal(r.code, 0);
  assert.equal(r.asked[1], Q_AGENTS);
  assert.ok(!existsSync(join(cwd, COPILOT)));
  assert.ok(!existsSync(join(homedir, USER_COPILOT)));
  assert.ok(!r.out.some((l) => / to .*copilot-instructions\.md$/.test(l)));
});

test('user CLAUDE.md is not carried to Copilot', async () => {
  const cwd = tmp();
  const homedir = tmp();
  put(homedir, USER_COPILOT, renderBlock(['alpha/one'], catalog) + '\n');
  put(homedir, '.claude/CLAUDE.md', '# Mine\n\n' + renderBlock(['alpha/two'], catalog) + '\n');
  const r = await run(['add', 'alpha/one', '--output-style', 'user', '--yes'], { cwd, homedir });
  assert.equal(r.code, 0);
  assert.deepEqual(installedIds(read(homedir, USER_COPILOT)), ['alpha/one']);
  assert.equal(read(homedir, '.claude/CLAUDE.md'), '# Mine\n');
  assert.ok(r.out.includes('Removed anti-slop block from ~/.claude/CLAUDE.md'));
});

test('malformed Copilot block is not set up', async () => {
  const cwd = tmp();
  put(cwd, COPILOT, '<!-- anti-slop:end -->\n');
  seed(cwd);
  const r = await run(['add', 'alpha/one', '--output-style', 'project'], { cwd, answers: [true, true] });
  assert.equal(r.code, 0);
  assert.ok(r.err.some((l) => l.startsWith('warning: Malformed anti-slop block in .github/copilot-instructions.md: ') && l.endsWith('; leaving it alone')), r.err.join('\n'));
  assert.equal(r.asked[1], Q_AGENTS);
  assert.equal(read(cwd, COPILOT), '<!-- anti-slop:end -->\n');
});

test('a failed Copilot write keeps the block', async () => {
  const cwd = tmp();
  put(cwd, COPILOT, renderBlock(['alpha/one'], catalog) + '\n');
  seed(cwd, { agents: null });
  const claude = read(cwd, 'CLAUDE.md');
  const err = [];
  let first = true;
  // On the first question the Copilot file is replaced by a directory, so writing it later fails.
  const confirm = async () => {
    if (first) {
      first = false;
      rmSync(join(cwd, COPILOT));
      mkdirSync(join(cwd, COPILOT));
    }
    return true;
  };
  const code = await main(['add', 'alpha/one', '--output-style', 'project'], { cwd, homedir: tmp(), isTTY: true, confirm, env: { ANTI_SLOP_RULES_DIR: RULES }, stdout: () => {}, stderr: (s) => err.push(s) });
  assert.equal(code, 1);
  assert.equal(read(cwd, 'CLAUDE.md'), claude);
  assert.ok(err.some((l) => l.startsWith('error: ') && l.endsWith('The anti-slop block in CLAUDE.md was not removed.')), err.join('\n'));
});

const PI = '.pi/APPEND_SYSTEM.md';
const USER_PI = '.pi/agent/APPEND_SYSTEM.md';

test('rules from removed blocks go to the set-up Pi file', async () => {
  const cwd = tmp();
  put(cwd, PI, renderBlock(['alpha/one'], catalog) + '\n');
  seed(cwd);
  const r = await run(['add', 'alpha/one', '--output-style', 'project'], { cwd, answers: [true, true] });
  assert.equal(r.code, 0);
  assert.deepEqual(installedIds(read(cwd, PI)), ['alpha/one', 'beta/three']);
  assert.ok(r.out.includes('Added beta/three to .pi/APPEND_SYSTEM.md'));
  assert.ok(!r.out.some((l) => l.startsWith('Added alpha/two to .pi/')));
  assert.equal(r.asked[1], 'AGENTS.md also has anti-slop rules. Codex, Copilot and Grok read them from there; Pi has its own in .pi/APPEND_SYSTEM.md. Remove them so Claude Code does not see them twice? [Y/n]');
  assert.equal(read(cwd, 'AGENTS.md'), '');
});

test('a project Pi file without a block hides the user file', async () => {
  const cwd = tmp();
  const homedir = tmp();
  put(cwd, PI, '# Team\n');
  put(homedir, USER_PI, renderBlock(['alpha/one'], catalog) + '\n');
  seed(cwd);
  const r = await run(['add', 'alpha/one', '--output-style', 'project'], { cwd, homedir, answers: [true, true] });
  assert.equal(r.code, 0);
  assert.deepEqual(installedIds(read(homedir, USER_PI)), ['alpha/one']);
  assert.equal(read(cwd, PI), '# Team\n');
  assert.ok(!r.out.some((l) => l.startsWith('Added ') && l.includes(' to ') && l.includes('APPEND_SYSTEM.md')));
  assert.equal(r.asked[1], Q_AGENTS);
});

test('a .pi directory without APPEND_SYSTEM.md uses the user file', async () => {
  const cwd = tmp();
  const homedir = tmp();
  put(cwd, '.pi/settings.json', '{}');
  put(homedir, USER_PI, renderBlock(['alpha/one'], catalog) + '\n');
  seed(cwd);
  const r = await run(['add', 'alpha/one', '--output-style', 'project'], { cwd, homedir, answers: [true, true] });
  assert.equal(r.code, 0);
  assert.deepEqual(installedIds(read(homedir, USER_PI)), ['alpha/one', 'beta/three']);
  assert.ok(!existsSync(join(cwd, PI)));
  assert.ok(r.asked[1].includes('Pi has its own in ~/.pi/agent/APPEND_SYSTEM.md'));
});

test('a failed Pi write keeps the block', async () => {
  const cwd = tmp();
  put(cwd, PI, renderBlock(['alpha/one'], catalog) + '\n');
  seed(cwd, { claude: null });
  const agents = read(cwd, 'AGENTS.md');
  const err = [];
  let first = true;
  // On the first question the Pi file is replaced by a directory, so writing it later fails.
  const confirm = async () => {
    if (first) {
      first = false;
      rmSync(join(cwd, PI));
      mkdirSync(join(cwd, PI));
    }
    return true;
  };
  const code = await main(['add', 'alpha/one', '--output-style', 'project'], { cwd, homedir: tmp(), isTTY: true, confirm, env: { ANTI_SLOP_RULES_DIR: RULES }, stdout: () => {}, stderr: (s) => err.push(s) });
  assert.equal(code, 1);
  assert.equal(read(cwd, 'AGENTS.md'), agents);
  assert.ok(err.some((l) => l.startsWith('error: ') && l.endsWith('The anti-slop block in AGENTS.md was not removed.')), err.join('\n'));
});

test('AGENTS.override.md: the removed block is not carried into the Pi file', async () => {
  const cwd = tmp();
  put(cwd, 'AGENTS.override.md', '# Override\n');
  put(cwd, PI, renderBlock(['alpha/one'], catalog) + '\n');
  seed(cwd);
  const r = await run(['add', 'alpha/one', '--agent', 'claude'], { cwd, answers: [true, true] });
  assert.equal(r.code, 0);
  assert.equal(read(cwd, 'AGENTS.md'), '');
  assert.deepEqual(installedIds(read(cwd, PI)), ['alpha/one']);
  assert.ok(!r.out.some((l) => l.includes('to .pi/APPEND_SYSTEM.md')));
});
