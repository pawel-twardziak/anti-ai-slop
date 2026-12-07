# Agent Option and Copilot Target Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `anti-slop <command> --agent <claude|copilot|all> [--scope <project|user>]` installs rules where each agent reads them: a Claude Code output style, or Copilot's `copilot-instructions.md`, with carry-over between files so no agent loses rules.

**Architecture:** File helpers shared by the agent modules move to `lib/files.mjs`. A new `lib/copilot.mjs` runs the commands on the Copilot file (same managed block, reusing `lib/commands.mjs`) and resolves Copilot paths for both itself and `lib/output-style.mjs`. `lib/output-style.mjs` gains the carry into a set-up Copilot file before cleanup. `lib/cli.mjs` parses `--agent`/`--scope`, maps `--output-style` onto them, and runs one or both agent modules.

**Tech Stack:** Node.js ≥ 22, ES modules, `node:test`, no dependencies.

**Spec:** `docs/superpowers/specs/2026-12-07-copilot-target-design.md`

## Global Constraints

- No runtime or dev dependencies. Node `>=22`; CI runs on ubuntu, windows and macos. Paths built with `node:path`; tests never touch the real home directory, `~/.claude` or `~/.copilot`.
- Copilot files: project `<cwd>/.github/copilot-instructions.md` (label `.github/copilot-instructions.md`); user `<copilot home>/copilot-instructions.md`, where `<copilot home>` is `$COPILOT_HOME` when set and non-empty, else `<homedir>/.copilot`; label `~/.copilot/copilot-instructions.md`, or the full path when `COPILOT_HOME` is set.
- A Copilot file is "set up" when it has an anti-slop block.
- Questions, verbatim:
  - Copilot, project scope: `AGENTS.md also has anti-slop rules. Codex and Grok read them from there. Remove them so Copilot does not see them twice? [y/N]`
  - Same, when Claude Code reads `AGENTS.md` here (no `<cwd>/CLAUDE.md`, or it has an `@AGENTS.md` line): `AGENTS.md also has anti-slop rules. Codex and Grok read them from there, and so does Claude Code in this project. Remove them so Copilot does not see them twice? [y/N]`
  - Claude Code, no Copilot file set up (unchanged): `AGENTS.md also has anti-slop rules. Codex, Copilot and Grok read them from there. Remove them so Claude Code does not see them twice? [Y/n]`
  - Claude Code, a Copilot file set up (`<label>` = the file the carry would write to): `AGENTS.md also has anti-slop rules. Codex and Grok read them from there; Copilot has its own in <label>. Remove them so Claude Code does not see them twice? [Y/n]`
- Without a terminal and without `--yes`, a question is printed as `Hint: <question without the [y/N] / [Y/n] suffix>` and answered no.
- Notes (stdout), verbatim:
  - `Note: CLAUDE.md also has anti-slop rules. Copilot CLI reads both files and will see them twice; installing for Claude Code (--agent claude) moves them out of CLAUDE.md.`
  - `Note: AGENTS.md also has anti-slop rules, so Copilot will see them twice.`
  - `Note: <other label> also has anti-slop rules. Copilot reads both files and will see them twice in this project.`
- Usage errors, verbatim: `--agent must be "claude", "copilot" or "all"`; `--scope must be "project" or "user"`; `--scope needs --agent`; `--agent cannot be used with --file or --output-style`. Existing `--file and --output-style cannot be used together` stays.
- `--agent all` runs Copilot, then Claude Code, each introduced by a line `Copilot:` / `Claude Code:`.
- Messages for carried rules into a Copilot file during a Claude Code install: `Added <id> to <label>`.
- Repository text in English. Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. `.github/copilot-instructions.md` made by `copilot init`, with text and no block: `add` appends the block and keeps the text; `remove --all` later keeps the file. → Task 2 test `user text in the Copilot file is kept`.
2. `COPILOT_HOME=""` (set but empty): treated as unset, file under `<homedir>/.copilot`. → Task 2 test `empty COPILOT_HOME means ~/.copilot`.
3. CRLF `AGENTS.md` whose block is removed by `--agent copilot`: the rest keeps CRLF byte for byte. → Task 3 test `CRLF AGENTS.md keeps its line endings`.
4. `update --agent all` when only the Claude Code style has a block: the Copilot step prints `No anti-slop block found`, the Claude Code step still runs, exit 0. → Task 5 test `update all with only a Claude block`.
5. `--agent claude --scope user` removing `~/.claude/CLAUDE.md`: those rules are not carried to Copilot (Copilot does not read that file); a malformed block in the Copilot file warns and counts as not set up. → Task 4 tests `user CLAUDE.md is not carried to Copilot` and `malformed Copilot block is not set up`.

---

### Task 1: Shared file helpers

**Files:**
- Create: `lib/files.mjs`
- Modify: `lib/output-style.mjs` (remove its `readOrNull`, `writeFile`, `readInstructionBlocks`; import them), `lib/cli.mjs` (import `readOrNull`)
- Test: `test/files.test.mjs`

**Interfaces:**
- Produces (`lib/files.mjs`):
  - `readOrNull(path: string): string | null` — `null` on ENOENT, rethrows other errors.
  - `writeFile(path: string, text: string): void` — creates parent directories.
  - `readInstructionBlocks(files: { path: string, label: string }[], io): { file, text: string, ids: string[] }[]` — files with a block; a malformed block prints `warning: Malformed anti-slop block in <label>: <message>; leaving it alone` and the file is skipped. (Moved unchanged from `lib/output-style.mjs`, now taking the file list instead of the scope.)

- [ ] **Step 1: Write failing tests** in `test/files.test.mjs`: `readOrNull returns null for a missing file`; `writeFile creates directories`; `readInstructionBlocks skips files without a block and warns on a malformed one` (asserts the returned `ids` and the exact warning).
- [ ] **Step 2: Run** `node --test test/files.test.mjs` — expect FAIL (module not found).
- [ ] **Step 3: Create `lib/files.mjs`** by moving the three functions; update imports in `lib/output-style.mjs` (call `readInstructionBlocks(scope.instructionFiles, io)`) and `lib/cli.mjs`.
- [ ] **Step 4: Run** `npm test` — expect all tests PASS, existing output-style tests unchanged.
- [ ] **Step 5: Commit** `refactor: move file helpers shared by agent targets into lib/files.mjs`.

### Task 2: `--agent` and `--scope` options; Copilot file for add, update, list, remove

**Files:**
- Create: `lib/copilot.mjs`
- Modify: `lib/cli.mjs` (options, validation, dispatch, usage text)
- Test: `test/copilot.test.mjs` (harness copied from `test/output-style.test.mjs`: `run`, `put`, `read`, `tmp`), `test/cli.test.mjs`

**Interfaces:**
- Consumes: `readOrNull`, `writeFile` from Task 1; `add`, `remove`, `update`, `formatList` from `lib/commands.mjs`.
- Produces (`lib/copilot.mjs`):
  - `resolveCopilotFile(scope: 'project' | 'user', { cwd, homedir, env }): { path: string, label: string }`
  - `runCopilot({ command, targets, all, yes, scope, askAgents = true }, io, catalog): Promise<number>` — exit code. `askAgents` is used in Task 3 and Task 5.
- `lib/cli.mjs`: `--output-style <s>` becomes agent `claude`, scope `s`; `--agent claude` calls `runOutputStyle({ command, targets, all, yes, scope }, io, catalog)` unchanged.

Usage text lines to add (keep the existing `--file`, `--yes` lines; replace the `--output-style` description):

```
  --agent <claude|copilot|all>
                           install where that agent reads its rules: claude = output style,
                           copilot = copilot-instructions.md, all = every agent with its own place
  --scope <project|user>   with --agent: this project (default) or your user configuration
  --output-style <project|user>
                           older spelling of --agent claude --scope <project|user>
```

- [ ] **Step 1: Write failing tests**
  - `test/cli.test.mjs`: each usage error from Global Constraints returns 1 with the exact message (`--agent codex`, `--scope team --agent copilot`, `--scope user` alone, `--agent copilot --file X.md`, `--agent claude --output-style project`); `--agent claude` writes `.claude/output-styles/anti-slop.md` like `--output-style project` (with `--yes`); `--scope` defaults to `project`.
  - `test/copilot.test.mjs`:
    - `project add creates .github/copilot-instructions.md`: `installedIds` = `['alpha/one']`, file has no frontmatter (does not start with `---`), out ends with `Wrote .github/copilot-instructions.md`, nothing asked.
    - `user add writes ~/.copilot/copilot-instructions.md`: file under `<homedir>/.copilot/`, label in out.
    - `COPILOT_HOME is honoured`: env `COPILOT_HOME=<tmp>`, file at `<tmp>/copilot-instructions.md`, out names the full path.
    - `empty COPILOT_HOME means ~/.copilot`.
    - `user text in the Copilot file is kept`: seed `# Repo notes\n`; after `add` the file starts with `# Repo notes\n`; after `remove --all` it equals `# Repo notes\n` and still exists.
    - `remove of the last rule deletes a file with nothing else`: out includes `Deleted .github/copilot-instructions.md`.
    - `list reads the Copilot file`: `[x] alpha/one`.
    - `update without a block reports and writes nothing`: out `['No anti-slop block found']`, no file created.
    - `malformed Copilot block is an error`: file `<!-- anti-slop:end -->
` → exit 1, stderr starts with `error: Malformed anti-slop block in .github/copilot-instructions.md`.
    - `no @AGENTS.md hint with --agent`: `CLAUDE.md` without `@AGENTS.md`, `add alpha/one --agent copilot` → no line starting with `Hint: CLAUDE.md exists here`.
- [ ] **Step 2: Run** `node --test test/cli.test.mjs test/copilot.test.mjs` — expect FAIL.
- [ ] **Step 3: Implement** `resolveCopilotFile` and `runCopilot` (add/update/list/remove only, no carry-over yet) in `lib/copilot.mjs`; parse and validate the options in `main`; dispatch `copilot` to `runCopilot`, `claude` to `runOutputStyle`. `remove` that leaves only whitespace deletes the file and prints `Deleted <label>`, as the output style does.
- [ ] **Step 4: Run** `npm test` — expect PASS.
- [ ] **Step 5: Commit** `feat: add --agent and --scope, with a Copilot instructions target`.

### Task 3: Copilot carry-over, AGENTS.md question and notes

**Files:**
- Modify: `lib/copilot.mjs`
- Test: `test/copilot.test.mjs`

**Interfaces:**
- Consumes: `readInstructionBlocks` (Task 1), `lacksAgentsImport` from `lib/style-file.mjs`, `replaceBlock` from `lib/block.mjs`.
- Produces: no new exports. `askAgents: false` skips the `AGENTS.md` question and removal (prints the `AGENTS.md` note instead).

Behaviour (spec, `--agent copilot`): after `add`, and after `update` when the Copilot file has a block, rules from blocks in `<cwd>/AGENTS.md` and `<cwd>/CLAUDE.md` missing from the Copilot file are added to it (catalog-unknown ids reported as `No longer available, removed: <id>`); the Copilot file is written first; then, project scope only and `askAgents` true, the `AGENTS.md` question (default no). Then the `CLAUDE.md` note when `CLAUDE.md` has a block, the `AGENTS.md` note when its block stays, and the both-files note when the other scope's Copilot file is set up. `remove` and `list` read neither instruction file.

- [ ] **Step 1: Write failing tests**
  - `carries rules from AGENTS.md and CLAUDE.md`: seed `CLAUDE.md` with `alpha/two`, `AGENTS.md` with `beta/three`; `add alpha/one --agent copilot` answering no → ids `['alpha/one', 'alpha/two', 'beta/three']`; `CLAUDE.md` byte-identical; both notes printed.
  - `AGENTS.md question, yes removes the block`: `asked[0]` equals the Claude-clause question when there is no `CLAUDE.md`; after yes `AGENTS.md` is `''` and out includes `Removed anti-slop block from AGENTS.md`.
  - `question without the Claude Code clause`: `CLAUDE.md` exists without `@AGENTS.md` → `asked[0]` is the short question.
  - `--yes removes without asking; no TTY hints and keeps`: `asked` empty in both; with no TTY out includes `Hint: AGENTS.md also has anti-slop rules. Codex and Grok read them from there. Remove them so Copilot does not see them twice?` (or the clause variant matching the seed).
  - `user scope never asks about AGENTS.md`: `--scope user --yes` → `AGENTS.md` unchanged, `AGENTS.md` note printed, rules carried.
  - `CRLF AGENTS.md keeps its line endings`: `'# N\r\n\r\n' + block(CRLF) + '\r\n'` → `'# N\r\n'` after yes.
  - `malformed AGENTS.md block warns and is left alone`.
  - `update carries only when the Copilot file has a block`.
  - `both Copilot files note`: set up the user file, run project `add` → out includes `Note: ~/.copilot/copilot-instructions.md also has anti-slop rules. Copilot reads both files and will see them twice in this project.`
  - `remove does not touch AGENTS.md or CLAUDE.md`.
- [ ] **Step 2: Run** `node --test test/copilot.test.mjs` — expect the new tests FAIL.
- [ ] **Step 3: Implement** the behaviour above in `runCopilot`.
- [ ] **Step 4: Run** `npm test` — expect PASS.
- [ ] **Step 5: Commit** `feat: carry rules into the Copilot file and offer to remove them from AGENTS.md`.

### Task 4: Claude Code install keeps Copilot's rules (variant c)

**Files:**
- Modify: `lib/style-file.mjs` (`resolveScope`: mark `<cwd>/CLAUDE.md` and `<cwd>/AGENTS.md` entries with `copilotReads: true`), `lib/output-style.mjs` (`cleanInstructionFiles`, `installOutputStyle`)
- Test: `test/output-style.test.mjs`

**Interfaces:**
- Consumes: `resolveCopilotFile` (Task 2), `readInstructionBlocks`, `writeFile` (Task 1), `add` from `lib/commands.mjs`.
- Produces: `cleanInstructionFiles(blocks, { yes }, io, catalog, copilot): Promise<boolean>` — `false` when a Copilot write failed; `installOutputStyle` then returns code 1. `copilot` is the list of set-up Copilot files (project first), read together with the instruction blocks, before any question is asked.

Behaviour: before removing a block from a `copilotReads` file, ids in that block that the catalog has and no set-up Copilot file holds are added to the first set-up Copilot file (project if set up, else user), written immediately, one `Added <id> to <label>` per id; the in-memory ids of that file are updated so the next block does not add them again. On write failure: `error: <message>. The anti-slop block in <file label> was not removed.`, skip that removal, continue with other files, return `false`. A block that stays (answer no, hint) carries nothing. The `AGENTS.md` question uses the set-up variant from Global Constraints when any Copilot file is set up. Identify files by `copilotReads`, not by comparing paths.

- [ ] **Step 1: Write failing tests**
  - `rules from removed blocks go to the set-up Copilot file`: Copilot project file with `alpha/one`; `seed` (CLAUDE.md `alpha/two`, AGENTS.md `beta/three`); `add alpha/one --output-style project` answers `[true, true]` → Copilot ids `['alpha/one', 'alpha/two', 'beta/three']`; out includes `Added alpha/two to .github/copilot-instructions.md`; `asked[1]` is the set-up variant naming `.github/copilot-instructions.md`.
  - `no to AGENTS.md carries nothing from it`: answers `[true, false]` → Copilot ids `['alpha/one', 'alpha/two']`.
  - `project Copilot file preferred over the user file`: both set up; carried ids land only in the project file.
  - `no Copilot file is created when none is set up`: the existing `seed` tests; additionally assert `.github/copilot-instructions.md` does not exist and `asked[1] === Q_AGENTS` (unchanged text).
  - `user CLAUDE.md is not carried to Copilot`: Copilot user file set up, `~/.claude/CLAUDE.md` with `alpha/two`, `--output-style user --yes` → Copilot file has no `alpha/two`; the `~/.claude/CLAUDE.md` block is removed.
  - `malformed Copilot block is not set up`: Copilot file `<!-- anti-slop:end -->\n` → warning printed, `asked[1] === Q_AGENTS`, file unchanged.
  - `a failed Copilot write keeps the block`: Copilot file set up; the `confirm` stub, on the first question, replaces `.github/copilot-instructions.md` with a directory (same technique as `a failed settings write reports the style as installed but not enabled`) → exit 1, `CLAUDE.md` still has its block, stderr line ends with `The anti-slop block in CLAUDE.md was not removed.`
- [ ] **Step 2: Run** `node --test test/output-style.test.mjs` — expect the new tests FAIL, existing ones PASS.
- [ ] **Step 3: Implement** as described.
- [ ] **Step 4: Run** `npm test` — expect PASS.
- [ ] **Step 5: Commit** `feat: keep Copilot's rules when the Claude Code install cleans up instruction files`.

### Task 5: `--agent all`

**Files:**
- Modify: `lib/cli.mjs`
- Test: `test/cli.test.mjs` (or a new `test/agents.test.mjs` with the `run` harness that supports `answers`)

**Interfaces:**
- Consumes: `runCopilot` with `askAgents: false` (Tasks 2–3), `runOutputStyle` (Task 4).
- Produces: none.

Behaviour: for `add`, `remove`, `update`: print `Copilot:`, run Copilot (`askAgents: false`); if it returned non-zero, stop with 1; print `Claude Code:`, run Claude Code. For `list`: `Copilot (<label>):` then its listing, a blank line, `Claude Code (<style label>):` then its listing (labels from `resolveCopilotFile` and `resolveScope`).

- [ ] **Step 1: Write failing tests**
  - `add all carries AGENTS.md into Copilot before Claude Code removes it`: seed `AGENTS.md` with `beta/three` and no `CLAUDE.md`; `add alpha/one --agent all --yes` → Copilot ids `['alpha/one', 'beta/three']`, style ids include `beta/three`, `AGENTS.md` is `''`; out starts with `Copilot:` and contains `Claude Code:` after it.
  - `one AGENTS.md question`: TTY, answers `[true, true]` → `asked` has exactly one `AGENTS.md` question, the Claude Code set-up variant naming `.github/copilot-instructions.md`.
  - `update all with only a Claude block`: exit 0, out contains `No anti-slop block found` after `Copilot:`, then `Claude Code:` and `Updated 1 rule(s)`.
  - `list all shows both files`: lines `Copilot (.github/copilot-instructions.md):` and `Claude Code (.claude/output-styles/anti-slop.md):`.
  - `a failing Copilot step stops the run`: `.github/copilot-instructions.md` holds a malformed block (`<!-- anti-slop:end -->\n`) → exit 1, no `Claude Code:` line, no style file.
- [ ] **Step 2: Run** the test file — expect FAIL.
- [ ] **Step 3: Implement** in `main`.
- [ ] **Step 4: Run** `npm test` — expect PASS.
- [ ] **Step 5: Commit** `feat: add --agent all for Claude Code and Copilot`.

### Task 6: README

**Files:**
- Modify: `README.md`

Changes, per spec section "README":

1. Quick start: add `add --all --agent all` and `add --all --agent copilot --scope user`; keep the plain `AGENTS.md` lines; the `--file` paragraph mentions `--agent` as the alternative.
2. "Which file to target" becomes "Choosing the agent": table of agent, `--agent` value, project file, user file (Claude Code: `.claude/output-styles/anti-slop.md`, `~/.claude/output-styles/anti-slop.md`; Copilot: `.github/copilot-instructions.md`, `~/.copilot/copilot-instructions.md`; Codex and Grok: `AGENTS.md` through the default target, no `--agent` value yet). What `all` covers today. Existing `AGENTS.md`/`CLAUDE.md` advice kept; the duplicate warning adds that Copilot also reads its own file.
3. Claude Code section: commands use `--agent claude [--scope user]`; one sentence that `--output-style project|user` still works; carry into a set-up Copilot file before cleanup; the new `AGENTS.md` question variant. "Limits": replace the sentence quoted in the spec with: Copilot has its own file (link to the Copilot section); Codex and Grok keep reading `AGENTS.md`, so with them answer no.
4. New section "GitHub Copilot" after the Claude Code section, with the content listed in the spec (test result on Copilot CLI 1.0.121, commands and `COPILOT_HOME`, shortened surface table credited to GitHub's "custom instructions support" page, inline suggestions use no instructions, carry-over and the `AGENTS.md` question rules, both Copilot files read together, checking with `copilot instruction list` and the VS Code Chat Debug view).
5. Every command in the README that the CLI changes runs as written.

- [ ] **Step 1: Edit** `README.md` as above, following the anti-slop rules in the output style (plain headings, no em dashes outside code).
- [ ] **Step 2: Verify** every README command that uses `--agent` against a temp directory with `node bin/anti-slop.mjs …` (with `HOME`/`USERPROFILE` and `COPILOT_HOME` pointed at a temp directory for user scope) and check the output matches what the README says.
- [ ] **Step 3: Run** `npm test` — expect PASS.
- [ ] **Step 4: Commit** `docs: explain choosing the agent and the Copilot instructions file`.

### Task 7: Check with real Copilot CLI

Not a code task; needs Copilot CLI on the machine.

- [ ] **Step 1:** In a temp git repository, run `node <repo>/bin/anti-slop.mjs add --all --agent copilot` and `copilot instruction list` → `.github/copilot-instructions.md` listed under repository instructions.
- [ ] **Step 2:** With `COPILOT_HOME=<tmp>`, run `add --all --agent copilot --scope user` and `copilot instruction list` → `<tmp>/copilot-instructions.md` listed under personal instructions.
- [ ] **Step 3:** Report the output; no commit. Releasing is the maintainer's step: a minor version (new CLI feature, nothing removed).
