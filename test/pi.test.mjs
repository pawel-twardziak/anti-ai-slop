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
const tmp = () => mkdtempSync(join(tmpdir(), 'anti-slop-pi-'));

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

const PI = '.pi/APPEND_SYSTEM.md';
const USER_PI = '.pi/agent/APPEND_SYSTEM.md';
const READERS = 'Codex, Copilot and Grok';
const Q_SHORT = `AGENTS.md also has anti-slop rules. ${READERS} read them from there. Remove them so Pi does not see them twice? [y/N]`;
const Q_CLAUSE = `AGENTS.md also has anti-slop rules. ${READERS} read them from there, and so does Claude Code in this project. Remove them so Pi does not see them twice? [y/N]`;
const NOTE_CLAUDE = 'Note: CLAUDE.md also has anti-slop rules. Pi reads it and will see them twice; installing for Claude Code (--agent claude) moves them out of CLAUDE.md.';
const NOTE_AGENTS = 'Note: AGENTS.md also has anti-slop rules, so Pi will see them twice.';

function seed(cwd, { claude = '# Notes\n\n' + block(['alpha/two']) + '\n', agents = block(['beta/three']) + '\n' } = {}) {
  if (claude !== null) put(cwd, 'CLAUDE.md', claude);
  if (agents !== null) put(cwd, 'AGENTS.md', agents);
}

test('project add creates .pi/APPEND_SYSTEM.md', async () => {
  const r = await run(['add', 'alpha/one', '--agent', 'pi']);
  assert.equal(r.code, 0);
  const text = read(r.cwd, PI);
  assert.deepEqual(installedIds(text), ['alpha/one']);
  assert.ok(!text.startsWith('---'));
  assert.equal(r.out.at(-1), `Wrote ${PI}`);
  assert.deepEqual(r.asked, []);
});

test('user add writes ~/.pi/agent/APPEND_SYSTEM.md', async () => {
  const r = await run(['add', 'alpha/one', '--agent', 'pi', '--scope', 'user']);
  assert.equal(r.code, 0);
  assert.deepEqual(installedIds(read(r.homedir, USER_PI)), ['alpha/one']);
  assert.equal(r.out.at(-1), 'Wrote ~/.pi/agent/APPEND_SYSTEM.md');
});

test('PI_CODING_AGENT_DIR is honoured', async () => {
  const d = tmp();
  const r = await run(['add', 'alpha/one', '--agent', 'pi', '--scope', 'user'], { env: { PI_CODING_AGENT_DIR: d } });
  assert.equal(r.code, 0);
  assert.deepEqual(installedIds(readFileSync(join(d, 'APPEND_SYSTEM.md'), 'utf8')), ['alpha/one']);
  assert.equal(r.out.at(-1), `Wrote ${join(d, 'APPEND_SYSTEM.md')}`);
  assert.ok(!existsSync(join(r.homedir, '.pi')));
});

test('empty PI_CODING_AGENT_DIR means ~/.pi/agent', async () => {
  const r = await run(['add', 'alpha/one', '--agent', 'pi', '--scope', 'user'], { env: { PI_CODING_AGENT_DIR: '' } });
  assert.equal(r.code, 0);
  assert.ok(existsSync(join(r.homedir, '.pi', 'agent', 'APPEND_SYSTEM.md')));
  assert.equal(r.out.at(-1), 'Wrote ~/.pi/agent/APPEND_SYSTEM.md');
});

test('user text in the Pi file is kept', async () => {
  const cwd = tmp();
  put(cwd, PI, '# Team\n');
  await run(['add', 'alpha/one', '--agent', 'pi'], { cwd });
  assert.ok(read(cwd, PI).startsWith('# Team\n'));
  assert.deepEqual(installedIds(read(cwd, PI)), ['alpha/one']);
  const r = await run(['remove', '--all', '--agent', 'pi'], { cwd });
  assert.equal(r.code, 0);
  assert.equal(read(cwd, PI), '# Team\n');
});

test('remove of the last rule deletes a file with nothing else', async () => {
  const cwd = tmp();
  await run(['add', 'alpha/one', '--agent', 'pi'], { cwd });
  const r = await run(['remove', 'alpha/one', '--agent', 'pi'], { cwd });
  assert.equal(r.code, 0);
  assert.ok(r.out.includes(`Deleted ${PI}`));
  assert.ok(!existsSync(join(cwd, PI)));
});

test('list reads the Pi file', async () => {
  const cwd = tmp();
  await run(['add', 'alpha/one', '--agent', 'pi'], { cwd });
  const r = await run(['list', '--agent', 'pi'], { cwd });
  assert.equal(r.code, 0);
  assert.ok(r.out.join('\n').includes('[x] alpha/one'));
});

test('update without a block reports and writes nothing', async () => {
  const r = await run(['update', '--agent', 'pi']);
  assert.equal(r.code, 0);
  assert.deepEqual(r.out, ['No anti-slop block found']);
  assert.ok(!existsSync(join(r.cwd, '.pi')));
});

test('carries rules from AGENTS.md', async () => {
  const cwd = tmp();
  seed(cwd);
  const claude = read(cwd, 'CLAUDE.md');
  const r = await run(['add', 'alpha/one', '--agent', 'pi'], { cwd, answers: [false] });
  assert.equal(r.code, 0);
  assert.deepEqual(installedIds(read(cwd, PI)), ['alpha/one', 'beta/three']);
  assert.equal(read(cwd, 'CLAUDE.md'), claude);
  assert.ok(!r.out.includes(NOTE_CLAUDE));
  assert.ok(r.out.includes(NOTE_AGENTS));
});

test('carries rules from CLAUDE.md when there is no AGENTS.md', async () => {
  const cwd = tmp();
  seed(cwd, { agents: null });
  const claude = read(cwd, 'CLAUDE.md');
  const r = await run(['add', 'alpha/one', '--agent', 'pi'], { cwd });
  assert.deepEqual(installedIds(read(cwd, PI)), ['alpha/one', 'alpha/two']);
  assert.equal(read(cwd, 'CLAUDE.md'), claude);
  assert.ok(r.out.includes(NOTE_CLAUDE));
});

test('AGENTS.MD shadows CLAUDE.md for Pi', async () => {
  const cwd = tmp();
  put(cwd, 'AGENTS.MD', '# Agents\n');
  seed(cwd, { agents: null });
  const r = await run(['add', 'alpha/one', '--agent', 'pi'], { cwd });
  assert.deepEqual(installedIds(read(cwd, PI)), ['alpha/one']);
  assert.ok(!r.out.includes(NOTE_CLAUDE));
});

test('AGENTS.override.md: nothing carried, nothing asked', async () => {
  const cwd = tmp();
  put(cwd, 'AGENTS.override.md', '# Override\n');
  seed(cwd);
  const r = await run(['add', 'alpha/one', '--agent', 'pi'], { cwd });
  assert.deepEqual(installedIds(read(cwd, PI)), ['alpha/one']);
  assert.deepEqual(r.asked, []);
  assert.ok(!r.out.includes(NOTE_CLAUDE));
  assert.ok(!r.out.includes(NOTE_AGENTS));
});

test('AGENTS.md question, yes removes the block', async () => {
  const cwd = tmp();
  seed(cwd, { claude: null, agents: '# Team\n\n' + block(['beta/three']) + '\n' });
  const r = await run(['add', 'alpha/one', '--agent', 'pi'], { cwd, answers: [true] });
  assert.deepEqual(r.asked, [Q_CLAUSE]);
  assert.ok(read(cwd, 'AGENTS.md').startsWith('# Team'));
  assert.deepEqual(installedIds(read(cwd, 'AGENTS.md')), []);
  assert.ok(r.out.includes('Removed anti-slop block from AGENTS.md'));
  assert.ok(!r.out.includes(NOTE_AGENTS));
  assert.deepEqual(installedIds(read(cwd, PI)), ['alpha/one', 'beta/three']);
});

test('no keeps the block and notes it', async () => {
  const cwd = tmp();
  seed(cwd, { claude: null });
  const agents = read(cwd, 'AGENTS.md');
  const r = await run(['add', 'alpha/one', '--agent', 'pi'], { cwd, answers: [false] });
  assert.equal(read(cwd, 'AGENTS.md'), agents);
  assert.ok(r.out.includes(NOTE_AGENTS));
});

test('question without the Claude Code clause', async () => {
  const cwd = tmp();
  seed(cwd, { claude: '# Notes\n' });
  const r = await run(['add', 'alpha/one', '--agent', 'pi'], { cwd });
  assert.equal(r.asked[0], Q_SHORT);
});

test('--yes removes without asking; no TTY hints and keeps', async () => {
  const yes = tmp();
  seed(yes, { claude: '# Notes\n' });
  const a = await run(['add', 'alpha/one', '--agent', 'pi', '--yes'], { cwd: yes });
  assert.deepEqual(a.asked, []);
  assert.equal(read(yes, 'AGENTS.md'), '');

  const none = tmp();
  seed(none, { claude: '# Notes\n' });
  const agents = read(none, 'AGENTS.md');
  const b = await run(['add', 'alpha/one', '--agent', 'pi'], { cwd: none, isTTY: false });
  assert.deepEqual(b.asked, []);
  assert.ok(b.out.includes(`Hint: ${Q_SHORT.replace(/ \[y\/N\]$/, '')}`));
  assert.equal(read(none, 'AGENTS.md'), agents);
});

test('yes carries AGENTS.md rules into a set-up Copilot file first', async () => {
  const cwd = tmp();
  put(cwd, '.github/copilot-instructions.md', block(['alpha/one']) + '\n');
  seed(cwd, { claude: null });
  const r = await run(['add', 'alpha/one', '--agent', 'pi'], { cwd, answers: [true] });
  assert.deepEqual(r.asked, ['AGENTS.md also has anti-slop rules. Codex and Grok read them from there, and so does Claude Code in this project; Copilot has its own in .github/copilot-instructions.md. Remove them so Pi does not see them twice? [y/N]']);
  assert.deepEqual(installedIds(read(cwd, '.github/copilot-instructions.md')), ['alpha/one', 'beta/three']);
  const added = r.out.indexOf('Added beta/three to .github/copilot-instructions.md');
  assert.ok(added >= 0 && added < r.out.indexOf('Removed anti-slop block from AGENTS.md'));
});

test('user scope never asks about AGENTS.md', async () => {
  const cwd = tmp();
  seed(cwd, { claude: null });
  const agents = read(cwd, 'AGENTS.md');
  const r = await run(['add', 'alpha/one', '--agent', 'pi', '--scope', 'user'], { cwd });
  assert.deepEqual(r.asked, []);
  assert.equal(read(cwd, 'AGENTS.md'), agents);
  assert.ok(r.out.includes(NOTE_AGENTS));
});

test('malformed AGENTS.md block warns and is left alone', async () => {
  const cwd = tmp();
  seed(cwd, { claude: null, agents: '<!-- anti-slop:end -->\n' });
  const r = await run(['add', 'alpha/one', '--agent', 'pi'], { cwd });
  assert.equal(r.code, 0);
  assert.ok(r.err.some((l) => l.startsWith('warning: Malformed anti-slop block in AGENTS.md')));
  assert.equal(read(cwd, 'AGENTS.md'), '<!-- anti-slop:end -->\n');
  assert.deepEqual(r.asked, []);
});

test('user scope notes a project file without a block', async () => {
  const cwd = tmp();
  put(cwd, PI, '# Team\n');
  const r = await run(['add', 'alpha/one', '--agent', 'pi', '--scope', 'user'], { cwd });
  assert.ok(r.out.includes('Note: Pi reads .pi/APPEND_SYSTEM.md instead of ~/.pi/agent/APPEND_SYSTEM.md in this project once you trust it, and that file has no anti-slop rules. Run "anti-slop add <rules> --agent pi" here to add them.'));
});

test('user scope notes a project file with a block', async () => {
  const cwd = tmp();
  await run(['add', 'alpha/two', '--agent', 'pi'], { cwd });
  const r = await run(['add', 'alpha/one', '--agent', 'pi', '--scope', 'user'], { cwd });
  assert.ok(r.out.includes('Note: Pi reads .pi/APPEND_SYSTEM.md instead of ~/.pi/agent/APPEND_SYSTEM.md in this project once you trust it; the rules there apply here.'));
});

test('project scope lists user rules that do not apply here', async () => {
  const cwd = tmp(), homedir = tmp();
  put(homedir, USER_PI, block(['alpha/two', 'beta/three']) + '\n');
  const r = await run(['add', 'alpha/one', '--agent', 'pi'], { cwd, homedir });
  assert.ok(r.out.includes('Note: in this project Pi reads .pi/APPEND_SYSTEM.md instead of ~/.pi/agent/APPEND_SYSTEM.md once you trust it, so these rules from ~/.pi/agent/APPEND_SYSTEM.md do not apply here: alpha/two, beta/three.'));
});

test('remove does not touch AGENTS.md or CLAUDE.md', async () => {
  const cwd = tmp();
  await run(['add', 'alpha/one', '--agent', 'pi'], { cwd });
  seed(cwd);
  const before = [read(cwd, 'AGENTS.md'), read(cwd, 'CLAUDE.md')];
  const r = await run(['remove', 'alpha/one', '--agent', 'pi'], { cwd });
  assert.deepEqual(r.asked, []);
  assert.deepEqual([read(cwd, 'AGENTS.md'), read(cwd, 'CLAUDE.md')], before);
  assert.ok(!r.out.includes(NOTE_AGENTS));
});

test('a leading ~ in PI_CODING_AGENT_DIR is expanded to the home directory', async () => {
  const r = await run(['add', 'alpha/one', '--agent', 'pi', '--scope', 'user'], { env: { PI_CODING_AGENT_DIR: '~/pidir' } });
  assert.equal(r.code, 0);
  assert.deepEqual(installedIds(read(r.homedir, 'pidir/APPEND_SYSTEM.md')), ['alpha/one']);
  assert.equal(r.out.at(-1), `Wrote ${join(r.homedir, 'pidir', 'APPEND_SYSTEM.md')}`);
  assert.ok(!existsSync(join(r.cwd, '~')));
});

test('user scope note uses the full path of PI_CODING_AGENT_DIR', async () => {
  const cwd = tmp(), d = tmp();
  put(cwd, PI, '# Team\n');
  const r = await run(['add', 'alpha/one', '--agent', 'pi', '--scope', 'user'], { cwd, env: { PI_CODING_AGENT_DIR: d } });
  assert.ok(r.out.includes(`Note: Pi reads .pi/APPEND_SYSTEM.md instead of ${join(d, 'APPEND_SYSTEM.md')} in this project once you trust it, and that file has no anti-slop rules. Run "anti-slop add <rules> --agent pi" here to add them.`));
});

test('update carries missing rules from AGENTS.md into a Pi file that has a block', async () => {
  const cwd = tmp();
  put(cwd, PI, block(['alpha/one']) + '\n');
  seed(cwd, { claude: null });
  const r = await run(['update', '--agent', 'pi'], { cwd, answers: [false] });
  assert.equal(r.code, 0);
  assert.deepEqual(installedIds(read(cwd, PI)), ['alpha/one', 'beta/three']);
});
