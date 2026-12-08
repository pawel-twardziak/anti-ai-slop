# anti-slop

Atomic instructions that keep AI coding agents from producing slop: comments that restate code, filler sentences, vague commit messages and the like. Each rule is one Markdown file. You install only the rules you want, and they land in a managed block in the file each agent reads its rules from (an output style for Claude Code, `copilot-instructions.md` for Copilot, `APPEND_SYSTEM.md` for Pi), or in `AGENTS.md` or another instruction file when you name it with `--file`. The CLI can update or remove the block later without touching anything else in that file.

Works with Claude Code, Codex, GitHub Copilot, Grok Build and Pi.

## Install with an agent

Paste this prompt into Claude Code, GitHub Copilot CLI or Pi in the root of your project. The agent checks what is already installed, asks you its questions in its question form (`AskUserQuestion` in Claude Code, `ask_user` in Copilot CLI), builds the `anti-slop` command, and either runs it after you approve it or gives it to you to run yourself. To run the commands by hand, see [Quick start](#quick-start).

```text
Help me install the anti-slop rules (https://github.com/pawel-twardziak/anti-ai-slop). Run the CLI as `npx github:pawel-twardziak/anti-ai-slop <command>` from the root of this project; it needs Node.js 22 or newer.

Ask me every question through your tool for asking the user questions: `AskUserQuestion` in Claude Code, `ask_user` in GitHub Copilot CLI. Ask in plain text only if you have no such tool. Do not answer any question below on my behalf; skip a question only when the checks in step 1 make it pointless. Do not edit any file yourself: only the anti-slop CLI changes files, and only after I approve the command.

1. Check, without changing anything:
   - `node --version`; stop and tell me if it is older than 22.
   - `npx github:pawel-twardziak/anti-ai-slop --help` for the current options, and `npx github:pawel-twardziak/anti-ai-slop list` for the rule catalog and what is installed (`[x]`).
   - Whether `CLAUDE.md`, `AGENTS.md`, `.github/copilot-instructions.md`, `.pi/APPEND_SYSTEM.md` and the user Pi file (`$PI_CODING_AGENT_DIR/APPEND_SYSTEM.md` when that variable is set, else `~/.pi/agent/APPEND_SYSTEM.md`) exist and contain an `anti-slop:start` block, and which `outputStyle` `.claude/settings.json` and `.claude/settings.local.json` set.
   Tell me in two or three sentences what you found.

2. Ask me:
   a. What to do: install rules (`add`), remove rules (`remove`), or refresh the installed rules to the latest version (`update`). When nothing is installed, do not ask; it is `add`.
   b. Which agents I use; several answers allowed: Claude Code, GitHub Copilot, Pi, Codex, Grok Build.
   c. For Claude Code, Copilot and Pi: this project only (`--scope project`) or all my projects (`--scope user`). Codex and Grok Build read `AGENTS.md` in this project only.
   d. For `add` and `remove`: all rules (`--all`), whole categories, or single rules. Then let me pick the categories or rules from the `list` output, with each one's title. If your tool limits the number of options, split the choice across several questions instead of leaving options out.
   e. If Claude Code is chosen with `add` or `update`: may the CLI select the "Anti-slop" output style in Claude Code's settings? Tell me which style is selected now; Claude Code uses one style at a time, so Anti-slop replaces it. Rules in a `CLAUDE.md` anti-slop block move into the style without a question.
   f. If `AGENTS.md` has an anti-slop block and Claude Code, Copilot or Pi is chosen: may the CLI remove that block so the chosen agents do not see the rules twice? If I also use Codex or Grok Build, tell me they read the rules only from `AGENTS.md` and recommend no.
   g. Whether you run the command after I approve it, or give it to me to run in my terminal.

3. Build the command or commands from my answers:
   - Claude Code, Copilot and Pi: no `--agent` (the default covers all three). Only some of them: `--agent claude`, `--agent copilot` or `--agent pi`, one command each, Copilot and Pi before Claude Code, so that their files exist when the Claude Code command removes the `AGENTS.md` block. Add `--scope user` when I chose it.
   - Codex or Grok Build: a separate command with `--file AGENTS.md` and without `--scope`. If Copilot or Pi is also chosen, tell me that each of them then reads the rules twice, from its own file and from `AGENTS.md`.
   - Rules: `--all`, category names such as `code prose`, or rule ids such as `code/no-redundant-comments`.
   - The CLI asks the questions from 2e and 2f itself, but only in a terminal; when you run it, it has none. Add `--yes` if I answered yes to every one of them that applies. Leave `--yes` out if none applies or I answered no to all. If my answers are mixed, `--yes` would answer some of them wrong: give me the command to run in my terminal and tell me how to answer each CLI question. When the commands are split, only the last one gets `--yes` (the Claude Code one when Claude Code is chosen). The Copilot and Pi commands run without `--yes`, so without a terminal they keep the `AGENTS.md` block and print a hint, and the last command carries the rules into every set-up file before it removes the block. If I run the commands in my terminal myself, tell me to answer no to the `AGENTS.md` question in the earlier commands.
   Show me each command with one line on which files it changes, then ask me to approve: you run it, I run it myself, or I change my answers.

4. After the commands have run (by you, or by me when I tell you so), run `list` with the same `--agent`, `--scope` or `--file` options to check the result, and show me every `Hint:` line and note the CLI printed. If the Claude Code output style was enabled, tell me to start a new Claude Code session and check the output style in `/config`. If a new `.pi/APPEND_SYSTEM.md` was created, tell me that Pi asks whether to trust the project on its next start, and that without trust Pi uses the user file instead.
```

## Quick start

Run these in the root of your project. Node.js 22 or newer is required.

```sh
npx github:pawel-twardziak/anti-ai-slop list                                   # categories and rules; [x] = installed
npx github:pawel-twardziak/anti-ai-slop add code/no-redundant-comments          # one rule
npx github:pawel-twardziak/anti-ai-slop add commits prose                       # whole categories
npx github:pawel-twardziak/anti-ai-slop add --all                               # everything, for Claude Code, Copilot and Pi in this project
npx github:pawel-twardziak/anti-ai-slop add --all --agent copilot --scope user  # Copilot, all your projects
npx github:pawel-twardziak/anti-ai-slop add --all --agent pi --scope user       # Pi, all your projects
npx github:pawel-twardziak/anti-ai-slop add --all --file AGENTS.md              # AGENTS.md, for Codex and Grok Build
npx github:pawel-twardziak/anti-ai-slop remove prose                            # uninstall (remove --all: everything)
npx github:pawel-twardziak/anti-ai-slop update                                  # refresh installed rules to this version
```

Without options, every command works on the files of every agent that has one of its own, the same as `--agent all`. `--agent` picks one agent (see [Choosing the agent](#choosing-the-agent)); `--file <path>` works on a plain instruction file instead, such as `--file AGENTS.md` or `--file CLAUDE.md` (see [Plain instruction files](#plain-instruction-files)). The CLI writes to `AGENTS.md` only when you name it with `--file`. Rules can be named by id (`code/no-redundant-comments`) or by their path in this repository (`rules/code/no-redundant-comments.md`).

## Choosing the agent

`--agent` installs the rules where that agent reads them. `--scope` picks this project (`project`, the default) or your user configuration (`user`), which applies in all your projects. `--scope` works without `--agent` too, and then applies to `--agent all`; it cannot be combined with `--file`.

| Agent | `--agent` | Project file | User file |
|---|---|---|---|
| [Claude Code](#claude-code-rules-in-the-system-prompt) | `claude` | `.claude/output-styles/anti-slop.md` | `~/.claude/output-styles/anti-slop.md` |
| [GitHub Copilot](#github-copilot) | `copilot` | `.github/copilot-instructions.md` | `~/.copilot/copilot-instructions.md` |
| [Pi](#pi) | `pi` | `.pi/APPEND_SYSTEM.md` | `~/.pi/agent/APPEND_SYSTEM.md` |
| Codex, Grok Build | none yet; use `--file AGENTS.md` | `AGENTS.md` | not supported by the CLI yet |

`--agent all` installs for every agent with a file of its own: today Claude Code, Copilot and Pi. It is the default when neither `--agent` nor `--file` is given. It runs Copilot first, then Pi, then Claude Code, and each part of the output starts with a line naming the agent. With `add`, and with `update` when an agent's file already has a block, the Copilot and Pi steps copy the rules already in `CLAUDE.md` and `AGENTS.md` that the agent reads into the agent's file before the Claude Code step asks whether to remove them from `AGENTS.md`, so you are asked about `AGENTS.md` once. While Copilot or Pi has no file with a block after its step, as with `update` in a project where that agent was never set up, the Claude Code step still carries those rules into the style but keeps the blocks in the files that agent reads, and prints one line per agent with the command to run, for example `Kept anti-slop rules in AGENTS.md: Pi has no instructions file yet. Run "anti-slop add <rules> --agent pi" to give Pi its own.` This also applies to people who do not use Pi: after upgrading, `update` keeps a block that is still in `AGENTS.md` or `CLAUDE.md` until Pi has a file of its own. The notes that an agent sees the rules in `CLAUDE.md` or `AGENTS.md` twice come after all steps, and only for blocks still there. `list`, `update` and `remove` work only on files that already have a block. When no agent file (Copilot, Pi or the style) of this scope has one after the command but `AGENTS.md` does, they print a hint: run the same command with `--file AGENTS.md` to work on those rules there, or, for `list` and `update`, `add` with any rule to install for each agent, which also copies in the rules from `AGENTS.md`.

### Plain instruction files

With `--file`, the rules go into that file, for example `--file AGENTS.md` or `--file CLAUDE.md`.

| Tool | Reads `AGENTS.md` | Reads `CLAUDE.md` |
|---|---|---|
| Claude Code | only when the project has no `CLAUDE.md` | yes |
| Codex | yes | no |
| GitHub Copilot | yes | yes |
| Pi | yes, unless `AGENTS.override.md` exists | only when there is no `AGENTS.md` |
| Grok Build | yes | yes |

- Codex or Grok Build: use `--file AGENTS.md`.
- The project already has a `CLAUDE.md`: Claude Code then ignores `AGENTS.md`. Add a line `@AGENTS.md` to `CLAUDE.md`, or install with `--file CLAUDE.md`. The CLI prints a hint when it detects this.
- Pi reads one file per directory: the first that exists of `AGENTS.override.md`, `AGENTS.md`, `CLAUDE.md`. For Pi, a `CLAUDE.md` next to an `AGENTS.md` is ignored.
- Do not install the same rules into both files. Copilot and Grok read both and would see every rule twice. Copilot also reads its own file, so rules in `.github/copilot-instructions.md` and in `AGENTS.md` or `CLAUDE.md` reach it twice as well.
- Claude Code only: to put the rules in the system prompt instead of the conversation, see [Claude Code: rules in the system prompt](#claude-code-rules-in-the-system-prompt).

## Claude Code: rules in the system prompt

A test on Claude Code 2.1.337 showed where the text ends up. `CLAUDE.md` and `AGENTS.md` are added to the first user message, inside a `<system-reminder>`. An output style is added to the system prompt. If you want the rules in the system prompt, install them as an output style:

```sh
npx github:pawel-twardziak/anti-ai-slop add --all --agent claude                # .claude/output-styles/anti-slop.md
npx github:pawel-twardziak/anti-ai-slop add --all --agent claude --scope user   # ~/.claude/output-styles/anti-slop.md
```

`list`, `add`, `remove` and `update` all take `--agent claude`. It cannot be combined with `--file`. `--output-style project` and `--output-style user` still work and do the same as `--agent claude` with that scope. For the user scope, `CLAUDE_CONFIG_DIR` is used instead of `~/.claude` when it is set. The style is named `Anti-slop` and keeps Claude Code's coding instructions (`keep-coding-instructions: true`). Anything else you wrote in that style file is left alone.

Installing the file is not enough: Claude Code has to select the style. The CLI therefore asks before it changes `outputStyle` in `.claude/settings.json` (project) or `settings.json` in the config directory (user):

- `Claude Code is not using the "Anti-slop" output style. Enable it in .claude/settings.json? [y/N]` (default no). If another style is already set: `outputStyle is "Concise" in .claude/settings.json. Switch to "Anti-slop"? [y/N]`. With the project scope, when only your own settings (`.claude/settings.local.json` or the user settings) select the style: `Only your own settings select the "Anti-slop" output style, not .claude/settings.json, which others using this project share. Enable it in .claude/settings.json? [y/N]`.
- `AGENTS.md also has anti-slop rules. … Remove them so Claude Code does not see them twice? [Y/n]` (default yes). See below.

`--yes` answers yes to every question. Without a terminal and without `--yes`, nothing that needs confirmation is changed and a `Hint:` line says what to do by hand. When you switch from another style, its name is recorded in the block (`<!-- anti-slop:previous-output-style "Concise" -->`). If a settings file with higher precedence than the one the CLI would write already sets a different style (for the project scope `.claude/settings.local.json`; for the user scope either project settings file in the current directory), it overrides that file in this project, and the CLI warns and says which file to change. With the project scope it does not ask, because writing `.claude/settings.json` would change nothing. With the user scope it still asks, because `~/.claude/settings.json` applies in your other projects; the question says this project keeps its own style.

`remove` of the last rule gives the setting back: it restores the recorded style, or deletes the `outputStyle` key when none was recorded, but only if the settings file still selects `Anti-slop`. The settings are written before the style file, and the style file is deleted when only its frontmatter is left.

### Moving rules out of CLAUDE.md and AGENTS.md

If `CLAUDE.md`, `.claude/CLAUDE.md` or `AGENTS.md` (and for the user scope `~/.claude/CLAUDE.md`) already hold an anti-slop block, those rules are carried into the style. Rules the catalog no longer has are dropped and reported as `No longer available, removed: <id>`. The blocks are removed only when the style is active after the run, so the rules are never lost and never listed twice:

- `CLAUDE.md` blocks are removed without asking.
- The `AGENTS.md` block is removed after the question above. It is skipped when `CLAUDE.md` exists without an `@AGENTS.md` line, because Claude Code does not read `AGENTS.md` then. The question names who keeps reading the rules: `Codex, Copilot, Grok and Pi read them from there`, or, for each of Copilot and Pi that has a file of its own with an anti-slop block, a part such as `; Copilot has its own in .github/copilot-instructions.md` or `; Pi has its own in .pi/APPEND_SYSTEM.md`. With both set up the question says `Codex and Grok read them from there; Copilot has its own in .github/copilot-instructions.md; Pi has its own in .pi/APPEND_SYSTEM.md`. A user file is named by its own path.
- If the style is not active (you answered no, there was no terminal, or another file overrides it), the blocks stay and the CLI says so. With the project scope this includes a style that only your own settings select: if you answer no to enabling it in `.claude/settings.json`, you see the rules twice, in the style and in the blocks, while others using the project keep the blocks.

Copilot CLI and Pi read `CLAUDE.md` and `AGENTS.md` in the current directory too (Pi reads one of them, see [Plain instruction files](#plain-instruction-files)). If a [Copilot file](#github-copilot) or a [Pi file](#pi) already has an anti-slop block, then before a block in a file that agent reads is removed, its rules that none of that agent's loaded files has yet are added to the agent's file, reported as `Added <id> to <file>`. For Copilot they go to the project file when it has a block, else to the user file; for Pi, to the file Pi loads. If that write fails, the block is not removed. Nothing from `AGENTS.md` is added when you answer no, and installing for Claude Code never creates a Copilot or Pi file.

### Limits

- Output styles are Claude Code only. Copilot and Pi have their own files; see [GitHub Copilot](#github-copilot) and [Pi](#pi). Codex and Grok keep reading rules from `AGENTS.md`, so if you use them as well, answer no to the `AGENTS.md` question.
- Claude Code uses one output style at a time. Selecting `Anti-slop` replaces whatever style you had.
- The CLI never starts Claude Code. It calls the style active when the style file exists and the `outputStyle` setting, read with Claude Code's precedence (`.claude/settings.local.json`, then `.claude/settings.json`, then the user settings), names it. With the project scope `.claude/settings.json`, the one settings file shared with others using the project, must also name it; a style that only `.claude/settings.local.json` or the user settings select does not count. Managed settings and launch flags such as `--settings` are not seen. To see which style your session uses, run `/config` in Claude Code; a style picked there is saved to `.claude/settings.local.json` only.
- `settings.json` is rewritten with its own indentation and line endings, but only the `outputStyle` key is meant to change; other formatting may change.

### Without the CLI

Claude Code can also load a file into the system prompt at launch: `claude --append-system-prompt-file AGENTS.md`.

## GitHub Copilot

A test on Copilot CLI 1.0.121 (`copilot -p --log-level all`, request read from the log) showed that every instruction file, `AGENTS.md` included, is sent in the system prompt. Copilot therefore needs no output style. It needs a file of its own, which Claude Code does not read, so that it keeps the rules when Claude Code moves them out of `AGENTS.md` into an output style:

```sh
npx github:pawel-twardziak/anti-ai-slop add --all --agent copilot                # .github/copilot-instructions.md
npx github:pawel-twardziak/anti-ai-slop add --all --agent copilot --scope user   # ~/.copilot/copilot-instructions.md
```

For the user scope, `COPILOT_HOME` is used instead of `~/.copilot` when it is set. The file is plain Markdown with the same block as `AGENTS.md`. Text outside the block, such as what `copilot init` wrote, is kept; `remove` of the last rule deletes the file when nothing else is left in it.

Which Copilot surface reads which file, according to GitHub's [custom instructions support](https://docs.github.com/en/copilot/reference/custom-instructions-support) page (not tested here):

| Surface | `.github/copilot-instructions.md` | `AGENTS.md` | `CLAUDE.md` | `~/.copilot/copilot-instructions.md` |
|---|---|---|---|---|
| Copilot CLI | yes | yes | yes | yes |
| VS Code Chat | yes | yes | with the setting `chat.useClaudeMdFile` | yes (VS Code docs) |
| Code review in VS Code and Visual Studio | yes | no | no | no |
| github.com Chat | yes | no | no | no |
| Cloud agent and code review on github.com | yes | yes | yes | no |

Inline suggestions (completions as you type) use no instruction files.

### Rules already in AGENTS.md and CLAUDE.md

Copilot CLI reads `AGENTS.md` and `CLAUDE.md` in the current directory whichever scope its own file has. `add`, and `update` when the Copilot file already has a block, copy the rules from anti-slop blocks in those two files into the Copilot file. Rules the catalog no longer has are not copied. The Copilot file is written before anything is removed.

- `CLAUDE.md` is never changed, because Claude Code may depend on it. If it has a block, a note says Copilot sees those rules twice and that installing for Claude Code (`--agent claude`) moves them out of `CLAUDE.md`.
- Project scope: the CLI asks `AGENTS.md also has anti-slop rules. Codex, Grok and Pi read them from there. Remove them so Copilot does not see them twice? [y/N]` (default no). When Claude Code reads `AGENTS.md` in this project (there is no `CLAUDE.md`, or it has an `@AGENTS.md` line), the question adds `, and so does Claude Code in this project`. When Pi has a file with a block, the question says `; Pi has its own in .pi/APPEND_SYSTEM.md` instead of listing Pi as a reader, and the rules from the block are added to that file before the block is removed. If you answer no, the block stays and a note says Copilot sees the rules twice. `--yes` removes the block without asking; without a terminal and without `--yes`, the block stays and the question is printed as a `Hint:` line.
- User scope: no question and nothing removed, only the note. `AGENTS.md` is shared with your team, and removing its block would take the rules from your teammates' tools.

Copilot loads the project file and the user file together. If both have an anti-slop block, `add` and `update` print a note that Copilot sees those rules twice in this project, and remove the block from neither file.

To check by hand which files Copilot loads, run `copilot instruction list` in Copilot CLI; with `COPILOT_HOME` set, it lists `$COPILOT_HOME/copilot-instructions.md` as a personal instruction. In VS Code, run the command "Developer: Show Chat Debug View" and look at the system prompt section.

## Pi

The facts in this section come from the documentation and code installed with Pi 1.8.0 (`docs/configuration.md`, `docs/security.md`, `dist/core/resource-loader.js` of `@earendil-works/pi-coding-agent`); they have not been tested with a running Pi yet. Pi adds the content of `APPEND_SYSTEM.md` to its system prompt as an addendum, before the project context files. `SYSTEM.md` would replace Pi's whole default prompt, so the CLI does not use it. Pi reads `AGENTS.md` and `CLAUDE.md` too, but a file of its own keeps the rules when Claude Code moves them out of `AGENTS.md` into an output style.

```sh
npx github:pawel-twardziak/anti-ai-slop add --all --agent pi                # .pi/APPEND_SYSTEM.md
npx github:pawel-twardziak/anti-ai-slop add --all --agent pi --scope user   # ~/.pi/agent/APPEND_SYSTEM.md
```

For the user scope, `PI_CODING_AGENT_DIR` is used instead of `~/.pi/agent` when it is set. The CLI does not see Pi's `--agent-dir` option; when you start Pi with it, install with `--file <dir>/APPEND_SYSTEM.md` instead. The file is plain Markdown with the same block as `AGENTS.md`. Missing directories are created. Text outside the block is kept; `remove` of the last rule deletes the file when nothing else is left in it.

### One file, not both

Pi loads one of its two files: the project file when the project is trusted and the file exists, else the user file. Rules in the user file do not apply in a project that has its own `.pi/APPEND_SYSTEM.md`. After `add` and `update`, the CLI prints a note and changes nothing when this matters:

- With `--scope user`, and `.pi/APPEND_SYSTEM.md` exists in the current directory: Pi reads that file instead, and the note says whether it has anti-slop rules.
- With `--scope project`, and the user file has rules the project file lacks: the note lists their ids, so that you can add them to the project file yourself. They are not copied, because the project file is shared with your team.

Project trust: when Pi finds `.pi/APPEND_SYSTEM.md`, it asks whether to trust the project (default setting `defaultProjectTrust: "ask"`). Without trust, Pi uses the user file. Pi looks for the project file in the directory it is started in only, not in parent directories, so a Pi started in a subdirectory uses the user file. Passing `--append-system-prompt` on the command line replaces whichever file Pi found.

### Rules already in AGENTS.md and CLAUDE.md

Pi loads one context file per directory, the first that exists of `AGENTS.override.md`, `AGENTS.md`, `CLAUDE.md`. In the current directory it therefore reads `AGENTS.md` unless `AGENTS.override.md` exists, and `CLAUDE.md` only when there is no `AGENTS.override.md` and no `AGENTS.md`. `add`, and `update` when the Pi file already has a block, copy the rules from the anti-slop block in the file Pi reads into the Pi file. Rules the catalog no longer has are not copied. The Pi file is written before anything is removed.

- `CLAUDE.md` is never changed. If Pi reads it and it has a block, a note says Pi sees those rules twice and that installing for Claude Code (`--agent claude`) moves them out of `CLAUDE.md`.
- Project scope: if Pi reads `AGENTS.md` and it has a block, the CLI asks `AGENTS.md also has anti-slop rules. Codex, Copilot and Grok read them from there. Remove them so Pi does not see them twice? [y/N]` (default no). When Copilot has a file with a block, the question says `Codex and Grok read them from there; Copilot has its own in .github/copilot-instructions.md` instead; when Claude Code reads `AGENTS.md` in this project, the question adds `, and so does Claude Code in this project`. If you answer no, the block stays and a note says Pi sees the rules twice. `--yes` removes the block without asking; without a terminal and without `--yes`, the block stays and the question is printed as a `Hint:` line. Before the block is removed, its rules are added to a Copilot file that has a block.
- User scope: no question and nothing removed, only the note.

To check by hand which file Pi uses, put a unique line in `.pi/APPEND_SYSTEM.md` and another in the user file, start Pi in the project and look for them in the system prompt, for example with an extension that prints `systemPrompt` on `before_agent_start`. Do it once with the project trusted and once without.

After upgrading, `anti-slop update` keeps an `AGENTS.md` or `CLAUDE.md` block that Pi reads in projects where Pi was never set up, also if you do not use Pi (see [Choosing the agent](#choosing-the-agent)). To avoid that, run `update` with `--agent claude` and `--agent copilot` instead of the default `all`.

## What gets installed

Only each rule's title and directive, grouped under its category title:

```markdown
<!-- anti-slop:start v0.1.0 — managed by anti-slop; edits inside will be overwritten -->
## Anti-slop rules

### Code

<!-- rule: code/no-redundant-comments -->
- **No comments that restate the code.** Do not write comments that say what the next line of code does. …
<!-- anti-slop:end -->
```

The block is the only state the CLI keeps: the start marker records which anti-slop version wrote it, and the `<!-- rule: … -->` markers record what is installed. Anything you write inside the block is overwritten on the next `add`, `remove` or `update`; anything outside it is never touched. Rules added to a category later are not installed by `update`; run `add <category>` again to pick them up.

## Adding a rule

Create `rules/<category>/<rule>.md`:

```markdown
# Short imperative title

The directive: one to three sentences telling the agent what to do. A rule
that applies only in some situations says so here ("When writing a commit
message, …"). This text, with the title, is all that gets installed.

## Why

Reasoning for human readers.

## Examples

Bad and good examples.

## Sources

- Author, [Title](https://example.com) — what was taken and how (adapted, paraphrased).
```

- The rule's id is its path without `.md`: `rules/code/no-redundant-comments.md` → `code/no-redundant-comments`. Moving or renaming a file changes the id; projects that installed the old id lose that rule on their next update and must add it again.
- A category is a directory directly under `rules/`; nested directories are ignored. Give each category a `README.md` with a `# Title` (installed as the category heading) and a one-paragraph description (shown by `list`).
- Write rules in English. Everything after the first `## ` heading is for humans and is never installed.
- Run `npm test` before committing; it checks that every rule and category in `rules/` parses.

## Maintainer skills

Two agent skills help maintain the catalog. They ship in `.agents/skills/` (Codex, GitHub Copilot, Grok Build) with an identical copy in `.claude/skills/` (Claude Code); `npm test` fails if the copies differ, so edit `.agents/skills/` and copy the file over.

| Skill | Use it to |
|---|---|
| `add-rules` | Turn any source (pasted text, a URL, a file, another repository, a book) into rule files, with sources recorded and duplicates or conflicts with existing rules reported instead of added. |
| `audit-rules` | Check the whole catalog, or a few new rules, for contradictions, duplicates, overlaps and misplaced rules, with a fix and its versioning cost for each finding. |

Both read the catalog through `node scripts/dump-rules.mjs`, which prints every rule's id, title and installed directive. The skills are for working on this repository; they are not installed into users' projects.

## Versioning

Releases follow [Semantic Versioning](https://semver.org/) and are tagged in git (`v0.1.0`, `v0.2.0`, …). Without a tag, `npx` runs the latest `main`; pin a release with `#<tag>` or a range with `#semver:`:

```sh
npx github:pawel-twardziak/anti-ai-slop#v0.1.0 add code
npx github:pawel-twardziak/anti-ai-slop#semver:^0.1 update
```

| Change | Example | Bump |
|---|---|---|
| Rule wording fix, CLI bug fix | clearer directive, line-ending fix | patch |
| New rule, category or CLI feature | `prose/no-hedging`, a new flag | minor |
| Anything that breaks an existing install | renaming or deleting a rule (its id changes, so `update` drops it), changing the block format, removing a flag | major |

Before 1.0.0, breaking changes bump the minor version. `update` reports when it moves a block to a new version, for example `Updated 3 rule(s) (v0.1.0 → v0.2.0)`.

Releasing (maintainers):

```sh
npm version minor -m "release: v%s"   # or patch / major; bumps package.json, commits, tags
git push --follow-tags
gh release create v0.2.0 --generate-notes
```

## Sources and licensing

Many rules are adapted from other people's writing. Record every source under `## Sources` in the rule file: author, title, link and what you took. Prefer paraphrasing in your own words. Copy text verbatim only when the source's license allows it, and keep the attribution.

## License

MIT — see [LICENSE](LICENSE).
