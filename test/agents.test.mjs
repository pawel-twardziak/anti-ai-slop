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
const tmp = () => mkdtempSync(join(tmpdir(), 'anti-slop-ag-'));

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
const COPILOT = '.github/copilot-instructions.md';
const STYLE = '.claude/output-styles/anti-slop.md';

test('add all carries AGENTS.md into Copilot before Claude Code removes it', async () => {
  const cwd = tmp();
  put(cwd, 'AGENTS.md', block(['beta/three']) + '\n');
  const r = await run(['add', 'alpha/one', '--agent', 'all', '--yes'], { cwd });
  assert.equal(r.code, 0);
  assert.deepEqual(installedIds(read(cwd, COPILOT)), ['alpha/one', 'beta/three']);
  assert.ok(read(cwd, STYLE).includes('<!-- rule: beta/three -->'));
  assert.equal(read(cwd, 'AGENTS.md'), '');
  assert.equal(r.out[0], 'Copilot:');
  assert.ok(r.out.indexOf('Claude Code:') > 0);
});

test('add all asks about AGENTS.md once, in the Claude Code variant', async () => {
  const cwd = tmp();
  put(cwd, 'AGENTS.md', block(['beta/three']) + '\n');
  const r = await run(['add', 'alpha/one', '--agent', 'all'], { cwd, answers: [true, true] });
  assert.equal(r.code, 0);
  const agentsQs = r.asked.filter((q) => q.startsWith('AGENTS.md'));
  assert.deepEqual(agentsQs, ['AGENTS.md also has anti-slop rules. Codex and Grok read them from there; Copilot has its own in .github/copilot-instructions.md; Pi has its own in .pi/APPEND_SYSTEM.md. Remove them so Claude Code does not see them twice? [Y/n]']);
});

test('update all with only a Claude block', async () => {
  const cwd = tmp();
  await run(['add', 'alpha/one', '--agent', 'claude', '--yes'], { cwd });
  const r = await run(['update', '--agent', 'all', '--yes'], { cwd });
  assert.equal(r.code, 0);
  const i = r.out.indexOf('Copilot:');
  const noBlock = r.out.findIndex((l) => l.includes('No anti-slop block found'));
  const cc = r.out.indexOf('Claude Code:');
  assert.ok(i === 0 && noBlock > i && cc > noBlock);
  assert.ok(r.out.some((l, n) => n > cc && l.includes('Updated 1 rule(s)')));
});

test('list all shows three files', async () => {
  const r = await run(['list', '--agent', 'all']);
  assert.equal(r.code, 0);
  const a = r.out.indexOf('Copilot (.github/copilot-instructions.md):');
  const p = r.out.indexOf('Pi (.pi/APPEND_SYSTEM.md):');
  const b = r.out.indexOf('Claude Code (.claude/output-styles/anti-slop.md):');
  assert.ok(a === 0 && p > a && b > p);
  assert.equal(r.out[p - 1], '');
  assert.equal(r.out[b - 1], '');
});

test('a failing Copilot step stops the run', async () => {
  const cwd = tmp();
  put(cwd, COPILOT, '<!-- anti-slop:end -->\n');
  const r = await run(['add', 'alpha/one', '--agent', 'all', '--yes'], { cwd });
  assert.equal(r.code, 1);
  assert.ok(r.err.length > 0);
  assert.ok(!r.out.includes('Claude Code:'));
  assert.ok(!existsSync(join(cwd, STYLE)));
});

const KEPT = [
  'Kept anti-slop rules in CLAUDE.md, AGENTS.md: Copilot has no instructions file yet. Run "anti-slop add <rules> --agent copilot" to give Copilot its own.',
  'Kept anti-slop rules in AGENTS.md: Pi has no instructions file yet. Run "anti-slop add <rules> --agent pi" to give Pi its own.',
];
const CLAUDE_NOTE = 'Note: CLAUDE.md also has anti-slop rules. Copilot CLI reads both files and will see them twice; installing for Claude Code (--agent claude) moves them out of CLAUDE.md.';
const AGENTS_NOTE = 'Note: AGENTS.md also has anti-slop rules, so Copilot will see them twice.';
const PI_AGENTS_NOTE = 'Note: AGENTS.md also has anti-slop rules, so Pi will see them twice.';

test('update all keeps the blocks Copilot reads when Copilot has no file yet', async () => {
  const cwd = tmp();
  await run(['add', 'alpha/one', '--agent', 'claude', '--yes'], { cwd });
  put(cwd, 'AGENTS.md', block(['beta/three']) + '\n');
  put(cwd, 'CLAUDE.md', '@AGENTS.md\n' + block(['alpha/two']) + '\n');
  put(cwd, '.claude/CLAUDE.md', block(['alpha/one']) + '\n');
  const r = await run(['update', '--agent', 'all'], { cwd });
  assert.equal(r.code, 0);
  assert.deepEqual(installedIds(read(cwd, 'AGENTS.md')), ['beta/three']);
  assert.deepEqual(installedIds(read(cwd, 'CLAUDE.md')), ['alpha/two']);
  assert.equal(read(cwd, '.claude/CLAUDE.md'), '');
  assert.deepEqual(installedIds(read(cwd, STYLE)).sort(), ['alpha/one', 'alpha/two', 'beta/three']);
  assert.ok(!existsSync(join(cwd, COPILOT)));
  assert.ok(!r.asked.some((q) => q.startsWith('AGENTS.md')));
  assert.ok(r.out.includes('Removed anti-slop block from .claude/CLAUDE.md'));
  for (const line of KEPT) assert.ok(r.out.includes(line));
  assert.ok(r.out.indexOf(KEPT[0]) < r.out.indexOf(KEPT[1]));
  assert.ok(!r.out.some((l) => l.startsWith('Note:')));
});

test('add all prints no note about a block the Claude Code step removed', async () => {
  const cwd = tmp();
  put(cwd, 'AGENTS.md', block(['beta/three']) + '\n');
  put(cwd, 'CLAUDE.md', '@AGENTS.md\n' + block(['alpha/two']) + '\n');
  const r = await run(['add', 'alpha/one', '--agent', 'all', '--yes'], { cwd });
  assert.equal(r.code, 0);
  assert.ok(r.out.includes('Removed anti-slop block from AGENTS.md'));
  assert.ok(r.out.includes('Removed anti-slop block from CLAUDE.md'));
  assert.ok(!r.out.some((l) => l.startsWith('Note:')));
});

test('add all notes a block that is still there after the Claude Code step', async () => {
  const cwd = tmp();
  put(cwd, 'AGENTS.md', block(['beta/three']) + '\n');
  put(cwd, 'CLAUDE.md', block(['alpha/two']) + '\n'); // no @AGENTS.md: Claude Code leaves AGENTS.md alone
  const r = await run(['add', 'alpha/one', '--agent', 'all', '--yes'], { cwd });
  assert.equal(r.code, 0);
  assert.equal(read(cwd, 'CLAUDE.md'), '');
  assert.deepEqual(installedIds(read(cwd, 'AGENTS.md')), ['beta/three']);
  assert.ok(!r.out.includes(CLAUDE_NOTE));
  assert.deepEqual(r.out.filter((l) => l === AGENTS_NOTE), [AGENTS_NOTE]);
  assert.deepEqual(r.out.filter((l) => l === PI_AGENTS_NOTE), [PI_AGENTS_NOTE]);
  assert.deepEqual(r.out.slice(-2), [AGENTS_NOTE, PI_AGENTS_NOTE]);
});

test('add all notes both blocks when the output style is not enabled', async () => {
  const cwd = tmp();
  put(cwd, 'AGENTS.md', block(['beta/three']) + '\n');
  put(cwd, 'CLAUDE.md', '@AGENTS.md\n' + block(['alpha/two']) + '\n');
  const r = await run(['add', 'alpha/one', '--agent', 'all'], { cwd, isTTY: false });
  assert.equal(r.code, 0);
  assert.deepEqual(r.out.slice(-3), [CLAUDE_NOTE, AGENTS_NOTE, PI_AGENTS_NOTE]);
  assert.equal(r.out.filter((l) => l.startsWith('Note:')).length, 3);
  assert.ok(r.out.indexOf(CLAUDE_NOTE) > r.out.indexOf('Claude Code:'));
});

test('list all fails when the Copilot listing fails, after listing Claude Code too', async () => {
  const cwd = tmp();
  put(cwd, COPILOT, '<!-- anti-slop:end -->\n');
  const r = await run(['list', '--agent', 'all'], { cwd });
  assert.equal(r.code, 1);
  assert.ok(r.err.length > 0);
  assert.ok(r.out.includes('Claude Code (.claude/output-styles/anti-slop.md):'));
});

test('--agent claude --scope user matches --output-style user', async () => {
  const a = await run(['add', 'alpha/one', '--agent', 'claude', '--scope', 'user', '--yes']);
  const b = await run(['add', 'alpha/one', '--output-style', 'user', '--yes']);
  assert.equal(a.code, 0);
  assert.equal(b.code, 0);
  assert.deepEqual(a.out, b.out);
  assert.deepEqual(a.err, b.err);
  for (const rel of ['.claude/output-styles/anti-slop.md', '.claude/settings.json']) {
    assert.equal(read(a.homedir, rel), read(b.homedir, rel), rel);
  }
});

const PI = '.pi/APPEND_SYSTEM.md';

test('add all runs Copilot, Pi, Claude Code in order', async () => {
  const cwd = tmp();
  put(cwd, 'AGENTS.md', block(['beta/three']) + '\n');
  const r = await run(['add', 'alpha/one', '--agent', 'all'], { cwd, answers: [true, true] });
  assert.equal(r.code, 0);
  assert.equal(r.asked.filter((q) => q.startsWith('AGENTS.md')).length, 1);
  const c = r.out.indexOf('Copilot:');
  const p = r.out.indexOf('Pi:');
  const cc = r.out.indexOf('Claude Code:');
  assert.ok(c === 0 && p > c && cc > p);
  assert.deepEqual(installedIds(read(cwd, COPILOT)), ['alpha/one', 'beta/three']);
  assert.deepEqual(installedIds(read(cwd, PI)), ['alpha/one', 'beta/three']);
  assert.equal(read(cwd, 'AGENTS.md'), '');
});

test('a failing Pi step stops the run', async () => {
  const cwd = tmp();
  put(cwd, PI, '<!-- anti-slop:end -->\n');
  const r = await run(['add', 'alpha/one', '--agent', 'all', '--yes'], { cwd });
  assert.equal(r.code, 1);
  assert.ok(r.err.length > 0);
  assert.ok(r.out.includes('Pi:'));
  assert.ok(!r.out.includes('Claude Code:'));
  assert.ok(!existsSync(join(cwd, STYLE)));
});

test('the AGENTS.md hint is skipped when only the Pi file has a block', async () => {
  const cwd = tmp();
  put(cwd, 'AGENTS.md', block(['beta/three']) + '\n');
  put(cwd, PI, block(['alpha/one']) + '\n');
  const r = await run(['list', '--agent', 'all'], { cwd });
  assert.equal(r.code, 0);
  assert.ok(!r.out.some((l) => l.startsWith('Hint: AGENTS.md has anti-slop rules')));
});

test('update all with AGENTS.override.md keeps nothing for Pi', async () => {
  const cwd = tmp();
  await run(['add', 'alpha/one', '--agent', 'claude', '--yes'], { cwd });
  put(cwd, 'AGENTS.override.md', '# Override\n');
  put(cwd, 'AGENTS.md', block(['beta/three']) + '\n');
  put(cwd, COPILOT, block(['alpha/one']) + '\n');
  const r = await run(['update', '--agent', 'all', '--yes'], { cwd });
  assert.equal(r.code, 0);
  assert.ok(!r.out.some((l) => l.startsWith('Kept anti-slop rules') && l.includes('Pi has no')));
  assert.equal(read(cwd, 'AGENTS.md'), '');
});
