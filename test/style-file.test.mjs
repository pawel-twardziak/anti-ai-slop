import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join, resolve } from 'node:path';
import { FRONTMATTER, STYLE_NAME, readFrontmatter, ensureFrontmatter, styleName, isEmptyStyle, resolveScope } from '../lib/style-file.mjs';

test('ensureFrontmatter creates, prepends and keeps', () => {
  assert.equal(STYLE_NAME, 'Anti-slop');
  assert.equal(ensureFrontmatter(null), FRONTMATTER);
  assert.equal(ensureFrontmatter('  \n'), FRONTMATTER);
  assert.equal(ensureFrontmatter('body\n'), FRONTMATTER + '\nbody\n');
  const custom = '---\nname: Mine\n---\nx\n';
  assert.equal(ensureFrontmatter(custom), custom);
});

test('ensureFrontmatter keeps CRLF line endings', () => {
  assert.equal(ensureFrontmatter('body\r\n'), FRONTMATTER.replace(/\n/g, '\r\n') + '\r\nbody\r\n');
});

test('CRLF frontmatter is detected', () => {
  assert.deepEqual(readFrontmatter('---\r\nname: Mine\r\nkeep-coding-instructions: true\r\n---\r\n'), { present: true, name: 'Mine', keepCodingInstructions: true });
  assert.equal(styleName('---\ndescription: x\n---\n'), 'anti-slop');
  assert.equal(readFrontmatter('no fm').present, false);
  assert.deepEqual(readFrontmatter('\uFEFF---\nname: A\nkeep-coding-instructions: false\n---\n'), { present: true, name: 'A', keepCodingInstructions: false });
  assert.equal(readFrontmatter('---\nname: A\nno end').present, false);
});

test('isEmptyStyle agrees with the frontmatter parser', () => {
  assert.equal(isEmptyStyle('---\n---\nmy note\n---\n'), false);
  assert.equal(isEmptyStyle('---\n---\n'), true);
  assert.equal(isEmptyStyle(FRONTMATTER + '\r\n'), true);
  assert.equal(isEmptyStyle(FRONTMATTER.replace(/\n/g, '\r\n') + '\r\n'), true);
  assert.equal(isEmptyStyle(' \n\t\n'), true);
  assert.equal(isEmptyStyle('some text\n'), false);
  assert.equal(isEmptyStyle(FRONTMATTER + '\n---\n'), false);
});

test('isEmptyStyle', () => {
  assert.ok(isEmptyStyle(FRONTMATTER + '\n\n'));
  assert.ok(!isEmptyStyle(FRONTMATTER + 'my note\n'));
});

test('resolveScope paths and labels', () => {
  const p = resolveScope('project', { cwd: '/w', homedir: '/h', env: {} });
  assert.equal(p.styleLabel, '.claude/output-styles/anti-slop.md');
  assert.deepEqual(p.settings.map((s) => s.label), ['.claude/settings.local.json', '.claude/settings.json', '~/.claude/settings.json']);
  assert.equal(p.writeIndex, 1);
  assert.deepEqual(p.instructionFiles.map((f) => f.kind), ['claude', 'claude', 'agents']);
  const u = resolveScope('user', { cwd: '/w', homedir: '/h', env: {} });
  assert.equal(u.styleLabel, '~/.claude/output-styles/anti-slop.md');
  assert.equal(u.writeIndex, 2);
  assert.deepEqual(u.instructionFiles.map((f) => f.label), ['CLAUDE.md', '.claude/CLAUDE.md', 'AGENTS.md', '~/.claude/CLAUDE.md']);
  const c = resolveScope('user', { cwd: '/w', homedir: '/h', env: { CLAUDE_CONFIG_DIR: '/c' } });
  assert.equal(c.stylePath, join('/c', 'output-styles', 'anti-slop.md'));
  assert.equal(c.settings[2].path, join('/c', 'settings.json'));
});

test('readFrontmatter strips one pair of matching quotes from name', () => {
  assert.equal(readFrontmatter('---\nname: "Mine"\n---\n').name, 'Mine');
  assert.equal(readFrontmatter("---\nname: 'Mine'\n---\n").name, 'Mine');
  assert.equal(readFrontmatter('---\nname: "Mine\'\n---\n').name, '"Mine\'');
});

test('resolveScope lists each instruction file once when config and project coincide', () => {
  const same = resolveScope('user', { cwd: '/h', homedir: '/h', env: {} });
  assert.deepEqual(same.instructionFiles.map((f) => f.label), ['CLAUDE.md', '.claude/CLAUDE.md', 'AGENTS.md']);
  const cfg = resolveScope('user', { cwd: '/w', homedir: '/h', env: { CLAUDE_CONFIG_DIR: join('/w', '.claude') } });
  assert.equal(new Set(cfg.instructionFiles.map((f) => f.path)).size, cfg.instructionFiles.length);
});

test('resolveScope reads a settings file once when the project and config layers coincide', () => {
  const key = (p) => (process.platform === 'win32' ? resolve(p).toLowerCase() : resolve(p));
  const user = resolveScope('user', { cwd: '/h', homedir: '/h', env: {} });
  assert.equal(new Set(user.settings.map((s) => key(s.path))).size, user.settings.length);
  assert.equal(user.settings[user.writeIndex].path, join('/h', '.claude', 'settings.json'));
  assert.deepEqual(user.settings.map((s) => s.label), ['.claude/settings.local.json', '~/.claude/settings.json']);
  const project = resolveScope('project', { cwd: '/h', homedir: '/h', env: {} });
  assert.equal(new Set(project.settings.map((s) => key(s.path))).size, project.settings.length);
  assert.equal(project.settings[project.writeIndex].label, '.claude/settings.json');
});

test('resolveScope compares paths case-insensitively on Windows', { skip: process.platform !== 'win32' }, () => {
  const u = resolveScope('user', { cwd: 'C:/Users/Me', homedir: 'c:/users/me', env: {} });
  assert.equal(u.settings.length, 2);
  assert.equal(u.instructionFiles.length, 3);
});
