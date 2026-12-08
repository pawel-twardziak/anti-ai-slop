import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { main } from '../lib/cli.mjs';
import { installedIds, renderBlock } from '../lib/block.mjs';
import { loadCatalog } from '../lib/catalog.mjs';

const RULES = fileURLToPath(new URL('./fixtures/rules/', import.meta.url));
const catalog = loadCatalog(RULES);
const block = (ids) => renderBlock(ids, catalog);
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

const Q_SHORT = 'AGENTS.md also has anti-slop rules. Codex, Grok and Pi read them from there. Remove them so Copilot does not see them twice? [y/N]';
const Q_CLAUSE = 'AGENTS.md also has anti-slop rules. Codex, Grok and Pi read them from there, and so does Claude Code in this project. Remove them so Copilot does not see them twice? [y/N]';
const NOTE_CLAUDE = 'Note: CLAUDE.md also has anti-slop rules. Copilot CLI reads both files and will see them twice; installing for Claude Code (--agent claude) moves them out of CLAUDE.md.';
const NOTE_AGENTS = 'Note: AGENTS.md also has anti-slop rules, so Copilot will see them twice.';
const COPILOT = '.github/copilot-instructions.md';

function seed(cwd, { claude = '# Notes\n\n' + block(['alpha/two']) + '\n', agents = block(['beta/three']) + '\n' } = {}) {
  if (claude !== null) put(cwd, 'CLAUDE.md', claude);
  if (agents !== null) put(cwd, 'AGENTS.md', agents);
}

test('carries rules from AGENTS.md and CLAUDE.md', async () => {
  const cwd = tmp();
  seed(cwd);
  const claude = read(cwd, 'CLAUDE.md');
  const r = await run(['add', 'alpha/one', '--agent', 'copilot'], { cwd, answers: [false] });
  assert.equal(r.code, 0);
  assert.deepEqual(installedIds(read(cwd, COPILOT)), ['alpha/one', 'alpha/two', 'beta/three']);
  assert.equal(read(cwd, 'CLAUDE.md'), claude);
  assert.ok(r.out.includes(NOTE_CLAUDE));
  assert.ok(r.out.includes(NOTE_AGENTS));
  assert.ok(r.out.includes('Added alpha/two'));
});

test('AGENTS.md question, yes removes the block', async () => {
  const cwd = tmp();
  seed(cwd, { claude: null });
  const r = await run(['add', 'alpha/one', '--agent', 'copilot'], { cwd, answers: [true] });
  assert.equal(r.asked[0], Q_CLAUSE);
  assert.equal(read(cwd, 'AGENTS.md'), '');
  assert.ok(r.out.includes('Removed anti-slop block from AGENTS.md'));
  assert.ok(!r.out.includes(NOTE_AGENTS));
  assert.deepEqual(installedIds(read(cwd, COPILOT)), ['alpha/one', 'beta/three']);
});

test('question without the Claude Code clause', async () => {
  const cwd = tmp();
  seed(cwd, { claude: '# Notes\n' });
  const r = await run(['add', 'alpha/one', '--agent', 'copilot'], { cwd });
  assert.equal(r.asked[0], Q_SHORT);
  assert.ok(r.out.includes(NOTE_AGENTS));
  assert.ok(!r.out.includes(NOTE_CLAUDE));
});

test('CLAUDE.md that imports AGENTS.md gets the clause question', async () => {
  const cwd = tmp();
  seed(cwd, { claude: '# Notes\n@AGENTS.md\n' });
  const r = await run(['add', 'alpha/one', '--agent', 'copilot'], { cwd });
  assert.equal(r.asked[0], Q_CLAUSE);
});

test('--yes removes without asking; no TTY hints and keeps', async () => {
  const yes = tmp();
  seed(yes, { claude: '# Notes\n' });
  const a = await run(['add', 'alpha/one', '--agent', 'copilot', '--yes'], { cwd: yes });
  assert.deepEqual(a.asked, []);
  assert.equal(read(yes, 'AGENTS.md'), '');

  const none = tmp();
  seed(none, { claude: '# Notes\n' });
  const agents = read(none, 'AGENTS.md');
  const b = await run(['add', 'alpha/one', '--agent', 'copilot'], { cwd: none, isTTY: false });
  assert.deepEqual(b.asked, []);
  assert.ok(b.out.includes(`Hint: ${Q_SHORT.replace(/ \[y\/N\]$/, '')}`));
  assert.equal(read(none, 'AGENTS.md'), agents);

  const clause = tmp();
  seed(clause, { claude: null });
  const c = await run(['add', 'alpha/one', '--agent', 'copilot'], { cwd: clause, isTTY: false });
  assert.ok(c.out.includes(`Hint: ${Q_CLAUSE.replace(/ \[y\/N\]$/, '')}`));
});

test('user scope never asks about AGENTS.md', async () => {
  const cwd = tmp();
  seed(cwd, { claude: null });
  const agents = read(cwd, 'AGENTS.md');
  const r = await run(['add', 'alpha/one', '--agent', 'copilot', '--scope', 'user', '--yes'], { cwd });
  assert.deepEqual(r.asked, []);
  assert.equal(read(cwd, 'AGENTS.md'), agents);
  assert.ok(r.out.includes(NOTE_AGENTS));
  assert.deepEqual(installedIds(read(r.homedir, '.copilot/copilot-instructions.md')), ['alpha/one', 'beta/three']);
});

test('CRLF AGENTS.md keeps its line endings', async () => {
  const cwd = tmp();
  seed(cwd, { claude: null, agents: '# N\r\n\r\n' + block(['beta/three']).replace(/\n/g, '\r\n') + '\r\n' });
  await run(['add', 'alpha/one', '--agent', 'copilot'], { cwd, answers: [true] });
  assert.equal(read(cwd, 'AGENTS.md'), '# N\r\n');
});

test('malformed AGENTS.md block warns and is left alone', async () => {
  const cwd = tmp();
  seed(cwd, { claude: null, agents: '<!-- anti-slop:end -->\n' });
  const r = await run(['add', 'alpha/one', '--agent', 'copilot'], { cwd });
  assert.equal(r.code, 0);
  assert.ok(r.err.some((l) => l.startsWith('warning: Malformed anti-slop block in AGENTS.md')));
  assert.equal(read(cwd, 'AGENTS.md'), '<!-- anti-slop:end -->\n');
  assert.deepEqual(r.asked, []);
});

test('rules the catalog lacks are reported when AGENTS.md is cleaned', async () => {
  const cwd = tmp();
  seed(cwd, { claude: null, agents: block(['beta/three']).replace('beta/three', 'gone/rule') + '\n' });
  const r = await run(['add', 'alpha/one', '--agent', 'copilot', '--yes'], { cwd });
  assert.equal(r.code, 0);
  assert.deepEqual(installedIds(read(cwd, COPILOT)), ['alpha/one']);
  assert.ok(r.out.includes('No longer available, removed: gone/rule'));
});

test('update carries only when the Copilot file has a block', async () => {
  const none = tmp();
  seed(none);
  const a = await run(['update', '--agent', 'copilot'], { cwd: none });
  assert.deepEqual(a.out, ['No anti-slop block found']);
  assert.ok(!existsSync(join(none, '.github')));

  const has = tmp();
  await run(['add', 'alpha/one', '--agent', 'copilot'], { cwd: has });
  seed(has, { claude: null });
  const b = await run(['update', '--agent', 'copilot'], { cwd: has, answers: [false] });
  assert.deepEqual(installedIds(read(has, COPILOT)), ['alpha/one', 'beta/three']);
  assert.equal(b.asked[0], Q_CLAUSE);
});

test('both Copilot files note', async () => {
  const cwd = tmp(), homedir = tmp();
  await run(['add', 'alpha/one', '--agent', 'copilot', '--scope', 'user'], { cwd, homedir });
  const p = await run(['add', 'alpha/two', '--agent', 'copilot'], { cwd, homedir });
  assert.ok(p.out.includes('Note: ~/.copilot/copilot-instructions.md also has anti-slop rules. Copilot reads both files and will see them twice in this project.'));
  const u = await run(['add', 'alpha/two', '--agent', 'copilot', '--scope', 'user'], { cwd, homedir });
  assert.ok(u.out.includes('Note: .github/copilot-instructions.md also has anti-slop rules. Copilot reads both files and will see them twice in this project.'));
});

test('remove does not touch AGENTS.md or CLAUDE.md', async () => {
  const cwd = tmp();
  await run(['add', 'alpha/one', '--agent', 'copilot'], { cwd });
  seed(cwd);
  const before = [read(cwd, 'AGENTS.md'), read(cwd, 'CLAUDE.md')];
  const r = await run(['remove', 'alpha/one', '--agent', 'copilot'], { cwd });
  assert.deepEqual(r.asked, []);
  assert.deepEqual([read(cwd, 'AGENTS.md'), read(cwd, 'CLAUDE.md')], before);
  assert.ok(!r.out.includes(NOTE_AGENTS));
});

test('yes carries AGENTS.md rules into a set-up Pi file first', async () => {
  const cwd = tmp();
  put(cwd, '.pi/APPEND_SYSTEM.md', block(['alpha/one']) + '\n');
  seed(cwd, { claude: null });
  const r = await run(['add', 'alpha/one', '--agent', 'copilot'], { cwd, answers: [true] });
  assert.deepEqual(r.asked, ['AGENTS.md also has anti-slop rules. Codex and Grok read them from there, and so does Claude Code in this project; Pi has its own in .pi/APPEND_SYSTEM.md. Remove them so Copilot does not see them twice? [y/N]']);
  assert.deepEqual(installedIds(read(cwd, '.pi/APPEND_SYSTEM.md')), ['alpha/one', 'beta/three']);
  const added = r.out.indexOf('Added beta/three to .pi/APPEND_SYSTEM.md');
  assert.ok(added >= 0 && added < r.out.indexOf('Removed anti-slop block from AGENTS.md'));
});
