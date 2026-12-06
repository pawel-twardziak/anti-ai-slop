# Output Style Target Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `anti-slop <command> --output-style <project|user>` installs rules as a Claude Code output style, offers to switch `outputStyle` on (with confirmation), restores the previous style on `remove`, and moves existing rules out of `CLAUDE.md`/`AGENTS.md`.

**Architecture:** The style file body is the existing managed block, so `lib/block.mjs` and `lib/commands.mjs` are reused; the block gains one optional line recording the previous style. Two new pure modules handle settings JSON (`lib/settings.mjs`) and style-file frontmatter plus scope paths (`lib/style-file.mjs`). A new orchestration module (`lib/output-style.mjs`) runs the commands for `--output-style`; `lib/cli.mjs` becomes async and delegates to it.

**Tech Stack:** Node.js ≥ 22, ES modules, `node:test`, no dependencies.

**Spec:** `docs/superpowers/specs/2026-12-06-output-style-target-design.md`

## Global Constraints

- No runtime or dev dependencies (`package.json` has none; keep it so). No YAML parser: frontmatter is read line by line.
- Node `>=22`; CI runs on ubuntu, windows and macos (Node 22 and 24). Paths built with `node:path`; tests never touch the real home directory or real `~/.claude`.
- Style name `Anti-slop`; style file name `anti-slop.md`; frontmatter exactly:
  ```
  ---
  name: Anti-slop
  description: Anti-slop rules (managed by anti-slop)
  keep-coding-instructions: true
  ---
  ```
- Previous-style line, inside the block right after the start marker: `<!-- anti-slop:previous-output-style "Concise" -->` (value JSON-encoded).
- Questions, verbatim:
  - `Claude Code is not using the "Anti-slop" output style. Enable it in .claude/settings.json? [y/N]`
  - `outputStyle is "Concise" in .claude/settings.json. Switch to "Anti-slop"? [y/N]`
  - `AGENTS.md also has anti-slop rules. Codex, Copilot and Grok read them from there. Remove them so Claude Code does not see them twice? [Y/n]`
  (The settings file name and style names are substituted.)
- Settings precedence, highest first: `<cwd>/.claude/settings.local.json`, `<cwd>/.claude/settings.json`, `<config>/settings.json`. `<config>` = `$CLAUDE_CONFIG_DIR` if set, else `<homedir>/.claude`.
- The CLI never starts Claude Code; "active" means the effective `outputStyle` equals the style's name.
- Repository text (code, comments, README, commit messages) in English. Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. A Windows-edited `settings.json` with a UTF-8 BOM and CRLF: must parse, and keep CRLF and BOM when rewritten. → Task 2 test `BOM and CRLF survive a rewrite`.
2. `settings.json` whose top level is not an object (`[]`, `null`, `"x"`): treated as invalid JSON, not crashed on. → Task 2 test `non-object settings are invalid`.
3. Running `add --output-style project` a second time when the style is already active: no question, no previous-style line pointing at `Anti-slop` itself, `No changes`. → Task 5 test `second add asks nothing`.
4. A style file or instruction file with CRLF line endings: frontmatter still detected, block still removed byte-for-byte. → Task 3 test `CRLF frontmatter is detected`; Task 6 test `CRLF CLAUDE.md keeps its line endings`.
5. `remove --output-style` when no style file exists: `No anti-slop block found`, settings untouched, exit 0. → Task 7 test `remove without a style file changes nothing`.

---

### Task 1: Previous-style line in the block

**Files:**
- Modify: `lib/block.mjs`, `lib/commands.mjs` (`write()`)
- Test: `test/block.test.mjs`, `test/commands.test.mjs`

**Interfaces:**
- Produces (in `lib/block.mjs`):
  - `previousOutputStyle(text: string): string | null` — value of the previous-style line inside the block; `null` if no block or no line.
  - `withPreviousOutputStyle(text: string, value: string | null): string` — sets, replaces or (for `null`) removes that line in the existing block; text outside the block unchanged; uses the block's line ending; returns `text` unchanged when there is no block.
  - `renderBlock(ids, catalog, version = VERSION, previous = null)` — when `previous` is a string, emits the previous-style line right after the start marker.
- `commands.mjs` `write()` reads `previousOutputStyle(text)` before re-rendering and passes it to `renderBlock`, so `add`/`remove`/`update` keep the line.

- [ ] **Step 1: Write failing tests**

```js
// test/block.test.mjs
test('previous-style line round-trips through render and read', () => {
  const block = renderBlock(['alpha/one'], catalog, '9.9.9', 'Con"cise');
  assert.equal(block.split('\n')[1], '<!-- anti-slop:previous-output-style "Con\\"cise" -->');
  assert.equal(previousOutputStyle(block + '\n'), 'Con"cise');
  assert.equal(previousOutputStyle(renderBlock(['alpha/one'], catalog) + '\n'), null);
});
test('withPreviousOutputStyle sets, replaces and removes the line only inside the block', () => {
  const text = 'before\r\n\r\n' + renderBlock(['alpha/one'], catalog).replaceAll('\n', '\r\n') + '\r\nafter\r\n';
  const set = withPreviousOutputStyle(text, 'Concise');
  assert.equal(previousOutputStyle(set), 'Concise');
  assert.ok(set.includes('<!-- anti-slop:previous-output-style "Concise" -->\r\n'));
  assert.equal(previousOutputStyle(withPreviousOutputStyle(set, 'Learning')), 'Learning');
  assert.equal(withPreviousOutputStyle(set, null), text);
  assert.equal(withPreviousOutputStyle('no block\n', 'X'), 'no block\n');
});
// test/commands.test.mjs
test('add, remove and update keep the previous-style line', () => {
  let text = withPreviousOutputStyle(add(null, ['alpha/one'], { all: false }, catalog).text, 'Concise');
  text = add(text, ['beta'], { all: false }, catalog).text;
  text = remove(text, ['beta'], catalog).text;
  text = update(text, catalog).text;
  assert.equal(previousOutputStyle(text), 'Concise');
});
```
(`catalog` = the fixture catalog these test files already load.)

- [ ] **Step 2: Run `node --test test/block.test.mjs test/commands.test.mjs`** — Expected: FAIL, `previousOutputStyle` / `withPreviousOutputStyle` not exported.
- [ ] **Step 3: Implement the three functions and the `write()` change.** `installedIds` must keep ignoring the new line (its regex only matches `<!-- rule: … -->`).
- [ ] **Step 4: Run `npm test`** — Expected: all pass.
- [ ] **Step 5: Commit** `feat: record the previous output style in the managed block`

---

### Task 2: Settings JSON module

**Files:**
- Create: `lib/settings.mjs`
- Test: `test/settings.test.mjs`

**Interfaces:**
- Produces:
  - `class SettingsFormatError extends Error`
  - `parseSettings(text: string | null): object` — `null` → `{}`; strips a leading BOM; throws `SettingsFormatError` on invalid JSON or a non-object top level (array, null, primitive).
  - `setOutputStyle(text: string | null, value: string | null): string` — returns the new file text with only `outputStyle` changed: an existing key keeps its position, a new key goes last, `null` deletes it. Keeps a BOM if present; indentation = the first indented line's leading whitespace, default 2 spaces; line ending CRLF if the text has one, else LF; always ends with that line ending. `null` text means a new file.
  - `effectiveOutputStyle(layers: Array<{ data: object | null }>): { value: string, index: number } | null` — first layer (in the given order, highest precedence first) whose `data.outputStyle` is a string.

- [ ] **Step 1: Write failing tests**

```js
test('setOutputStyle adds, replaces and deletes only outputStyle', () => {
  const src = '{\n    "model": "x",\n    "outputStyle": "Concise",\n    "env": {}\n}\n';
  assert.equal(setOutputStyle(src, 'Anti-slop'), '{\n    "model": "x",\n    "outputStyle": "Anti-slop",\n    "env": {}\n}\n');
  assert.equal(setOutputStyle(src, null), '{\n    "model": "x",\n    "env": {}\n}\n');
  assert.equal(setOutputStyle(null, 'Anti-slop'), '{\n  "outputStyle": "Anti-slop"\n}\n');
  assert.equal(setOutputStyle('{"a":1}', 'S'), '{\n  "a": 1,\n  "outputStyle": "S"\n}\n');
});
test('BOM and CRLF survive a rewrite', () => {
  const out = setOutputStyle('﻿{\r\n  "a": 1\r\n}\r\n', 'S');
  assert.equal(out, '﻿{\r\n  "a": 1,\r\n  "outputStyle": "S"\r\n}\r\n');
  assert.deepEqual(parseSettings('﻿{"a":1}'), { a: 1 });
});
test('non-object settings are invalid', () => {
  for (const bad of ['[]', 'null', '"x"', '{', '']) assert.throws(() => parseSettings(bad), SettingsFormatError);
  assert.deepEqual(parseSettings(null), {});
});
test('effectiveOutputStyle takes the first layer that sets it', () => {
  assert.deepEqual(effectiveOutputStyle([{ data: {} }, { data: { outputStyle: 'A' } }, { data: { outputStyle: 'B' } }]), { value: 'A', index: 1 });
  assert.equal(effectiveOutputStyle([{ data: null }, { data: { outputStyle: 3 } }]), null);
});
```

- [ ] **Step 2: Run `node --test test/settings.test.mjs`** — Expected: FAIL, module missing.
- [ ] **Step 3: Implement `lib/settings.mjs`** (`JSON.stringify(obj, null, indent)` then line-ending conversion).
- [ ] **Step 4: Run `node --test test/settings.test.mjs`** — Expected: PASS.
- [ ] **Step 5: Commit** `feat: read and edit outputStyle in Claude Code settings files`

---

### Task 3: Style file frontmatter and scope paths

**Files:**
- Create: `lib/style-file.mjs`
- Test: `test/style-file.test.mjs`

**Interfaces:**
- Produces:
  - `STYLE_NAME = 'Anti-slop'`, `FRONTMATTER` (the exact text from Global Constraints, LF, ending with `---\n`).
  - `readFrontmatter(text: string): { present: boolean, name: string | null, keepCodingInstructions: boolean }` — frontmatter = first line `---` (after an optional BOM) up to the next `---` line; reads `name:` and `keep-coding-instructions:` (value `true` only); CRLF accepted.
  - `ensureFrontmatter(text: string | null): string` — `null`/empty/whitespace → `FRONTMATTER`; text without frontmatter → `FRONTMATTER + '\n' + text` (in the text's line ending); text with frontmatter → unchanged.
  - `styleName(text: string): string` — frontmatter `name`, else `'anti-slop'`.
  - `isEmptyStyle(text: string): boolean` — true when nothing but frontmatter and whitespace remains.
  - `resolveScope(scope: 'project' | 'user', { cwd, homedir, env }): Scope` where
    ```
    Scope = {
      stylePath, styleLabel,                 // file + how messages name it
      settings: Array<{ path, label }>,      // precedence order, highest first (3 entries)
      writeIndex: number,                    // 1 for project, 2 for user
      instructionFiles: Array<{ path, label, kind: 'claude' | 'agents' }>,
    }
    ```
    Labels: project-relative with `/` (`.claude/output-styles/anti-slop.md`, `.claude/settings.json`, `CLAUDE.md`, `.claude/CLAUDE.md`, `AGENTS.md`); files under `<config>` as `~/.claude/...` when `<config>` is the default, else the absolute path. `instructionFiles`: project → `CLAUDE.md`, `.claude/CLAUDE.md`, `AGENTS.md`; user → those plus `<config>/CLAUDE.md`.

- [ ] **Step 1: Write failing tests**

```js
test('ensureFrontmatter creates, prepends and keeps', () => {
  assert.equal(ensureFrontmatter(null), FRONTMATTER);
  assert.equal(ensureFrontmatter('body\n'), FRONTMATTER + '\nbody\n');
  const custom = '---\nname: Mine\n---\nx\n';
  assert.equal(ensureFrontmatter(custom), custom);
});
test('CRLF frontmatter is detected', () => {
  assert.deepEqual(readFrontmatter('---\r\nname: Mine\r\nkeep-coding-instructions: true\r\n---\r\n'), { present: true, name: 'Mine', keepCodingInstructions: true });
  assert.equal(styleName('---\ndescription: x\n---\n'), 'anti-slop');
  assert.equal(readFrontmatter('no fm').present, false);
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
  const u = resolveScope('user', { cwd: '/w', homedir: '/h', env: {} });
  assert.equal(u.styleLabel, '~/.claude/output-styles/anti-slop.md');
  assert.equal(u.writeIndex, 2);
  assert.deepEqual(u.instructionFiles.map((f) => f.label), ['CLAUDE.md', '.claude/CLAUDE.md', 'AGENTS.md', '~/.claude/CLAUDE.md']);
  assert.equal(resolveScope('user', { cwd: '/w', homedir: '/h', env: { CLAUDE_CONFIG_DIR: '/c' } }).stylePath, join('/c', 'output-styles', 'anti-slop.md'));
});
```

- [ ] **Step 2: Run `node --test test/style-file.test.mjs`** — Expected: FAIL, module missing.
- [ ] **Step 3: Implement `lib/style-file.mjs`.**
- [ ] **Step 4: Run `node --test test/style-file.test.mjs`** — Expected: PASS.
- [ ] **Step 5: Commit** `feat: style file frontmatter and output style scope paths`

---

### Task 4: Async `main` with confirm, TTY and home directory

**Files:**
- Modify: `lib/cli.mjs`, `bin/anti-slop.mjs`, `test/cli.test.mjs`

**Interfaces:**
- Produces: `main(argv, io): Promise<number>` with
  `io = { cwd, env, stdout, stderr, homedir: string, isTTY: boolean, confirm(question: string, defaultYes: boolean): Promise<boolean> }`.
- New options parsed: `--output-style <string>`, `--yes` (boolean). Usage errors: `--output-style` value not `project`/`user` → `error: --output-style must be "project" or "user"`; both `--file` and `--output-style` → `error: --file and --output-style cannot be used together`. With `--output-style` present, `main` calls `runOutputStyle` (Task 5); until then it may throw `not implemented`, untested.
- `bin/anti-slop.mjs`: `process.exitCode = await main(...)`, `homedir: os.homedir()`, `isTTY: Boolean(process.stdin.isTTY)`, `confirm` via `node:readline/promises` on stdin/stderr: empty answer → default, `y`/`yes` → true, `n`/`no` → false (case-insensitive), anything else → default.
- USAGE gains `--output-style <project|user>` and `--yes` lines.

- [ ] **Step 1: Update `test/cli.test.mjs`**: `run` becomes `async`, passes `homedir: mkdtempSync(...)`, `isTTY: false`, `confirm: async () => { throw new Error('unexpected question'); }`; every test `await`s it. Add:
```js
test('--output-style validation', async () => {
  const bad = await run(['list', '--output-style', 'global']);
  assert.equal(bad.code, 1);
  assert.ok(bad.err.includes('error: --output-style must be "project" or "user"'));
  const both = await run(['list', '--output-style', 'project', '--file', 'X.md']);
  assert.ok(both.err.includes('error: --file and --output-style cannot be used together'));
});
```
- [ ] **Step 2: Run `node --test test/cli.test.mjs`** — Expected: `--output-style validation` FAILs (`strict` parsing rejects the unknown option with a different message). Existing tests still pass, since awaiting a number is harmless.
- [ ] **Step 3: Implement the `main`/`bin` changes.**
- [ ] **Step 4: Run `npm test`** — Expected: all pass, including `bin/anti-slop.mjs runs as a process`.
- [ ] **Step 5: Commit** `refactor: make main async and add --output-style and --yes options`

---

### Task 5: `add`, `update`, `list` for the output style, with the settings question

**Files:**
- Create: `lib/output-style.mjs`
- Modify: `lib/cli.mjs` (delegate)
- Test: `test/output-style.test.mjs`

**Interfaces:**
- Consumes: Tasks 1–4.
- Produces: `runOutputStyle({ command, targets, all, yes, scope }, io, catalog): Promise<number>`.

Behaviour (spec sections "Style file", "Remembering the previous style", "Settings: reading, asking, writing", "Order of writes and failure"):
1. Read all three settings layers. Invalid JSON in the write layer → `error: <label> is not valid JSON: <message>`, exit 1, nothing written. Invalid elsewhere → `warning: <label> is not valid JSON; ignoring it`, layer treated as `{}`.
2. `list` → as today, from the style file.
3. `add`/`update` → compute the new style text with `commands.add`/`commands.update` (Task 6 adds carry-over), then `ensureFrontmatter`. `update` with no block → `No anti-slop block found`, nothing else happens.
4. Name = `styleName(newText)`. If frontmatter has no `keep-coding-instructions: true` → `warning: <styleLabel> has no "keep-coding-instructions: true"; Claude Code will drop its coding instructions`.
5. Decide (before writing): active already? / overridden by a layer with index < `writeIndex` → `warning: <label> sets outputStyle to "<v>", which overrides <write label>` / otherwise question (exact text in Global Constraints; "set to another style" when any layer sets a different value). `--yes` → yes without asking; `!isTTY` and no `--yes` → print the question text prefixed `Hint: ` plus ` To enable it by hand, run /config in Claude Code or set "outputStyle": "<name>" in <write label>.`, answer = no.
6. On yes: if the write layer's own `outputStyle` is a string ≠ name, `withPreviousOutputStyle(newText, thatValue)`.
7. Write style file (create dirs) → `Wrote <styleLabel>` / `No changes`; then on yes write settings → `Wrote <settings label>`. A failed settings write → `error: <message>. The style is installed in <styleLabel> but not enabled.`, exit 1.
8. Return whether the style is active after the run (Task 6 needs it).

Test helper in `test/output-style.test.mjs`:
```js
async function run(argv, { cwd = tmp(), homedir = tmp(), answers = [], isTTY = true } = {}) {
  const out = [], err = [], asked = [];
  const confirm = async (q, def) => { asked.push(q); return answers.length ? answers.shift() : def; };
  const code = await main(argv, { cwd, homedir, isTTY, confirm, env: { ANTI_SLOP_RULES_DIR: RULES }, stdout: (s) => out.push(s), stderr: (s) => err.push(s) });
  return { code, out, err, asked, cwd, homedir };
}
```

- [ ] **Step 1: Write failing tests**

```js
test('project add creates the style and enables it after yes', async () => {
  const r = await run(['add', 'alpha/one', '--output-style', 'project'], { answers: [true] });
  assert.equal(r.code, 0);
  assert.deepEqual(r.asked, ['Claude Code is not using the "Anti-slop" output style. Enable it in .claude/settings.json? [y/N]']);
  const style = readFileSync(join(r.cwd, '.claude/output-styles/anti-slop.md'), 'utf8');
  assert.ok(style.startsWith(FRONTMATTER));
  assert.match(style, /<!-- rule: alpha\/one -->/);
  assert.equal(previousOutputStyle(style), null);
  assert.deepEqual(JSON.parse(readFileSync(join(r.cwd, '.claude/settings.json'), 'utf8')), { outputStyle: 'Anti-slop' });
  assert.deepEqual(r.out, ['Added alpha/one', 'Wrote .claude/output-styles/anti-slop.md', 'Wrote .claude/settings.json']);
});
test('switching records the previous style; no leaves settings alone', async () => {
  const cwd = tmp(); mkdirSync(join(cwd, '.claude')); writeFileSync(join(cwd, '.claude/settings.json'), '{"outputStyle":"Concise"}');
  const no = await run(['add', 'alpha/one', '--output-style', 'project'], { cwd, answers: [false] });
  assert.deepEqual(no.asked, ['outputStyle is "Concise" in .claude/settings.json. Switch to "Anti-slop"? [y/N]']);
  assert.equal(readFileSync(join(cwd, '.claude/settings.json'), 'utf8'), '{"outputStyle":"Concise"}');
  await run(['add', 'alpha/two', '--output-style', 'project'], { cwd, answers: [true] });
  assert.equal(previousOutputStyle(readFileSync(join(cwd, '.claude/output-styles/anti-slop.md'), 'utf8')), 'Concise');
});
test('--yes skips the question; no TTY prints a hint and changes nothing', async () => {
  const y = await run(['add', 'alpha/one', '--output-style', 'project', '--yes']);
  assert.deepEqual(y.asked, []);
  assert.ok(existsSync(join(y.cwd, '.claude/settings.json')));
  const n = await run(['add', 'alpha/one', '--output-style', 'project'], { isTTY: false });
  assert.deepEqual(n.asked, []);
  assert.ok(!existsSync(join(n.cwd, '.claude/settings.json')));
  assert.ok(n.out.some((l) => l.startsWith('Hint: Claude Code is not using the "Anti-slop" output style.') && l.includes('/config')));
});
test('second add asks nothing', async () => {
  const first = await run(['add', 'alpha/one', '--output-style', 'project', '--yes']);
  const again = await run(['add', 'alpha/one', '--output-style', 'project'], { cwd: first.cwd });
  assert.deepEqual(again.asked, []);
  assert.deepEqual(again.out, ['Already installed: alpha/one', 'No changes']);
  assert.equal(previousOutputStyle(readFileSync(join(first.cwd, '.claude/output-styles/anti-slop.md'), 'utf8')), null);
});
test('settings.local.json override warns instead of asking', async () => { /* local sets "Concise": asked = [], err includes '.claude/settings.local.json sets outputStyle to "Concise", which overrides .claude/settings.json' */ });
test('user-level value is asked about but not recorded', async () => { /* homedir/.claude/settings.json = {"outputStyle":"Concise"}, project add, answer yes: question names "Concise"; previousOutputStyle(style) === null */ });
test('user scope writes under homedir', async () => { /* add --output-style user --yes: homedir/.claude/output-styles/anti-slop.md and homedir/.claude/settings.json exist; out includes 'Wrote ~/.claude/output-styles/anti-slop.md' */ });
test('invalid JSON in the write layer stops everything; elsewhere it warns', async () => { /* .claude/settings.json = '{' → code 1, no style file; ~/.claude/settings.json = '{' with project add --yes → code 0, err includes 'warning: ~/.claude/settings.json is not valid JSON; ignoring it' */ });
test('custom frontmatter name and missing keep-coding-instructions', async () => { /* pre-existing style '---\nname: Mine\n---\n' → settings gets "Mine"; err includes the keep-coding-instructions warning */ });
test('update without a style block does nothing; list reads the style file', async () => { /* update → out ['No anti-slop block found'], no files; after add, list --output-style project shows '[x] alpha/one' */ });
```
(Expand the commented tests with the assertions their comments state.)

- [ ] **Step 2: Run `node --test test/output-style.test.mjs`** — Expected: FAIL, `runOutputStyle` missing.
- [ ] **Step 3: Implement `lib/output-style.mjs` and the delegation in `main`.**
- [ ] **Step 4: Run `npm test`** — Expected: all pass.
- [ ] **Step 5: Commit** `feat: install rules as a Claude Code output style`

---

### Task 6: Carry-over from and cleanup of CLAUDE.md / AGENTS.md

**Files:**
- Modify: `lib/output-style.mjs`
- Test: `test/output-style.test.mjs`

**Interfaces:**
- Consumes: `scope.instructionFiles`, `installedIds`, `replaceBlock`, the "active after run" result from Task 5.

Behaviour (spec section "Removing an existing install from AGENTS.md / CLAUDE.md"):
- Before computing the style text: for each instruction file with a block, its ids that exist in the catalog and are not in the style are added (`add`; also after `update` when the style has a block). A malformed block in an instruction file → `warning: Malformed anti-slop block in <label>: <message>; leaving it alone`, file skipped.
- After the settings step, only if active:
  - `claude` files with a block → `replaceBlock(text, null, eol)`, write, `Removed anti-slop block from <label>`.
  - `AGENTS.md` with a block: skipped silently when `<cwd>/CLAUDE.md` exists without an `@AGENTS.md` line; else question `[Y/n]` (default yes), `--yes` → yes, no TTY → `Hint: ` + question text, kept.
- If not active and any instruction file has a block: `Kept anti-slop rules in <labels joined with ", ">: the "<name>" output style is not active.`
- The `@AGENTS.md` hint from `cli.mjs` is never printed with `--output-style`.

- [ ] **Step 1: Write failing tests**

```js
test('add moves rules out of CLAUDE.md and asks about AGENTS.md', async () => {
  const cwd = tmp();
  writeFileSync(join(cwd, 'CLAUDE.md'), '# Notes\n@AGENTS.md\n\n' + renderBlock(['alpha/two'], catalog) + '\n');
  writeFileSync(join(cwd, 'AGENTS.md'), renderBlock(['beta/three'], catalog) + '\n');
  const r = await run(['add', 'alpha/one', '--output-style', 'project'], { cwd, answers: [true, true] });
  const style = readFileSync(join(cwd, '.claude/output-styles/anti-slop.md'), 'utf8');
  assert.deepEqual(installedIds(style), ['alpha/one', 'alpha/two', 'beta/three']);
  assert.equal(readFileSync(join(cwd, 'CLAUDE.md'), 'utf8'), '# Notes\n@AGENTS.md\n');
  assert.equal(r.asked[1], 'AGENTS.md also has anti-slop rules. Codex, Copilot and Grok read them from there. Remove them so Claude Code does not see them twice? [Y/n]');
  assert.equal(readFileSync(join(cwd, 'AGENTS.md'), 'utf8'), '');
  assert.ok(r.out.includes('Removed anti-slop block from CLAUDE.md'));
});
test('no to AGENTS.md keeps it but still copies its rules', async () => { /* answers [true,false]: AGENTS.md unchanged, style has beta/three */ });
test('AGENTS.md question skipped when CLAUDE.md does not import it', async () => { /* CLAUDE.md '# Notes\n' + AGENTS.md block, --yes: asked = [], AGENTS.md unchanged */ });
test('nothing is cleaned when the style is not active', async () => { /* CLAUDE.md block, answers [false]: CLAUDE.md unchanged; out includes 'Kept anti-slop rules in CLAUDE.md: the "Anti-slop" output style is not active.' */ });
test('no TTY: --yes cleans everything; without --yes nothing is enabled or cleaned', async () => { /* CLAUDE.md with @AGENTS.md + blocks in both. isTTY false + --yes: both blocks removed. isTTY false without --yes: style not enabled, both files unchanged, 'Kept anti-slop rules in CLAUDE.md, AGENTS.md: …' printed */ });
test('style already active, no TTY: CLAUDE.md cleaned, AGENTS.md only hinted', async () => { /* settings.json already {"outputStyle":"Anti-slop"}, isTTY false, no --yes: CLAUDE.md block removed; AGENTS.md unchanged; out has 'Hint: AGENTS.md also has anti-slop rules…' */ });
test('.claude/CLAUDE.md and, for user scope, ~/.claude/CLAUDE.md are cleaned', async () => { /* blocks in both, add --output-style user --yes: both blocks gone */ });
test('CRLF CLAUDE.md keeps its line endings', async () => { /* CLAUDE.md '# N\r\n\r\n' + CRLF block + '\r\n' → after --yes exactly '# N\r\n' */ });
```

- [ ] **Step 2: Run `node --test test/output-style.test.mjs`** — Expected: new tests FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run `npm test`** — Expected: all pass.
- [ ] **Step 5: Commit** `feat: move existing rules from CLAUDE.md and AGENTS.md into the output style`

---

### Task 7: `remove` restores the previous style

**Files:**
- Modify: `lib/output-style.mjs`
- Test: `test/output-style.test.mjs`

Behaviour: `commands.remove` on the style file. If the result has no block: delete the file when `isEmptyStyle`, printing `Deleted <styleLabel>`, else write it; then, if the write layer's `outputStyle` equals the style's name, set it to `previousOutputStyle(old text)` or delete the key (`setOutputStyle(text, null)`), write, `Wrote <label>`. If the write layer's `outputStyle` is anything else, leave settings alone. No question in either case. If a block remains, settings are untouched.

- [ ] **Step 1: Write failing tests**

```js
test('remove --all restores the recorded style and deletes the file', async () => {
  const cwd = tmp(); mkdirSync(join(cwd, '.claude')); writeFileSync(join(cwd, '.claude/settings.json'), '{\n  "outputStyle": "Concise"\n}\n');
  await run(['add', 'alpha/one', '--output-style', 'project', '--yes'], { cwd });
  const r = await run(['remove', '--all', '--output-style', 'project'], { cwd });
  assert.deepEqual(r.asked, []);
  assert.ok(!existsSync(join(cwd, '.claude/output-styles/anti-slop.md')));
  assert.equal(readFileSync(join(cwd, '.claude/settings.json'), 'utf8'), '{\n  "outputStyle": "Concise"\n}\n');
  assert.deepEqual(r.out, ['Removed alpha/one', 'Deleted .claude/output-styles/anti-slop.md', 'Wrote .claude/settings.json']);
});
test('remove deletes the key when nothing was recorded', async () => { /* add --yes on empty project, remove --all: settings.json === '{}\n' */ });
test('remove leaves a style the user changed since', async () => { /* after add --yes, set outputStyle "Learning" by hand; remove --all: still "Learning" */ });
test('remove of some rules keeps settings', async () => { /* add alpha --yes, remove alpha/one: settings still "Anti-slop", file exists */ });
test('user text outside the block keeps the file', async () => { /* append 'my note\n' to style file, remove --all: file exists, contains 'my note', no block */ });
test('remove without a style file changes nothing', async () => { /* remove --all --output-style project: code 0, out ['No anti-slop block found'], no .claude dir */ });
```

- [ ] **Step 2: Run `node --test test/output-style.test.mjs`** — Expected: new tests FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run `npm test`** — Expected: all pass.
- [ ] **Step 5: Commit** `feat: restore the previous output style on remove`

---

### Task 8: README

**Files:**
- Modify: `README.md`, `test/cli.test.mjs` only if usage text assertions need it

Content (spec section "README"): new section `## Claude Code: rules in the system prompt` after "Which file to target", covering:
- What the test on Claude Code 2.1.337 showed: `CLAUDE.md`/`AGENTS.md` go into the first user message inside a `<system-reminder>`; an output style goes into the system prompt.
- Commands: `npx github:pawel-twardziak/anti-ai-slop add --all --output-style project` (and `user`), `--yes`.
- The questions, what is recorded, what `remove` restores.
- Moving from `CLAUDE.md`/`AGENTS.md`: rules carried into the style; `CLAUDE.md` block removed; `AGENTS.md` after a question; nothing removed while the style is not active.
- Output styles are Claude Code only; Codex, Copilot and Grok keep reading `AGENTS.md`; system-prompt support for them will come separately; users of those tools answer "no" to the `AGENTS.md` question.
- Only one output style is active at a time.
- "Active" is judged from files only; managed settings and launch flags such as `--settings` are not seen. To check by hand, run `/config` in Claude Code and look at the output style setting.
- `settings.json` is rewritten with its indentation and line endings, but other formatting may change.
- Alternative without the CLI: `claude --append-system-prompt-file AGENTS.md`.
- The "Which file to target" section gets one line pointing to the new section.

- [ ] **Step 1: Write the section.**
- [ ] **Step 2: Verify by hand** in a scratch project outside any `claude/s/<digits>/scratchpad` folder: `node bin/anti-slop.mjs add --all --output-style project --yes`, then `claude -p "Reply OK" --model haiku` and confirm `# Output Style: Anti-slop` appears in the system-role request in the session transcript; repeat with `--output-style user` using a temporary `CLAUDE_CONFIG_DIR` only if the maintainer agrees (it changes which Claude config is used). Delete the scratch project and its transcripts afterwards.
- [ ] **Step 3: Run `npm test`** — Expected: all pass.
- [ ] **Step 4: Commit** `docs: explain installing rules as a Claude Code output style`
