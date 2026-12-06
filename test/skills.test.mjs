// The maintainer skills live in .agents/skills (Codex, Copilot, Grok) with an identical copy in .claude/skills (Claude Code).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const names = (dir) => readdirSync(`${ROOT}${dir}`, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();

test('every skill exists in .agents/skills and .claude/skills', () => {
  assert.deepEqual(names('.claude/skills'), names('.agents/skills'));
  assert.ok(names('.agents/skills').includes('add-rules'));
  assert.ok(names('.agents/skills').includes('audit-rules'));
});

test('the .claude/skills copies are identical to .agents/skills', () => {
  for (const name of names('.agents/skills')) {
    assert.equal(readFileSync(`${ROOT}.claude/skills/${name}/SKILL.md`, 'utf8'), readFileSync(`${ROOT}.agents/skills/${name}/SKILL.md`, 'utf8'),
      `.claude/skills/${name}/SKILL.md differs; copy it from .agents/skills/${name}/SKILL.md`);
  }
});

test('each skill has frontmatter whose name matches its directory and a "Use when" description', () => {
  for (const name of names('.agents/skills')) {
    const text = readFileSync(`${ROOT}.agents/skills/${name}/SKILL.md`, 'utf8');
    const front = /^---\n([\s\S]*?)\n---\n/.exec(text)?.[1] ?? '';
    assert.match(front, new RegExp(`^name: ${name}$`, 'm'));
    assert.match(front, /^description: Use when .{20,1000}$/m);
  }
});
