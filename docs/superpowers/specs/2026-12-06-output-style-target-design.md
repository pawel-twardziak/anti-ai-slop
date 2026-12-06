# Output style target for Claude Code

Status: approved 2026-12-06.

## Why

Rules installed into `AGENTS.md` or `CLAUDE.md` do not reach Claude Code's system prompt. Tested on Claude Code 2.1.337 (`claude -p`, clean directories with a unique marker per file, transcripts inspected):

- Claude Code loads `CLAUDE.md`, or `AGENTS.md` when there is no `CLAUDE.md`, or both when `CLAUDE.md` contains `@AGENTS.md`.
- The content goes into the **first user message**, inside a `<system-reminder>` block ("Codebase and user instructions are shown below…"). It is not in the system prompt. Later turns do not repeat it; it stays at the start of the conversation history.
- Two ways put text into the system prompt:
  - `claude --append-system-prompt-file <file>`: appended at the end of the default system prompt. Needs the flag on every start.
  - An output style (`.claude/output-styles/<name>.md` + `"outputStyle": "<name>"` in settings): sent in the system-role message under `# Output Style: <name>`. With `keep-coding-instructions: true` the default prompt stays, except its first sentence, which becomes "You are an interactive agent that helps users according to your "Output Style"…".
- `"appendSystemPrompt"` in `.claude/settings.json` has no effect.

The maintainer wants the rules in the system prompt, installed once, globally or per project.

## Goals

- `add`, `remove`, `update` and `list` can work on a Claude Code output style file instead of `AGENTS.md`, at project scope (`.claude/`) or user scope (`~/.claude/`).
- After installing, the style can be switched on in Claude Code settings, but only after the user confirms.
- `remove` restores the output style that was active before.
- Installing as an output style removes an existing anti-slop block from the project's `CLAUDE.md` and, after a question, `AGENTS.md`, so Claude Code does not get the rules twice.

## Non-goals

- Other tools. Output styles are Claude Code only; Codex, Copilot and Grok keep using `AGENTS.md`.
- The `--append-system-prompt-file` route. It gets a paragraph in the README, no CLI support.
- Merging rules into a user's existing custom output style. Only one style is active at a time; the CLI offers to switch, it does not combine.

## Anti-goals

- Changing any Claude Code setting without the user's confirmation (or `--yes`).
- Touching settings keys other than `outputStyle`.
- Losing the user's previous `outputStyle` on `remove`.
- Silently dropping Claude Code's coding instructions (a style without `keep-coding-instructions: true`).

## Approaches considered

1. **A. The CLI sets `outputStyle` itself.** One command and it works, but it edits a file it does not own and overwrites the user's chosen style without asking.
2. **B. The CLI only writes the style file** and prints a hint when the style is not active, like today's `@AGENTS.md` hint. Keeps "the CLI writes one file", but rules silently do nothing if the hint is ignored.
3. **C. The CLI asks, then sets `outputStyle` (chosen).** The convenience of A, without changing settings behind the user's back. Costs: the CLI becomes interactive when a terminal is present, it edits `settings.json`, and it has to remember the previous style for `remove`.

For project scope, `outputStyle` is written to `.claude/settings.json` (shared, committed) rather than `.claude/settings.local.json` (personal): a project install is meant for the whole team, as `AGENTS.md` is today, and the style file itself lives in the repository.

## Design

### Command line

New option `--output-style <project|user>`, accepted by every command; mutually exclusive with `--file` (usage error if both are given). New option `--yes`: confirm the settings change without asking.

| Scope | Style file | Settings file written |
|---|---|---|
| `project` | `<cwd>/.claude/output-styles/anti-slop.md` | `<cwd>/.claude/settings.json` |
| `user` | `<config>/output-styles/anti-slop.md` | `<config>/settings.json` |

`<config>` is `~/.claude` (from `os.homedir()`), or `$CLAUDE_CONFIG_DIR` when set. The CLI reads `homedir` and the environment through `io`, so tests never touch the real home directory.

Messages name the style file by its path relative to the current directory (project scope) or with `~` (user scope).

### Style file

```markdown
---
name: Anti-slop
description: Anti-slop rules (managed by anti-slop)
keep-coding-instructions: true
---

<!-- anti-slop:start v0.6.0 — managed by anti-slop; edits inside will be overwritten -->
## Anti-slop rules
…
<!-- anti-slop:end -->
```

- The body is the same managed block as in `AGENTS.md`; `findBlock`, `installedIds`, `replaceBlock` and `renderBlock` are reused unchanged. Text the user adds outside the block is kept.
- When the file does not exist (or is empty), `add` creates it with the frontmatter above.
- When the file exists but does not start with a `---` frontmatter, `add`/`update` prepend the standard frontmatter and keep the rest.
- When the file has frontmatter, it is left as it is. A small line-based reader (no YAML dependency) reads `name:` and `keep-coding-instructions:`. If `keep-coding-instructions` is not `true`, the CLI warns that Claude Code's coding instructions will be dropped. If `name` is set and is not `Anti-slop`, the CLI uses that name when checking and setting `outputStyle`; if `name` is missing, it uses the file name, `anti-slop`.
- `remove` that leaves no block, and nothing but the frontmatter and whitespace, deletes the file.

### Remembering the previous style

Inside the block, right after the start marker, one line records what `outputStyle` was before the CLI changed it:

```markdown
<!-- anti-slop:previous-output-style "Concise" -->
```

- The recorded value is the one in the settings file the CLI writes, not the effective value. Written only when the user confirmed a switch and that file had a different `outputStyle`. No line when that file had no `outputStyle` (then `remove` deletes the key, and the project goes back to inheriting from lower-precedence settings), or when the user declined.
- Kept across `add`, `remove` and `update` re-renders (the block renderer takes it as an optional value).
- The value is JSON-encoded, so any style name round-trips.

### Settings: reading, asking, writing

**Effective value.** Claude Code's precedence, highest first: `<cwd>/.claude/settings.local.json`, `<cwd>/.claude/settings.json`, `<config>/settings.json`. (Managed settings and CLI flags are out of scope.) The CLI reads all three that exist and takes the first `outputStyle` it finds.

**After `add` or `update`**, when the effective value is not the style's name:

- If a file with **higher** precedence than the one the CLI would write sets `outputStyle` (for project scope: `settings.local.json`; for user scope: either project file in the current directory), writing would not help. The CLI does not ask; it warns which file overrides it (e.g. `.claude/settings.local.json sets outputStyle to "Concise", which overrides .claude/settings.json`).
- Otherwise it asks on stderr, reading the answer from stdin, default No. A value set only in a lower-precedence file (e.g. `~/.claude/settings.json` during a project install) counts as "set to another style" in the question, but is not recorded as the previous value (see above):
  - not set: `Claude Code is not using the "Anti-slop" output style. Enable it in .claude/settings.json? [y/N]`
  - set to another style: `outputStyle is "Concise" in .claude/settings.json. Switch to "Anti-slop"? [y/N]`
- `--yes` answers yes without asking. Without a terminal on stdin and without `--yes`, it does not ask and prints the same text as a hint, ending with how to enable it by hand (`/config`, or the JSON line).
- On yes: set `outputStyle`, record the previous value in the block (see above), print `Wrote <settings file>`.

**After `remove`**, when the block is gone and the settings file the CLI would write has `outputStyle` equal to the style's name: restore the recorded previous value, or delete the key when there is none. No question: this undoes the CLI's own change. If the user has since changed `outputStyle` to something else, leave it.

**Invalid JSON.** All settings files are read before anything is written. If the file the CLI would write is not valid JSON, the command stops with an error and writes nothing at all (style file, settings, instruction files). A read-only settings file that is not valid JSON produces a warning and is treated as setting no `outputStyle`.

**Writing settings.json.** Parse with `JSON.parse`. Change only the `outputStyle` key and keep key order; serialize with the file's detected indentation (default 2 spaces), its line ending, and a trailing newline. Create the file (and `.claude/`) when missing. Formatting outside JSON's own rules (e.g. a different key spacing) may change; the README says so.

### Order of writes and failure

1. Style file (as today: write first, then report). Rules carried over from instruction files (next section) are part of this write.
2. Settings, only after the style file was written.
3. Instruction-file cleanup, only if the style is now the effective `outputStyle`.

If the settings write fails, the style file stays, nothing is cleaned up, and the error says the style is installed but not enabled.

### Removing an existing install from AGENTS.md / CLAUDE.md

Required by the maintainer: when the project already has anti-slop rules in an instruction file, installing them as an output style removes them from there, so Claude Code does not get them twice.

- Files checked for an anti-slop block: `<cwd>/CLAUDE.md`, `<cwd>/.claude/CLAUDE.md`, `<cwd>/AGENTS.md`; with user scope also `<config>/CLAUDE.md`. Both scopes check the current directory: with a user-scope style, Claude Code would still read those files here. Other projects are not searched.
- **Carry-over.** After `add`, and after `update` when the style file already has a block, rules from those blocks that are not in the style yet are added to the style, whatever the later answers are. Moving to the output style never loses a rule. `update` with no block in the style file still reports "No anti-slop block found" and touches nothing.
- **Cleanup happens only if the style is the effective `outputStyle` after this run** (it already was, or the user just confirmed the switch). If the style is not active (user declined, no terminal and no `--yes`, or overridden by a higher-precedence file), every block stays where it is, and the CLI says so: removing them would leave Claude Code with no rules at all.
- A removal takes out the whole block (`replaceBlock(text, null)`), keeps the rest of the file byte-for-byte, and prints `Removed anti-slop block from CLAUDE.md`.
- `CLAUDE.md` files: the block is removed without asking.
- `AGENTS.md`: Codex, Copilot and Grok also read it, so the CLI asks, **default yes**: `AGENTS.md also has anti-slop rules. Codex, Copilot and Grok read them from there. Remove them so Claude Code does not see them twice? [Y/n]`. `--yes` removes without asking. Without a terminal and without `--yes`, the block stays and the question is printed as a hint.
- The `AGENTS.md` question is skipped, and the block left alone, when Claude Code does not read `AGENTS.md` in this project: `<cwd>/CLAUDE.md` exists and has no `@AGENTS.md` line. Removing it then would only take rules away from the other tools.
- The existing `@AGENTS.md` hint is not printed with `--output-style`.
- Support for putting rules into the system prompts of Codex, Copilot and Grok is a separate, later piece of work. The README says so.

### `main` becomes async

Asking needs to wait for input. `main` returns `Promise<number>`; `io` gains `confirm(question) → Promise<boolean>`, `isTTY: boolean` and `homedir: string`. `bin/anti-slop.mjs` supplies them from `process` and `node:readline/promises`. Tests pass a stub `confirm`.

### README

- New section "Claude Code: rules in the system prompt": what the test showed (instruction files land in the first user message; output styles land in the system prompt), the `--output-style` commands, the confirmation, what `remove` restores, the one-active-style limit, that installing as an output style removes the block from `CLAUDE.md` and (after a question) `AGENTS.md`, and the `--append-system-prompt-file` alternative.
- The same section says plainly: output styles are Claude Code only; Codex, Copilot and Grok keep reading rules from `AGENTS.md`, and system-prompt support for them will come separately. Someone using those tools as well should answer "no" to the `AGENTS.md` question.
- The same section says what "active" means to the CLI: it only reads files (the style file and the `outputStyle` setting with Claude Code's precedence); it does not start Claude Code. Managed settings and launch flags such as `--settings` are not seen. The section tells the user how to check by hand in Claude Code that the style is in use.
- The "Which file to target" table gets a line pointing to that section.

## Left to the builder

- Exact wording of messages other than those quoted above.
- How the block renderer receives the previous-style value (parameter or post-processing).
- Test layout. Tests must cover: both scopes; confirm yes/no/`--yes`/no TTY; previous value recorded and restored; key deleted when there was none; override warning from `settings.local.json`; invalid JSON in settings; existing style file with custom frontmatter; file deleted on last `remove`; `--file` with `--output-style` is a usage error; block removed from `CLAUDE.md` without asking; `AGENTS.md` question answered yes/no/`--yes`/no TTY; `AGENTS.md` question skipped when `CLAUDE.md` does not import it; rules from instruction-file blocks carried into the style; no cleanup when the style is not active; lower-precedence value not recorded as previous; invalid JSON in a read-only settings file only warns; style file without frontmatter gets one prepended.
- Before release, verify by hand with real Claude Code: the user-scope style is picked up from `~/.claude/output-styles/`, and `$CLAUDE_CONFIG_DIR` is honoured.
