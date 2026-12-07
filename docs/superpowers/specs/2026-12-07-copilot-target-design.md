# Choosing the agent, and a Copilot target

Status: approved 2026-12-07.

## Why

The CLI installs rules into a file the user names (`AGENTS.md` by default, or `--file`), or into a Claude Code output style (`--output-style`). The user has to know which file or mechanism each tool reads. The maintainer wants the user to name the agent instead: Claude Code, GitHub Copilot, or all of them, with Grok and Codex to follow. The CLI then puts the rules where that agent reads them.

Claude Code already has its place (the output style). Copilot needs one: installing the output style asks whether to remove the anti-slop block from `AGENTS.md`, default yes, and Copilot reads `AGENTS.md`, so a yes leaves Copilot with no rules. Copilot has its own instruction files, which Claude Code does not read: `.github/copilot-instructions.md` in a repository and `~/.copilot/copilot-instructions.md` for the user.

Tested on Copilot CLI 1.0.121 (`copilot -p --log-level all`, clean repository with a unique marker per file, request body read from the log):

- `.github/copilot-instructions.md`, `AGENTS.md`, `CLAUDE.md` and `.github/instructions/*.instructions.md` (`applyTo: "**"`) are all sent in the **system prompt**. The first three are each wrapped in `<custom_instruction>`; the `.instructions.md` file is sent unwrapped, frontmatter included. No marker appears in the user message.
- A custom agent (`.github/agents/<name>.agent.md`, selected with `--agent`) is also in the system prompt, under `<agent_instructions>`, introduced as subordinate to the instructions above it. It has to be selected on every start, so it is no substitute for an output style.
- `copilot instruction list` lists the sources a session would load. With `COPILOT_HOME` set, it lists `$COPILOT_HOME/copilot-instructions.md` as a personal instruction.

Copilot therefore needs no system-prompt mechanism of its own: any instruction file already lands there. It needs a file of its own.

Which Copilot surface reads which file, according to GitHub's "custom instructions support" page (not tested here):

| Surface | `.github/copilot-instructions.md` | `AGENTS.md` | `CLAUDE.md` | personal `~/.copilot/…` |
|---|---|---|---|---|
| Copilot CLI | yes | yes | yes | yes |
| VS Code Chat | yes | yes | setting `chat.useClaudeMdFile` | yes (VS Code docs) |
| VS Code / Visual Studio code review | yes | no | no | no |
| github.com Chat | yes | no | no | no (has its own personal instructions) |
| github.com cloud agent and code review | yes | yes | yes | no |

Inline suggestions (completions as you type) read no instruction files.

## Goals

- An `--agent <claude|copilot|all>` option, with `--scope <project|user>`, for `add`, `remove`, `update` and `list`.
- `--agent claude` does what `--output-style` does today.
- `--agent copilot` works on `.github/copilot-instructions.md` (project) or `~/.copilot/copilot-instructions.md` / `$COPILOT_HOME/copilot-instructions.md` (user), carries over the rules already in `AGENTS.md` and `CLAUDE.md`, and offers to remove the block from `AGENTS.md`.
- `--agent all` installs for every agent that has a place of its own: today Claude Code and Copilot.
- Installing for Claude Code never takes rules away from a Copilot file the user set up.
- The README is organised around choosing the agent and explains Copilot.

## Non-goals

- Grok and Codex targets. They keep reading `AGENTS.md`; they are the next piece of work, and `all` picks them up when they exist.
- Path-specific `.github/instructions/*.instructions.md` files and Copilot custom agents.
- Organization and github.com personal instructions (set in the GitHub web UI, not in files).
- Changing what `--output-style` with `--scope user` does with the project's `AGENTS.md` (see "Left open").

## Anti-goals

- A rule disappearing from every file Copilot reads, whichever command removed it.
- Removing the block from `CLAUDE.md` while installing for Copilot: Claude Code may depend on it.
- Removing the block from `AGENTS.md` without the user's confirmation (or `--yes`).
- Breaking existing installs or scripts that use `--output-style` or `--file`.
- Touching text outside the anti-slop block in any file.

## Approaches considered

For keeping Copilot's rules when files are cleaned up:

1. **A. Warn only.** `--agent copilot` warns about blocks in `AGENTS.md` and `CLAUDE.md` and removes nothing. No tool can lose rules, but duplicates stay.
2. **B. Carry over and offer to remove (chosen by the maintainer).** As `--output-style` does: rules move into the Copilot file, then the CLI asks, default no, whether to remove the block from `AGENTS.md`.

For the Claude Code install removing blocks that Copilot also reads:

1. **a. Change the question text only.** Leaves a gap when the Copilot file holds fewer rules than the removed blocks.
2. **b. Compare rule sets and warn.** Needs a new question or a new default for the `CLAUDE.md` removal, which today happens without asking.
3. **c. Carry the rules into the Copilot file (chosen by the maintainer).** Before removing blocks, the Claude Code install adds the missing rules to an existing Copilot file. Rules move and are never lost, as with every other carry-over. The cost: a Claude Code command changes a Copilot file, only one the user already set up.

For `all` (chosen by the maintainer: the first):

1. **Only agents with a place of their own.** Today Claude Code and Copilot. `AGENTS.md` is not touched. Grok and Codex join when their targets exist.
2. **All four now.** `all` would also write `AGENTS.md` for Grok and Codex, and Copilot would see every rule twice until the next step.

## Design

### Command line

| Option | Values | Meaning |
|---|---|---|
| `--agent` | `claude`, `copilot`, `all` | install where that agent reads its rules |
| `--scope` | `project` (default), `user` | per project or for the user in every project |
| `--output-style` | `project`, `user` | kept: same as `--agent claude --scope <value>` |
| `--file` | path | unchanged: a plain instruction file, default `AGENTS.md` |
| `--yes` | | answer yes to every question |

- Without `--agent` and `--output-style`, the CLI works on `--file` / `AGENTS.md` exactly as today.
- Usage errors: `--agent` together with `--file` or `--output-style`; `--scope` without `--agent`; an unknown `--agent` or `--scope` value.
- The usage text lists `--agent` and `--scope`. `--output-style` stays in the usage text, described as the older spelling of `--agent claude`. My call: listed rather than hidden, so people with old scripts can still look it up.
- The `@AGENTS.md` hint is not printed with `--agent`, as with `--output-style` today.

### `--agent claude`

Everything `--output-style` does today (`docs/superpowers/specs/2026-12-06-output-style-target-design.md`), plus two changes:

**Carrying rules into the Copilot file before cleanup (variant c).** The cleanup step removes blocks from `CLAUDE.md`, `.claude/CLAUDE.md`, `AGENTS.md` and, in user scope, `~/.claude/CLAUDE.md`. Copilot reads two of those: `<cwd>/CLAUDE.md` and `<cwd>/AGENTS.md`.

- Copilot files: `<cwd>/.github/copilot-instructions.md` and the user Copilot file (see `--agent copilot`). A Copilot file "is set up" when it has an anti-slop block.
- If at least one Copilot file is set up, then just before a block is removed from `<cwd>/CLAUDE.md` or `<cwd>/AGENTS.md`, the rules from that block that no set-up Copilot file holds are added to one Copilot file: the project file if it is set up, else the user file. My call: the project file is the one the team shares, and adding to both would duplicate.
- Only blocks that are actually removed count. When the user answers no to the `AGENTS.md` question, nothing from `AGENTS.md` is carried.
- The Copilot file is written before the block is removed. If writing it fails, the block is not removed and the error says so.
- Ids the catalog no longer has are not carried.
- If no Copilot file is set up, nothing changes: the CLI does not create one.

**The `AGENTS.md` question names who keeps the rules.** Today: `AGENTS.md also has anti-slop rules. Codex, Copilot and Grok read them from there. Remove them so Claude Code does not see them twice? [Y/n]`. When a Copilot file is set up, Copilot is named as having its own file: `AGENTS.md also has anti-slop rules. Codex and Grok read them from there; Copilot has its own in .github/copilot-instructions.md. Remove them so Claude Code does not see them twice? [Y/n]` (with the user file's label when that is the one set up). Default yes, as today.

### `--agent copilot`

| Scope | File | Label in messages |
|---|---|---|
| `project` | `<cwd>/.github/copilot-instructions.md` | `.github/copilot-instructions.md` |
| `user` | `<copilot home>/copilot-instructions.md` | `~/.copilot/copilot-instructions.md`, or the full path when `COPILOT_HOME` is set |

`<copilot home>` is `$COPILOT_HOME` when set, else `~/.copilot` (from `io.homedir`).

**The file.** Plain Markdown, no frontmatter. The body is the same managed block as in `AGENTS.md`; `add`, `remove`, `update` and `formatList` from `lib/commands.mjs` are reused unchanged. Missing directories are created. Text outside the block is kept, so a file made by `copilot init` keeps its content. `remove` that leaves no block and nothing but whitespace deletes the file. My call: a file the CLI created should not stay behind empty.

**Carry-over.** Files checked for a block, in both scopes: `<cwd>/AGENTS.md` and `<cwd>/CLAUDE.md`, which Copilot CLI reads in this directory whichever scope the Copilot file has. `.claude/CLAUDE.md` is not checked: no Copilot source lists it (my call). After `add`, and after `update` when the Copilot file already has a block, rules from those blocks that are not in the Copilot file yet are added to it. Ids the catalog no longer has are not carried; as in `--output-style`, they are reported as `No longer available, removed: <id>` when the block that holds them is removed, and a block that stays keeps them silently. `update` with no block in the Copilot file reports `No anti-slop block found` and touches nothing. The Copilot file is written before anything is removed.

**`CLAUDE.md`** is never changed. If it has a block, the CLI prints a note that Copilot CLI reads both files and will see those rules twice, and that installing for Claude Code (`--agent claude`) moves them out of `CLAUDE.md`.

**`AGENTS.md`, project scope.** The CLI asks, **default no**:
`AGENTS.md also has anti-slop rules. Codex and Grok read them from there<, and so does Claude Code in this project>. Remove them so Copilot does not see them twice? [y/N]`
The Claude Code clause is added when Claude Code reads `AGENTS.md` here: there is no `<cwd>/CLAUDE.md`, or it has an `@AGENTS.md` line (`lacksAgentsImport`). My call: the user should see every tool that loses the rules.

- Yes: remove the whole block (`replaceBlock(text, null, eol)`), keep the rest of the file byte for byte, print `Removed anti-slop block from AGENTS.md`.
- No: the block stays and the same duplicate note as for `CLAUDE.md` is printed.
- `--yes` removes without asking. Without a terminal and without `--yes`, nothing is removed and the question is printed as a `Hint:` line.

**`AGENTS.md`, user scope.** No question and no removal; only the duplicate note. My call, after the builder check: `AGENTS.md` is shared with the team, and removing its block because one person has a user Copilot file would take the rules from teammates' Copilot, Codex, Grok and possibly Claude Code.

**Malformed blocks** in `AGENTS.md` or `CLAUDE.md` give a warning and that file is left alone.

**Both Copilot files at once.** Copilot loads the user file and the project file together. After `add` or `update`, if the other scope's Copilot file also has a block, the CLI prints a note that Copilot will see those rules twice in this project, and changes nothing (my call: the project file is shared with the team, the user file applies in every project).

`remove` and `list` do not read or change `AGENTS.md` or `CLAUDE.md`.

### `--agent all`

Runs the agents with a place of their own, in a fixed order: Copilot, then Claude Code. Copilot goes first so its carry-over picks up the rules from `AGENTS.md` before the Claude Code install removes that block.

- `add`, `remove` and `update` apply to each agent's file with the same scope. Each agent's output is introduced by a line naming it (for example `Copilot:` and `Claude Code:`).
- Within `all`, the Copilot step does not ask about `AGENTS.md`. The Claude Code step asks its own question (default yes, naming the Copilot file), so the user is asked about `AGENTS.md` once. My call: two questions about the same file in one command, with opposite defaults, would confuse.
- `list` prints one listing per agent, each headed with the agent and its file.
- If a step fails, the later steps do not run and the exit code is 1. My call: the Claude Code step relies on the Copilot step's carry-over.
- `--yes` answers every question in every step.

### Code layout

- A Copilot module (for example `lib/copilot.mjs`) with a run function like `runOutputStyle`.
- The variant c carry needs the Copilot file paths inside `lib/output-style.mjs`; Copilot scope resolution lives in one place and both modules use it.
- `main` in `lib/cli.mjs` maps `--output-style <s>` to agent `claude`, scope `s`, and dispatches per agent. Scope resolution reads `io.env.COPILOT_HOME`; `bin/anti-slop.mjs` already passes `process.env`.

### README

1. **Quick start** shows `--agent`:
   ```sh
   npx github:pawel-twardziak/anti-ai-slop add --all --agent all       # Claude Code and Copilot, this project
   npx github:pawel-twardziak/anti-ai-slop add --all --agent copilot --scope user
   ```
   and keeps the plain `AGENTS.md` commands for tools without a place of their own.
2. **"Which file to target" becomes "Choosing the agent".** A table: agent, `--agent` value, file per scope (Claude Code: output style; Copilot: `.github/copilot-instructions.md`, `~/.copilot/copilot-instructions.md`; Codex and Grok: `AGENTS.md` via the default target). What `all` covers today. The existing advice on `AGENTS.md` and `CLAUDE.md` stays for the plain-file mode, with Copilot's own file added to the duplicate warning.
3. **The Claude Code section** uses `--agent claude` in its commands and says `--output-style` still works. It describes the carry into a set-up Copilot file and the new wording of the `AGENTS.md` question. In "Limits", the sentence "Codex, Copilot and Grok keep reading rules from `AGENTS.md`; system-prompt support for them will come separately. If you use those tools as well, answer no to the `AGENTS.md` question." becomes: Copilot has its own file (link); Codex and Grok keep reading `AGENTS.md`, so with them answer no.
4. **New section "GitHub Copilot"**:
   - What the test showed: in Copilot CLI every instruction file, `AGENTS.md` included, is in the system prompt, so Copilot needs no output style; its own file keeps the rules when Claude Code moves to an output style.
   - The commands and `COPILOT_HOME`.
   - The surface table, shortened, with its source (GitHub docs); inline suggestions use no instructions.
   - Carry-over from `AGENTS.md` and `CLAUDE.md`; the `AGENTS.md` question (project scope, default no); no question in user scope; `CLAUDE.md` never changed.
   - Both Copilot files are read together.
   - How to check by hand: `copilot instruction list` in Copilot CLI; the Chat Debug view in VS Code (system prompt section).
5. **Usage examples** and option descriptions updated for `--agent`, `--scope` and the `--output-style` alias.

## Left open

- `--agent claude --scope user` (today `--output-style user`) also offers to remove the block from the project's `AGENTS.md`, default yes. That is the same team problem the Copilot user scope avoids. Out of scope here; the maintainer decides whether it changes.

## Left to the builder

- Exact wording of messages other than the two `AGENTS.md` questions.
- Whether helpers shared by the agent modules (`readOrNull`, reading instruction blocks) move to a shared module.
- Test layout. Tests must cover:
  - Options: `--agent` with `--file` or `--output-style`, `--scope` without `--agent`, and unknown values are usage errors; `--scope` defaults to `project`; `--output-style project|user` behaves as `--agent claude --scope project|user` (the existing output-style tests keep passing unchanged).
  - `--agent copilot`: both scopes; `COPILOT_HOME`; directories created; carry-over from `AGENTS.md` and `CLAUDE.md`; the project-scope `AGENTS.md` question answered yes, no, `--yes` and without a terminal; the Claude Code clause present and absent; no question in user scope; `CLAUDE.md` never changed and its note printed; malformed block warns; `update` with and without a block; `remove` of the last rule deletes a file with nothing else in it and keeps one with user text; `list`; the both-files note.
  - `--agent claude` with a set-up Copilot file: rules from removed `CLAUDE.md` and `AGENTS.md` blocks added to it; nothing carried from `AGENTS.md` after a no; project file preferred over the user file; no Copilot file created when none is set up; the question text with and without a set-up Copilot file; a failed Copilot write leaves the block in place.
  - `--agent all`: order (Copilot carry-over sees `AGENTS.md` before Claude Code removes it); one `AGENTS.md` question; `list` per agent; a failing step stops the rest with exit code 1.
- Before release, verify by hand with real Copilot CLI: `copilot instruction list` shows the project file, the user file under `~/.copilot`, and the file under `COPILOT_HOME`.
- Release as a minor version (new CLI feature; nothing removed).
