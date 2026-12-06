# anti-slop CLI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A repository of atomic anti-slop rules (one Markdown file each, grouped by category directory) plus a zero-dependency Node CLI that installs, removes and updates selected rules as a managed block in `AGENTS.md` (or any `--file`).

**Architecture:** `lib/catalog.mjs` reads `rules/` into an in-memory catalog. `lib/block.mjs` renders and locates the managed block in LF text. `lib/commands.mjs` holds pure text-in/text-out commands (add, remove, update, list) and line-ending handling. `lib/cli.mjs` parses arguments, does file I/O and prints. `bin/anti-slop.mjs` only calls `main`.

**Tech Stack:** Node.js ≥ 20, ES modules (`.mjs`), built-ins only (`node:fs`, `node:path`, `node:url`, `node:util` `parseArgs`), `node:test` + `node:assert/strict`.

**Spec:** `docs/superpowers/specs/2026-12-06-anti-slop-repo-design.md`

## Global Constraints

- Zero dependencies (runtime and dev); `package.json` has no `dependencies`/`devDependencies`.
- `"engines": { "node": ">=20" }`, `"type": "module"`, `"bin": { "anti-slop": "bin/anti-slop.mjs" }`, `"scripts": { "test": "node --test" }`.
- All repository text (code, comments, CLI output, rules, docs) is English.
- Start marker line, exact: `<!-- anti-slop:start — managed by anti-slop; edits inside will be overwritten -->`
- End marker line, exact: `<!-- anti-slop:end -->`
- Rule marker line, exact: `<!-- rule: <id> -->`
- Block heading, exact: `## Anti-slop rules`; category heading: `### <category title>`.
- Default target file `AGENTS.md` in the current directory; `--file <path>` overrides. The CLI never writes any file other than the target.
- Content outside the block is never changed.
- Rule id = path under `rules/` without `.md`, using `/` (e.g. `code/no-redundant-comments`). Categories are one directory level deep.

## Review Focus

1. Target file with CRLF line endings (Windows) — output keeps CRLF throughout, including the new block. Test in Task 3.
2. Rule or category files saved with CRLF and/or a UTF-8 BOM — parse exactly like LF files. Test in Task 1.
3. Target file that is empty, whitespace-only, or lacks a trailing newline — block appended cleanly; removing all rules restores the original text. Test in Task 2.
4. Directive with several paragraphs or its own list — rendered as one valid list item with two-space continuation and blank lines kept empty (no trailing spaces). Test in Task 2.
5. Ids typed as paths — `code/no-redundant-comments.md`, `code\no-redundant-comments`, `code/` — resolve to the same id/category. Test in Task 3.

---

### Task 1: Repository scaffold and rule catalog

**Files:**
- Create: `package.json`, `.gitignore` (`node_modules/`), `.gitattributes` (`* text=auto eol=lf`)
- Create: `lib/catalog.mjs`
- Create fixtures: `test/fixtures/rules/alpha/README.md`, `test/fixtures/rules/alpha/one.md`, `test/fixtures/rules/alpha/two.md`, `test/fixtures/rules/beta/three.md`, `test/fixtures/rules/beta/nested/ignored.md`
- Test: `test/catalog.test.mjs`

**Interfaces:**
- Produces (JSDoc typedefs in `lib/catalog.mjs`):
  - `Rule = { id: string, category: string, title: string, directive: string }`
  - `Category = { slug: string, title: string, description: string, ruleIds: string[] }` (`ruleIds` sorted)
  - `Catalog = { categories: Category[] /* sorted by slug */, rules: Map<string, Rule>, warnings: string[] }`
  - `class RuleFormatError extends Error`
  - `parseRule(text: string, id: string): Rule`
  - `parseCategoryReadme(text: string, slug: string): { title: string, description: string }`
  - `loadCatalog(rulesDir: string): Catalog` (sync; throws `RuleFormatError` on any invalid rule)

- [ ] **Step 1: Initialise the repository**

Run: `git init -b main` in the project root, then create `package.json`, `.gitignore`, `.gitattributes` per Global Constraints (`"name": "anti-slop"`, `"version": "0.1.0"`, `"license": "MIT"`, `"files"` omitted).

- [ ] **Step 2: Create the fixtures (exact content)**

`alpha/README.md`:
```markdown
# Alpha rules

Rules used by the tests.
```
`alpha/one.md`:
```markdown
# Rule one

Do the first thing.

## Why

Because.

## Sources

- [Example](https://example.com)
```
`alpha/two.md`:
```markdown
# Rule two!

Do the second thing.
Keep it short.

- first point
- second point

## Examples

Text.
```
`beta/three.md` (no `##` section, no README in `beta`):
```markdown
# Rule three

When writing a commit message, do the third thing.
```
`beta/nested/ignored.md`: `# Ignored\n\nNever loaded.\n`

- [ ] **Step 3: Write the failing tests**

```js
// test/catalog.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { parseRule, parseCategoryReadme, loadCatalog, RuleFormatError } from '../lib/catalog.mjs';

const FIXTURES = fileURLToPath(new URL('./fixtures/rules/', import.meta.url));

test('parseRule takes title and text before the first ## section', () => {
  const r = parseRule('# Rule one\n\nDo the first thing.\n\n## Why\n\nBecause.\n', 'alpha/one');
  assert.deepEqual(r, { id: 'alpha/one', category: 'alpha', title: 'Rule one', directive: 'Do the first thing.' });
});

test('parseRule keeps inner blank lines and lists, trims the ends', () => {
  const r = parseRule('# T\n\nA.\nB.\n\n- x\n- y\n\n## Examples\n', 'c/t');
  assert.equal(r.directive, 'A.\nB.\n\n- x\n- y');
});

test('parseRule reads to end of file when there is no ## section', () => {
  assert.equal(parseRule('# T\n\nOnly text.\n', 'c/t').directive, 'Only text.');
});

test('parseRule handles CRLF and a UTF-8 BOM', () => {           // Review Focus 2
  const r = parseRule('﻿# T\r\n\r\nLine 1.\r\nLine 2.\r\n\r\n## Why\r\n', 'c/t');
  assert.equal(r.title, 'T');
  assert.equal(r.directive, 'Line 1.\nLine 2.');
});

test('parseRule rejects a missing title', () => {
  assert.throws(() => parseRule('Text\n', 'c/t'),
    new RuleFormatError('c/t: first non-empty line must be a "# " title'));
});

test('parseRule rejects an empty directive', () => {
  assert.throws(() => parseRule('# T\n\n## Why\n', 'c/t'),
    new RuleFormatError('c/t: missing directive between the title and the first "## " section'));
});

test('parseCategoryReadme returns title and first paragraph; slug when no title', () => {
  assert.deepEqual(parseCategoryReadme('# Alpha rules\r\n\r\nRules used\r\nby tests.\r\n\r\nMore.\r\n', 'alpha'),
    { title: 'Alpha rules', description: 'Rules used by tests.' });
  assert.deepEqual(parseCategoryReadme('No heading.\n', 'beta'), { title: 'beta', description: '' });
});

test('loadCatalog reads fixtures, sorts, falls back to slug, warns on nested dirs', () => {
  const c = loadCatalog(FIXTURES);
  assert.deepEqual(c.categories, [
    { slug: 'alpha', title: 'Alpha rules', description: 'Rules used by the tests.', ruleIds: ['alpha/one', 'alpha/two'] },
    { slug: 'beta', title: 'beta', description: '', ruleIds: ['beta/three'] },
  ]);
  assert.deepEqual([...c.rules.keys()].sort(), ['alpha/one', 'alpha/two', 'beta/three']);
  assert.deepEqual(c.warnings, ['Ignoring nested directory: beta/nested']);
});
```

- [ ] **Step 4: Run to verify failure**

Run: `node --test test/catalog.test.mjs`
Expected: FAIL — cannot find module `../lib/catalog.mjs`.

- [ ] **Step 5: Implement `lib/catalog.mjs`**

Strip a leading `﻿`, normalize `\r\n` → `\n` before parsing. A "## section" is a line starting with `## `. Description joins the lines of the first paragraph after the title with single spaces. `loadCatalog`: each directory directly under `rulesDir` is a category; each `*.md` in it except `README.md` is a rule; any subdirectory of a category adds a warning `Ignoring nested directory: <slug>/<name>`; files directly in `rulesDir` are ignored.

- [ ] **Step 6: Run to verify pass**

Run: `npm test`
Expected: all tests PASS.

- [ ] **Step 7: Commit**

```bash
git add package.json .gitignore .gitattributes lib/catalog.mjs test/ docs/
git commit -m "feat: rule catalog loader"
```

---

### Task 2: Managed block rendering and placement

**Files:**
- Create: `lib/block.mjs`
- Test: `test/block.test.mjs`

**Interfaces:**
- Consumes: `Catalog`, `loadCatalog` (Task 1).
- Produces (all functions operate on LF-only text):
  - `START_MARKER`, `END_MARKER` (exact strings from Global Constraints)
  - `class BlockFormatError extends Error`
  - `renderBlock(ids: string[], catalog: Catalog): string` — block without trailing newline; `ids` must all exist in the catalog
  - `findBlock(text: string): { start: number, end: number } | null` — `start` = offset of the start-marker line, `end` = offset just past the end-marker line and its `\n` (or text end); throws `BlockFormatError`
  - `installedIds(text: string): string[]` — ids from rule markers inside the block, in order; `[]` when no block
  - `replaceBlock(text: string, block: string | null): string`

- [ ] **Step 1: Write the failing tests**

```js
// test/block.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadCatalog } from '../lib/catalog.mjs';
import { renderBlock, findBlock, installedIds, replaceBlock, BlockFormatError, START_MARKER, END_MARKER } from '../lib/block.mjs';

const catalog = loadCatalog(fileURLToPath(new URL('./fixtures/rules/', import.meta.url)));
const FULL = [
  START_MARKER,
  '## Anti-slop rules',
  '',
  '### Alpha rules',
  '',
  '<!-- rule: alpha/one -->',
  '- **Rule one.** Do the first thing.',
  '<!-- rule: alpha/two -->',
  '- **Rule two!** Do the second thing.',     // no extra period after ! ? .
  '  Keep it short.',
  '',                                          // Review Focus 4: blank stays empty
  '  - first point',
  '  - second point',
  '',
  '### beta',
  '',
  '<!-- rule: beta/three -->',
  '- **Rule three.** When writing a commit message, do the third thing.',
  END_MARKER,
].join('\n');

test('renderBlock groups by category, sorted, regardless of input order', () => {
  assert.equal(renderBlock(['beta/three', 'alpha/two', 'alpha/one'], catalog), FULL);
});

test('renderBlock omits categories with no installed rules', () => {
  assert.equal(renderBlock(['beta/three'], catalog),
    [START_MARKER, '## Anti-slop rules', '', '### beta', '', '<!-- rule: beta/three -->',
     '- **Rule three.** When writing a commit message, do the third thing.', END_MARKER].join('\n'));
});

test('findBlock and installedIds locate the block', () => {
  const text = `# Mine\n\n${FULL}\n# After\n`;
  const { start, end } = findBlock(text);
  assert.equal(text.slice(start, end), FULL + '\n');
  assert.deepEqual(installedIds(text), ['alpha/one', 'alpha/two', 'beta/three']);
  assert.equal(findBlock('# Mine\n'), null);
  assert.deepEqual(installedIds('# Mine\n'), []);
});

test('findBlock rejects malformed markers', () => {
  for (const [text, reason] of [
    [`${START_MARKER}\n${START_MARKER}\n${END_MARKER}\n`, 'multiple start markers'],
    [`${START_MARKER}\n${END_MARKER}\n${END_MARKER}\n`, 'multiple end markers'],
    [`${START_MARKER}\n`, 'start marker without end marker'],
    [`${END_MARKER}\n`, 'end marker without start marker'],
    [`${END_MARKER}\n${START_MARKER}\n`, 'end marker before start marker'],
  ]) assert.throws(() => findBlock(text), new BlockFormatError(reason));
});

test('replaceBlock appends, replaces in place, and removes', () => {     // Review Focus 3
  const block = renderBlock(['alpha/one'], catalog);
  assert.equal(replaceBlock('', block), block + '\n');
  assert.equal(replaceBlock('  \n', block), block + '\n');
  assert.equal(replaceBlock('# Mine', block), `# Mine\n\n${block}\n`);
  assert.equal(replaceBlock('# Mine\n', block), `# Mine\n\n${block}\n`);
  const other = renderBlock(['beta/three'], catalog);
  assert.equal(replaceBlock(`# A\n\n${block}\n# B\n`, other), `# A\n\n${other}\n# B\n`);
  assert.equal(replaceBlock(`# A\n\n${block}\n# B\n`, null), '# A\n\n# B\n');
  assert.equal(replaceBlock(`# Mine\n\n${block}\n`, null), '# Mine\n');
  assert.equal(replaceBlock(`${block}\n`, null), '');
  assert.equal(replaceBlock('# Mine\n', null), '# Mine\n');
});
```

- [ ] **Step 2: Run to verify failure**

Run: `node --test test/block.test.mjs`
Expected: FAIL — cannot find module `../lib/block.mjs`.

- [ ] **Step 3: Implement `lib/block.mjs`**

Markers are recognized on whole lines after trimming (start: line starts with `<!-- anti-slop:start`; end: line equals `END_MARKER`). Rule item: `- **<title><p>** <first directive line>` where `<p>` is `.` unless the title ends with `.`, `!` or `?`; following directive lines get a two-space prefix, empty lines stay empty. Removal (`block === null` with a block present): `before` = text before the block with trailing `\n`s stripped, `after` = text after the block; result = `before ? before + '\n' + (after ? '\n' + after : '') : after`, and `''` if the result is whitespace-only.

- [ ] **Step 4: Run to verify pass**

Run: `npm test`
Expected: all tests PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/block.mjs test/block.test.mjs
git commit -m "feat: render and place the managed block"
```

---

### Task 3: Commands (add, remove, update, list)

**Files:**
- Create: `lib/commands.mjs`
- Test: `test/commands.test.mjs`

**Interfaces:**
- Consumes: `Catalog` (Task 1); `renderBlock`, `findBlock`, `installedIds`, `replaceBlock` (Task 2).
- Produces:
  - `class UnknownTargetError extends Error` — message `Unknown rule or category: <target>. Run "anti-slop list" to see what is available.`
  - `resolveTargets(targets: string[], catalog: Catalog): string[]` — sorted, de-duplicated rule ids
  - `add(fileText: string | null, targets: string[], opts: { all: boolean }, catalog: Catalog): { text: string | null, messages: string[] }`
  - `remove(fileText: string | null, targets: string[], catalog: Catalog): { text: string | null, messages: string[] }`
  - `update(fileText: string | null, catalog: Catalog): { text: string | null, messages: string[] }`
  - `formatList(catalog: Catalog, installed: Set<string>): string`
  - `text: null` means "nothing to write". `fileText: null` means the target file does not exist.

Pinned messages (one array entry each): `Added <id>`, `Already installed: <id>`, `Removed <id>`, `Not installed: <id>`, `No longer available, removed: <id>`, `Updated <n> rule(s)`, `No anti-slop block found`.

- [ ] **Step 1: Write the failing tests**

```js
// test/commands.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadCatalog } from '../lib/catalog.mjs';
import { renderBlock, installedIds } from '../lib/block.mjs';
import { add, remove, update, resolveTargets, formatList, UnknownTargetError } from '../lib/commands.mjs';

const catalog = loadCatalog(fileURLToPath(new URL('./fixtures/rules/', import.meta.url)));

test('resolveTargets expands categories and normalizes path-like ids', () => {   // Review Focus 5
  assert.deepEqual(resolveTargets(['beta', 'alpha/one.md', 'alpha\\one', 'alpha/'], catalog),
    ['alpha/one', 'alpha/two', 'beta/three']);
  assert.throws(() => resolveTargets(['nope'], catalog), new UnknownTargetError('nope'));
  assert.throws(() => resolveTargets(['alpha/nope'], catalog), new UnknownTargetError('alpha/nope'));
});

test('add creates a file, skips installed rules, supports --all', () => {
  const r1 = add(null, ['alpha/one'], { all: false }, catalog);
  assert.equal(r1.text, renderBlock(['alpha/one'], catalog) + '\n');
  assert.deepEqual(r1.messages, ['Added alpha/one']);
  const r2 = add(r1.text, ['alpha'], { all: false }, catalog);
  assert.deepEqual(installedIds(r2.text), ['alpha/one', 'alpha/two']);
  assert.deepEqual(r2.messages, ['Already installed: alpha/one', 'Added alpha/two']);
  assert.deepEqual(installedIds(add('', [], { all: true }, catalog).text), ['alpha/one', 'alpha/two', 'beta/three']);
});

test('remove drops rules and the empty block, keeping user content', () => {
  const start = add('# Mine\n', ['alpha/one', 'beta'], { all: false }, catalog).text;
  const r = remove(start, ['beta/three', 'alpha/two'], catalog);
  assert.deepEqual(installedIds(r.text), ['alpha/one']);
  assert.deepEqual(r.messages, ['Not installed: alpha/two', 'Removed beta/three']);   // sorted by id
  assert.equal(remove(r.text, ['alpha'], catalog).text, '# Mine\n');
  assert.deepEqual(remove(null, ['alpha'], catalog), { text: null, messages: ['No anti-slop block found'] });
});

test('any write drops rules missing from the catalog; update re-renders', () => {
  const stale = add('', ['alpha/one'], { all: false }, catalog).text
    .replace('<!-- rule: alpha/one -->', '<!-- rule: alpha/one -->\n<!-- rule: gone/old -->');
  const r = update(stale, catalog);
  assert.deepEqual(installedIds(r.text), ['alpha/one']);
  assert.deepEqual(r.messages, ['No longer available, removed: gone/old', 'Updated 1 rule(s)']);
  assert.deepEqual(update('# Mine\n', catalog), { text: null, messages: ['No anti-slop block found'] });
});

test('CRLF target files stay CRLF', () => {                       // Review Focus 1
  const r = add('# Mine\r\n', ['alpha/two'], { all: false }, catalog);
  assert.ok(!/(?<!\r)\n/.test(r.text), 'every \\n is preceded by \\r');
  assert.deepEqual(installedIds(r.text.replaceAll('\r\n', '\n')), ['alpha/two']);
  assert.equal(remove(r.text, ['alpha/two'], catalog).text, '# Mine\r\n');
});

test('formatList shows titles, descriptions and install marks', () => {
  assert.equal(formatList(catalog, new Set(['alpha/one'])), [
    'Alpha rules (alpha) — Rules used by the tests.',
    '  [x] alpha/one  Rule one',
    '  [ ] alpha/two  Rule two!',
    '',
    'beta',
    '  [ ] beta/three  Rule three',
  ].join('\n'));
});
```

- [ ] **Step 2: Run to verify failure**

Run: `node --test test/commands.test.mjs`
Expected: FAIL — cannot find module `../lib/commands.mjs`.

- [ ] **Step 3: Implement `lib/commands.mjs`**

Target normalization: `\` → `/`, strip trailing `/` and `.md`; contains `/` → rule id, else category slug. Per-id messages are emitted in sorted id order. All three write commands share one private step: detect EOL (`\r\n` if the input contains it, else `\n`), normalize to LF, compute the next id list, drop ids missing from the catalog (emitting `No longer available, removed: <id>` first, in sorted order), call `renderBlock` (or `null` for an empty list) and `replaceBlock`, then restore the EOL. Category heading shown as `<title> (<slug>)` plus ` — <description>` when non-empty; just `<slug>` when the title equals the slug.

- [ ] **Step 4: Run to verify pass**

Run: `npm test`
Expected: all tests PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/commands.mjs test/commands.test.mjs
git commit -m "feat: add, remove, update and list commands"
```

---

### Task 4: CLI entry point

**Files:**
- Create: `lib/cli.mjs`, `bin/anti-slop.mjs`
- Test: `test/cli.test.mjs`

**Interfaces:**
- Consumes: `loadCatalog` (Task 1); `installedIds` (Task 2); `add`, `remove`, `update`, `formatList` and the error classes (Tasks 1–3).
- Produces: `main(argv: string[], io: { cwd: string, env: Record<string,string|undefined>, stdout: (s: string) => void, stderr: (s: string) => void }): number` (exit code). `bin/anti-slop.mjs` (with `#!/usr/bin/env node`) calls `process.exitCode = main(process.argv.slice(2), { cwd: process.cwd(), env: process.env, stdout: s => process.stdout.write(s + '\n'), stderr: s => process.stderr.write(s + '\n') })`.

Pinned behavior:
- Usage: `anti-slop <list|add|remove|update> [ids or categories...] [--all] [--file <path>]`. No command, `help`, `--help` → print usage, exit 0. Unknown command or flag (`node:util` `parseArgs`, `strict: true`) → `error: <message>` + usage on stderr, exit 1.
- `add` with no targets and no `--all` → `error: nothing to add; give rule ids, categories or --all`, exit 1.
- Rules directory: `env.ANTI_SLOP_RULES_DIR` if set, else `rules/` next to `lib/` (via `import.meta.url`).
- Catalog warnings → stderr as `warning: <text>`.
- Messages from commands → stdout, one per line. Then, if `text !== null` and differs from the current file content, write the file and print `Wrote <path as given or AGENTS.md>`; if `text` equals the current content, print `No changes`.
- `RuleFormatError`, `BlockFormatError` (prefix `Malformed anti-slop block in <file>: `), `UnknownTargetError`, and filesystem errors → `error: <message>` on stderr, exit 1, nothing written.
- Claude Code hint, after `add`/`update` when the target resolves to `<cwd>/AGENTS.md`, `<cwd>/CLAUDE.md` exists, and none of its trimmed lines equals `@AGENTS.md`: `Hint: CLAUDE.md exists here, so Claude Code does not read AGENTS.md. Add a line "@AGENTS.md" to CLAUDE.md, or install with --file CLAUDE.md.`

- [ ] **Step 1: Write the failing tests**

```js
// test/cli.test.mjs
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
});

test('unchanged content is not rewritten', () => {
  const { cwd } = run(['add', 'alpha/one']);
  assert.deepEqual(run(['add', 'alpha/one'], cwd).out, ['Already installed: alpha/one', 'No changes']);
});

test('errors exit 1 and write nothing', () => {
  const r = run(['add', 'nope']);
  assert.equal(r.code, 1);
  assert.ok(r.err.includes('error: Unknown rule or category: nope. Run "anti-slop list" to see what is available.'));
  assert.ok(!existsSync(join(r.cwd, 'AGENTS.md')));
  assert.equal(run(['add']).code, 1);
  assert.equal(run(['frobnicate']).code, 1);
  const bad = run(['list']);
  writeFileSync(join(bad.cwd, 'AGENTS.md'), '<!-- anti-slop:end -->\n');
  const m = run(['add', 'alpha/one'], bad.cwd);
  assert.equal(m.code, 1);
  assert.ok(m.err.includes('error: Malformed anti-slop block in AGENTS.md: end marker without start marker'));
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
```

- [ ] **Step 2: Run to verify failure**

Run: `node --test test/cli.test.mjs`
Expected: FAIL — cannot find module `../lib/cli.mjs`.

- [ ] **Step 3: Implement `lib/cli.mjs` and `bin/anti-slop.mjs`**

Read the target with `readFileSync(path, 'utf8')`, treating `ENOENT` as `null`; resolve `--file` against `io.cwd`. For `list`, the install marks come from `installedIds` of the target's LF-normalized content (empty set if missing or no block).

- [ ] **Step 4: Run to verify pass**

Run: `npm test`
Expected: all tests PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/cli.mjs bin/anti-slop.mjs test/cli.test.mjs
git commit -m "feat: anti-slop command-line interface"
```

---

### Task 5: Seed rules, repository rule check, README

**Files:**
- Create: `rules/code/README.md`, `rules/code/no-redundant-comments.md`
- Create: `rules/prose/README.md`, `rules/prose/no-filler-openers.md`
- Create: `rules/commits/README.md`, `rules/commits/no-vague-messages.md`
- Create: `README.md`
- Test: `test/repo-rules.test.mjs`

**Interfaces:**
- Consumes: `loadCatalog` (Task 1); `main` (Task 4).

- [ ] **Step 1: Write the failing test**

```js
// test/repo-rules.test.mjs — guards every rule added to the repository later
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCatalog } from '../lib/catalog.mjs';

const RULES = fileURLToPath(new URL('../rules/', import.meta.url));

test('every repository rule parses, with no warnings', () => {
  const c = loadCatalog(RULES);
  assert.deepEqual(c.warnings, []);
  assert.ok(c.rules.size >= 3);
});

test('every category has a README with a title', () => {
  for (const cat of loadCatalog(RULES).categories) {
    assert.ok(existsSync(join(RULES, cat.slug, 'README.md')), `${cat.slug}/README.md missing`);
    assert.notEqual(cat.title, cat.slug, `${cat.slug}/README.md needs a "# " title`);
  }
});
```

- [ ] **Step 2: Run to verify failure**

Run: `node --test test/repo-rules.test.mjs`
Expected: FAIL — `rules/` does not exist (ENOENT).

- [ ] **Step 3: Write the seed rules and category READMEs**

Category titles: `Code`, `Prose`, `Commit messages`, each with a one-paragraph description. Each rule follows the spec §5 format: title, a 1–3 sentence imperative directive, `## Why`, `## Examples` (bad/good), `## Sources` (a list; the seed rules may cite the spec as "Original to this repository" when there is no outside source). The commit rule's directive starts with "When writing a commit message, …".

- [ ] **Step 4: Write `README.md`**

Sections: what it is; quick start (`npx github:<account>/anti-slop list|add|remove|update`, `--all`, `--file`); which file each tool reads (`AGENTS.md` for all four; Claude Code only when there is no `CLAUDE.md` — then add `@AGENTS.md` to `CLAUDE.md` or use `--file CLAUDE.md`; do not install the same rules into both files, because Copilot and Grok read both); what the block looks like and that edits inside it are overwritten; adding a rule (file format, id = path, category README, `npm test` validates); sources and licensing (record every source under `## Sources`; prefer paraphrasing; copy verbatim only when the license allows, keeping the attribution).

- [ ] **Step 5: Run the full suite and a manual smoke test**

Run: `npm test`
Expected: all tests PASS.
Run (in a temporary directory): `node <repo>/bin/anti-slop.mjs add --all`, then `list`, then `remove commits`.
Expected: `AGENTS.md` contains headings `### Code`, `### Prose`, `### Commit messages` after `add --all`; `list` marks all three rules `[x]`; after `remove commits` the `### Commit messages` heading is gone.

- [ ] **Step 6: Commit**

```bash
git add rules/ README.md test/repo-rules.test.mjs
git commit -m "feat: seed rules and README"
```
