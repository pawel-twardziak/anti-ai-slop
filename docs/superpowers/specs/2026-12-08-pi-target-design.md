# A Pi target, and agent descriptions shared by the targets

Status: approved 2026-12-08.

## Why

The CLI installs rules where each agent reads them: `--agent claude` (output style), `--agent copilot` (`copilot-instructions.md`), `--agent all` for both. The Copilot spec (`2026-12-07-copilot-target-design.md`) planned more agents to follow, with `all` picking them up. The maintainer uses Pi (pi.dev, `@earendil-works/pi-coding-agent`) and wants it as the next agent with a file of its own.

Pi reads `AGENTS.md` and `CLAUDE.md`, so today it gets the rules only from a block in `AGENTS.md` or `CLAUDE.md`. Installing for Claude Code offers to remove the `AGENTS.md` block (default yes), and installing for Copilot offers the same (default no). Either answer of yes takes the rules away from Pi.

### How Pi 1.8.0 reads instructions

From the documentation and code installed with Pi 1.8.0 (`docs/configuration.md`, `docs/security.md`, `dist/core/resource-loader.js`), not tested yet:

- `APPEND_SYSTEM.md` is added to Pi's system prompt as an `<addendum>` section, before the `<project_context>` section that holds the context files. `SYSTEM.md` replaces Pi's whole default prompt and is not a candidate.
- Two locations: `<cwd>/.pi/APPEND_SYSTEM.md` (project) and `<agent dir>/APPEND_SYSTEM.md` (user). The agent directory is `$PI_CODING_AGENT_DIR` when set, else `~/.pi/agent`; the `--agent-dir` command-line option overrides both.
- Pi loads one of the two, never both: the project file when the project is trusted and the file exists, else the user file (`discoverAppendSystemPromptFile`). The project file is looked up in the working directory only, not in parent directories.
- `.pi/APPEND_SYSTEM.md` is a resource protected by project trust: when Pi finds it, Pi asks for a trust decision (default setting `defaultProjectTrust: "ask"`). Context files load without trust.
- `--append-system-prompt` on the command line replaces the discovered file.
- Context files: Pi loads one file per directory, the first that exists of `AGENTS.override.md`, `AGENTS.md`, `AGENTS.MD`, `CLAUDE.md`, `CLAUDE.MD` (`loadContextFileFromDir`), from the agent directory, the working directory and its parent directories. So in `<cwd>`, Pi reads `AGENTS.md` unless `AGENTS.override.md` exists, and reads `CLAUDE.md` only when no `AGENTS.override.md`, `AGENTS.md` or `AGENTS.MD` exists.

## Goals

- `--agent pi` with `--scope project|user` for `add`, `remove`, `update` and `list`, working on Pi's `APPEND_SYSTEM.md`.
- Pi joins `--agent all`, which stays the default.
- One description per agent of which files it loads, used by every target to decide what to carry over, what to ask and what to note. Adding Pi does not mean teaching each existing module about Pi separately.
- No command takes rules away from Copilot or Pi when that agent has its own file set up: before a block is removed from `AGENTS.md` or `CLAUDE.md`, its rules are carried into the set-up files of the other described agents that read that file. Claude Code is protected as today: when Copilot or Pi offers to remove the `AGENTS.md` block, the question names Claude Code as a reader, and nothing is carried into the output style (my call, after the builder check: carrying into the output style would bring its frontmatter, its setting and the question whether it is active into the shared rule; the Copilot spec chose the same).
- The README explains Pi as it explains Copilot.

## Non-goals

- Detecting which agents a user has installed and limiting `all` to them. The maintainer plans it as separate work.
- Codex and Grok targets.
- `SYSTEM.md`, Pi skills, prompt templates and extensions.
- Blocks in Pi's global context file (`~/.pi/agent/AGENTS.md`) or in `AGENTS.md` files of parent directories.
- `AGENTS.override.md`, `AGENTS.MD` and `CLAUDE.MD` as files the CLI changes. They count only where they decide which file Pi reads.

## Anti-goals

- A rule disappearing from every file Copilot or Pi reads, whichever command removed it (extends the Copilot anti-goal to Pi).
- Removing the block from `CLAUDE.md` while installing for Pi or Copilot.
- Removing the block from `AGENTS.md` without the user's confirmation (or `--yes`).
- Copying rules from the user's personal Pi file into the project's `.pi/APPEND_SYSTEM.md`, which the team shares.
- Changing behaviour for users who do not use Pi beyond the new `.pi/APPEND_SYSTEM.md` from `all`, the wording of the `AGENTS.md` questions and notes, and the keep rule in `all update` (see `--agent all`).
- Touching text outside the anti-slop block in any file.

## Approaches considered

For where Pi's rules go (chosen: `APPEND_SYSTEM.md`):

1. **`APPEND_SYSTEM.md`.** In the system prompt, next to Pi's own instructions; plain Markdown.
2. **`SYSTEM.md`.** Replaces Pi's default prompt, so installing rules would remove Pi's built-in instructions.
3. **A skill.** Pi puts only the skill description in the prompt and loads the body on demand, so the rules would not apply all the time.
4. **An extension.** TypeScript to maintain where a Markdown file does the job.

For `all` (chosen by the maintainer: the first):

1. **Pi always in `all`.** Follows the Copilot spec's rule that `all` covers every agent with a place of its own. `anti-slop add --all` creates `.pi/APPEND_SYSTEM.md` in every project, also for people who do not use Pi.
2. **Pi in `all` only when detected.** Deferred to the agent-detection work.
3. **Pi only with `--agent pi`.**

For the code (chosen by the maintainer: B):

1. **A. Copy the Copilot module.** `lib/pi.mjs` copied from `lib/copilot.mjs`, plus `carryToPi` and `keepForPi` next to the Copilot versions in `lib/output-style.mjs`, plus Pi handling in `lib/copilot.mjs`. Least change now; every carry rule is written per pair of agents, and each further agent multiplies the cases.
2. **B. Shared agent descriptions.** A table of agents with their files and what they read; Copilot and Pi share one runner for a plain Markdown file; one carry rule for every agent. Costs a refactor of `lib/copilot.mjs` and part of `lib/output-style.mjs`; the abstraction has two users from the start.
3. **C. Pi without carry-over.** Rejected: `--agent claude` with a yes to the `AGENTS.md` question would take the rules from Pi without a warning.

## Design

### Pi files

| Scope | File | Label in messages |
|---|---|---|
| `project` | `<cwd>/.pi/APPEND_SYSTEM.md` | `.pi/APPEND_SYSTEM.md` |
| `user` | `<agent dir>/APPEND_SYSTEM.md` | `~/.pi/agent/APPEND_SYSTEM.md`, or the full path when `PI_CODING_AGENT_DIR` is set |

`<agent dir>` is `$PI_CODING_AGENT_DIR` when set, else `<homedir>/.pi/agent`. The file is plain Markdown with the same managed block as `AGENTS.md`, no frontmatter. Missing directories are created. Text outside the block is kept. `remove` that leaves nothing but whitespace deletes the file, as for Copilot.

### Agent descriptions

One module (for example `lib/agents.mjs`) describes each agent with a file of its own. Every target uses it; no target names another agent in its own code.

For each agent:

- `id` and `name`: `copilot` / `Copilot`, `pi` / `Pi`.
- `resolveFile(scope, places)`: path and label of its file for a scope (Copilot: as today; Pi: the table above).
- `loadedFiles(places)`: the agent's own files that apply in this project, in carry-target order.
  - Copilot: the project file and the user file (Copilot loads both).
  - Pi: the project file if it exists, else the user file. This assumes the project is trusted; the README says what happens when it is not.
- `reads(name, cwd)`: whether the agent reads `<cwd>/AGENTS.md` or `<cwd>/CLAUDE.md`.
  - Copilot: both, always.
  - Pi: `AGENTS.md` unless `<cwd>/AGENTS.override.md` exists; `CLAUDE.md` unless `<cwd>/AGENTS.override.md`, `<cwd>/AGENTS.md` or `<cwd>/AGENTS.MD` exists. On a case-insensitive file system `AGENTS.MD` is `AGENTS.md`; checking with `existsSync` gives the right answer on both kinds.
- How its two scopes combine, for the notes after `add` and `update` (see "Notes about the other scope").

Claude Code keeps its own logic for which files it reads (`resolveScope`, `lacksAgentsImport`) and its cleanup; it uses the descriptions only to protect the other agents.

An agent **is set up** in this project when one of its `loadedFiles` has an anti-slop block. Its **carry target** is the first of its `loadedFiles` that has a block.

Codex and Grok have no description; they appear only in question text as readers of `AGENTS.md`.

### One rule for carrying before removal

Whenever any target is about to remove the block from `<cwd>/AGENTS.md` or `<cwd>/CLAUDE.md`, then for each agent other than the one running that `reads` the file and is set up: the rules from the block that none of that agent's loaded files holds are added to its carry target, reported as `Added <id> to <label>`. The carry targets are written before the block is removed. If a write fails, the block is not removed and the error says so (exit code 1). Ids the catalog no longer has are not carried.

This replaces `carryToCopilot` and the `copilotReads` flag in `lib/output-style.mjs`; the Copilot behaviour it covers today stays the same.

### The `AGENTS.md` questions

Both questions name who reads the rules from `AGENTS.md` and who has its own file. Readers, in this order: Codex, Grok (always), then each described agent that `reads` `AGENTS.md` and is not set up, then Claude Code when it reads `AGENTS.md` here (only in the Copilot and Pi questions). Agents that read `AGENTS.md` and are set up are named with their carry target. The running agent is named in neither list.

Claude Code question, default yes:
`AGENTS.md also has anti-slop rules. <readers> read them from there[; <Agent> has its own in <label>]... Remove them so Claude Code does not see them twice? [Y/n]`

Copilot and Pi question, project scope, default no:
`AGENTS.md also has anti-slop rules. <readers> read them from there[; <Agent> has its own in <label>]... Remove them so <running agent> does not see them twice? [y/N]`

Removals with `--file` stay outside the carry rule and the questions, as today.

Examples: with no Copilot or Pi file set up, the Claude Code question reads `Codex, Grok, Copilot and Pi read them from there`. With both set up: `Codex and Grok read them from there; Copilot has its own in .github/copilot-instructions.md; Pi has its own in .pi/APPEND_SYSTEM.md`. My call on the order: Codex and Grok first because they are always there, then the described agents in table order (Copilot, Pi), then Claude Code. Exact punctuation of the joined lists is left to the builder; the existing test strings for the Copilot-only cases change only by Pi appearing in them.

`--yes`, the hint without a terminal, and the user-scope rule (no question, only a note) stay as they are for Copilot and apply to Pi.

### `--agent pi`

The shared plain-file runner (today's `runCopilot`, generalised) with Pi's description:

- **Carry-over in.** After `add`, and after `update` when the Pi file already has a block, rules from the block in the file Pi reads in `<cwd>` (`AGENTS.md` or `CLAUDE.md`, by `reads`) that the Pi file lacks are added to it. Copilot keeps carrying from both files, because it reads both. `update` with no block reports `No anti-slop block found` and changes nothing.
- **`CLAUDE.md`** is never changed. If Pi reads it and it has a block, a note says Pi will see those rules twice and that installing for Claude Code (`--agent claude`) moves them out of `CLAUDE.md`. (For Pi this happens only when there is no `AGENTS.md`.)
- **`AGENTS.md`, project scope:** if Pi reads it and it has a block, the question above, default no. Before removal, the carry rule protects a set-up Copilot. No: the block stays and a note says Pi sees the rules twice.
- **`AGENTS.md`, user scope:** no question, only the note, as for Copilot.
- **Malformed blocks** in `AGENTS.md` or `CLAUDE.md` give a warning and the file is left alone.
- `remove` and `list` do not read or change `AGENTS.md` or `CLAUDE.md`.

### Notes about the other scope

Copilot loads both of its files, so the note stays as today: after `add` or `update`, if the other scope's Copilot file also has a block, Copilot sees those rules twice in this project.

Pi loads one of its files, so it gets different notes after `add` and `update`. In both cases nothing is changed.

- `--scope user`, and `<cwd>/.pi/APPEND_SYSTEM.md` exists:
  - without a block: `Note: Pi reads .pi/APPEND_SYSTEM.md instead of <user label> in this project once you trust it, and that file has no anti-slop rules. Run "anti-slop add <rules> --agent pi" here to add them.`
  - with a block: `Note: Pi reads .pi/APPEND_SYSTEM.md instead of <user label> in this project once you trust it; the rules there apply here.`
- `--scope project`, and the user Pi file has a block with rules the project file lacks: `Note: in this project Pi reads .pi/APPEND_SYSTEM.md instead of <user label> once you trust it, so these rules from <user label> do not apply here: <ids>.` My call: listing the ids lets the user decide whether to add them; copying them would put one person's choice into the team's file (anti-goal).

Wording is left to the builder; the content of each note is fixed.

### `--agent all`

Order: Copilot, Pi, Claude Code. Copilot and Pi go before Claude Code so their carry-over picks up the rules from `AGENTS.md` and `CLAUDE.md` before the Claude Code step removes those blocks.

- Copilot and Pi run without their `AGENTS.md` question and notes (today's `askAgents: false`). The Claude Code step asks once, naming every set-up agent.
- Each step's output starts with a line naming the agent (`Copilot:`, `Pi:`, `Claude Code:`). `list` prints one listing per agent with its file.
- `keepForCopilot` becomes a keep rule for every described agent: in `all`, while an agent that reads a file is not set up, the Claude Code step keeps that file's block. The message names the agents and the command for each, for example `Kept anti-slop rules in AGENTS.md: Pi has no instructions file yet. Run "anti-slop add <rules> --agent pi" to give Pi its own.` The command includes `<rules>`, because `add` without rules is a usage error; today's Copilot keep message has the same mistake and is fixed along with it, since the message is rewritten anyway.
  This happens with `update` when Pi was never set up, so after upgrading, `anti-slop update` in a project where the `AGENTS.md` or `CLAUDE.md` block is still there keeps that block for Pi instead of asking to remove it, also for people who do not use Pi. My call, after the builder check: it follows from the maintainer's choice that `all` covers Pi, it loses no rule, it is the behaviour Copilot users already get, and the block is usually gone already, because `add` with `all` removed it earlier. The README says so in the Pi section.
- The duplicate notes after all steps (today `CLAUDE_NOTE` and `AGENTS_NOTE` when the Copilot file has a block) are printed per agent: for each set-up agent that reads a file still holding a block.
- `printAgentsHint` considers the Pi file too: the hint appears only when no agent file (Copilot, Pi, output style) of this scope has a block.
- If a step fails, later steps do not run and the exit code is 1, as today.

### Command line

- `--agent` accepts `claude`, `copilot`, `pi` and `all`. The error message and usage text list `pi`. Usage text for `all`: "every agent with its own place (Claude Code, Copilot, Pi)".
- Nothing else changes: `--scope`, `--file`, `--output-style` and `--yes` work as today. Scope resolution reads `io.env.PI_CODING_AGENT_DIR`; `bin/anti-slop.mjs` already passes `process.env`.

### Code layout

- `lib/agents.mjs` (or similar): the agent descriptions and the carry rule.
- The plain-file runner (from `lib/copilot.mjs`) takes an agent description. Whether `lib/copilot.mjs` stays as a thin module or goes away is left to the builder.
- `lib/output-style.mjs`: `carryToCopilot`, `copilotReads` and `keepForCopilot` are replaced by calls to the shared rule.
- `lib/cli.mjs`: `runAllAgents` loops over the described agents, then runs Claude Code.

The refactor comes first, as its own commit, with Copilot as the only described agent: every existing test passes unchanged. That is a hard requirement. Pi is added after that, and existing assertions may change where this spec changes a message: the `AGENTS.md` questions, the keep message and the per-agent duplicate notes (for example, after `add` with `all` a Pi note follows the Copilot note). Every changed assertion is checked against this spec, not adjusted to whatever the code prints.

### README

1. Intro, "Works with" line and `package.json` description: add Pi.
2. Setup prompt: Pi in the list of agents (question b), the checks in step 1 also look at `.pi/APPEND_SYSTEM.md` and the user Pi file, and the command rules for Pi (in the default `all`, or `--agent pi`).
3. Quick start: `--agent all` covers Claude Code, Copilot and Pi; an example with `--agent pi --scope user`.
4. "Choosing the agent" table: a Pi row (`pi`, `.pi/APPEND_SYSTEM.md`, `~/.pi/agent/APPEND_SYSTEM.md`); `all` lists Pi; Pi in the list of tools that read `AGENTS.md` and `CLAUDE.md`, with the one-file-per-directory rule.
5. New section "Pi":
   - Where the rules go and why (system prompt addendum; `SYSTEM.md` would replace Pi's prompt), with the Pi version the facts come from.
   - Commands, `PI_CODING_AGENT_DIR`; `--agent-dir` is not seen by the CLI, so with it, use `--file <dir>/APPEND_SYSTEM.md`.
   - One file, not both: trusted project file, else the user file; the notes about the other scope.
   - Project trust: a new `.pi/APPEND_SYSTEM.md` makes Pi ask for a trust decision; without trust Pi uses the user file.
   - The project file is read from the working directory only; Pi started in a subdirectory uses the user file.
   - `--append-system-prompt` replaces the file.
   - Which of `AGENTS.md` and `CLAUDE.md` Pi reads; carry-over; the `AGENTS.md` question; `CLAUDE.md` never changed.
   - How to check by hand (see "Verification").
6. The Claude Code and Copilot sections: the new wording of the `AGENTS.md` questions, carrying into a set-up Pi file, the generalised keep message.

## Verification

Tests must cover:

- The refactor commit: the whole existing suite passes unchanged.
- `--agent pi`: both scopes; `PI_CODING_AGENT_DIR`; directories created; carry-over from `AGENTS.md`; carry-over from `CLAUDE.md` only when there is no `AGENTS.md`; nothing carried when `AGENTS.override.md` exists; the project-scope `AGENTS.md` question answered yes, no, `--yes` and without a terminal; no question in user scope; `CLAUDE.md` never changed; malformed block warns; `update` with and without a block; `remove` of the last rule deletes an otherwise empty file and keeps one with user text; `list`; the three notes about the other scope.
- `reads` for Pi: `AGENTS.override.md` shadows both; `AGENTS.md` shadows `CLAUDE.md`.
- The carry rule: `--agent claude` removing an `AGENTS.md` block carries into a set-up Pi file and a set-up Copilot file; `--agent copilot` answering yes carries into a set-up Pi file, and `--agent pi` answering yes into a set-up Copilot file; nothing carried into an agent that does not read the file (Pi with `AGENTS.override.md`); Pi's carry target is the project file when it exists, else the user file; a failed write keeps the block; no file created for an agent that is not set up.
- Question text: readers with and without set-up agents, in the stated order, for all three running agents.
- `--agent all`: order Copilot, Pi, Claude Code; one `AGENTS.md` question; `list` per agent; the keep message for a Pi that is not set up; per-agent duplicate notes; a failing step stops the rest.
- CLI: `--agent pi` accepted; usage text.

Before release, by hand with real Pi 1.8.0 or later:

- A unique marker in `.pi/APPEND_SYSTEM.md` of a trusted project, and another in the user file: check that the project marker is in the system prompt and the user marker is not; untrusted, the reverse; with `PI_CODING_AGENT_DIR` set, the marker in that directory's file. How to read the system prompt (a debug log, `/export`, or an extension on `before_agent_start` printing `systemPrompt`) is left to the builder; asking the model to repeat the marker counts only if nothing better is available.
- `AGENTS.md` and `CLAUDE.md` in one directory: only the `AGENTS.md` marker reaches the prompt.

Release as a minor version (0.10.0): new agent, nothing removed.

## Left to the builder

- Exact wording of messages, apart from the content fixed above.
- Module names and whether `lib/copilot.mjs` survives as a thin wrapper.
- Whether Pi's notes about the other scope also print inside `all` (Copilot's do today).
- Test layout.
