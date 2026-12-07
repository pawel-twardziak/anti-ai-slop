# anti-slop

Atomic instructions that keep AI coding agents from producing slop: comments that restate code, filler sentences, vague commit messages and the like. Each rule is one Markdown file. You install only the rules you want, and they land in a managed block of your agent instruction file (`AGENTS.md` by default) that the CLI can update or remove later without touching anything else in that file.

Works with Claude Code, Codex, GitHub Copilot and Grok Build.

## Quick start

Run these in the root of your project. Node.js 22 or newer is required.

```sh
npx github:pawel-twardziak/anti-ai-slop list                          # categories and rules; [x] = installed
npx github:pawel-twardziak/anti-ai-slop add code/no-redundant-comments # one rule
npx github:pawel-twardziak/anti-ai-slop add commits prose              # whole categories
npx github:pawel-twardziak/anti-ai-slop add --all                      # everything
npx github:pawel-twardziak/anti-ai-slop remove prose                   # uninstall (remove --all: everything)
npx github:pawel-twardziak/anti-ai-slop update                         # refresh installed rules to this version
```

Every command accepts `--file <path>` to work on a file other than `AGENTS.md`, for example `--file CLAUDE.md`. Rules can be named by id (`code/no-redundant-comments`) or by their path in this repository (`rules/code/no-redundant-comments.md`).

## Which file to target

| Tool | Reads `AGENTS.md` | Reads `CLAUDE.md` |
|---|---|---|
| Claude Code | only when the project has no `CLAUDE.md` | yes |
| Codex | yes | no |
| GitHub Copilot | yes | yes |
| Grok Build | yes | yes |

- Most projects: use the default, `AGENTS.md`.
- The project already has a `CLAUDE.md`: Claude Code then ignores `AGENTS.md`. Add a line `@AGENTS.md` to `CLAUDE.md`, or install with `--file CLAUDE.md`. The CLI prints a hint when it detects this.
- Do not install the same rules into both files. Copilot and Grok read both and would see every rule twice.
- Claude Code only: to put the rules in the system prompt instead of the conversation, see [Claude Code: rules in the system prompt](#claude-code-rules-in-the-system-prompt).

## Claude Code: rules in the system prompt

A test on Claude Code 2.1.337 showed where the text ends up. `CLAUDE.md` and `AGENTS.md` are added to the first user message, inside a `<system-reminder>`. An output style is added to the system prompt. If you want the rules in the system prompt, install them as an output style:

```sh
npx github:pawel-twardziak/anti-ai-slop add --all --output-style project   # .claude/output-styles/anti-slop.md
npx github:pawel-twardziak/anti-ai-slop add --all --output-style user      # ~/.claude/output-styles/anti-slop.md
```

`list`, `add`, `remove` and `update` all take `--output-style`. It cannot be combined with `--file`. For the user scope, `CLAUDE_CONFIG_DIR` is used instead of `~/.claude` when it is set. The style is named `Anti-slop` and keeps Claude Code's coding instructions (`keep-coding-instructions: true`). Anything else you wrote in that style file is left alone.

Installing the file is not enough: Claude Code has to select the style. The CLI therefore asks before it changes `outputStyle` in `.claude/settings.json` (project) or `settings.json` in the config directory (user):

- `Claude Code is not using the "Anti-slop" output style. Enable it in .claude/settings.json? [y/N]` (default no). If another style is already set: `outputStyle is "Concise" in .claude/settings.json. Switch to "Anti-slop"? [y/N]`.
- `AGENTS.md also has anti-slop rules. … Remove them so Claude Code does not see them twice? [Y/n]` (default yes). See below.

`--yes` answers yes to every question. Without a terminal and without `--yes`, nothing that needs confirmation is changed and a `Hint:` line says what to do by hand. When you switch from another style, its name is recorded in the block (`<!-- anti-slop:previous-output-style "Concise" -->`). If a settings file with higher precedence than the one the CLI would write already sets a different style (for the project scope `.claude/settings.local.json`; for the user scope either project settings file in the current directory), it overrides that file in this project, and the CLI warns and says which file to change. With the project scope it does not ask, because writing `.claude/settings.json` would change nothing. With the user scope it still asks, because `~/.claude/settings.json` applies in your other projects; the question says this project keeps its own style.

`remove` of the last rule gives the setting back: it restores the recorded style, or deletes the `outputStyle` key when none was recorded, but only if the settings file still selects `Anti-slop`. The settings are written before the style file, and the style file is deleted when only its frontmatter is left.

### Moving rules out of CLAUDE.md and AGENTS.md

If `CLAUDE.md`, `.claude/CLAUDE.md` or `AGENTS.md` (and for the user scope `~/.claude/CLAUDE.md`) already hold an anti-slop block, those rules are carried into the style. Rules the catalog no longer has are dropped and reported as `No longer available, removed: <id>`. The blocks are removed only when the style is active after the run, so the rules are never lost and never listed twice:

- `CLAUDE.md` blocks are removed without asking.
- The `AGENTS.md` block is removed after the question above. It is skipped when `CLAUDE.md` exists without an `@AGENTS.md` line, because Claude Code does not read `AGENTS.md` then.
- If the style is not active (you answered no, there was no terminal, or another file overrides it), the blocks stay and the CLI says so.

### Limits

- Output styles are Claude Code only. Codex, Copilot and Grok keep reading rules from `AGENTS.md`; system-prompt support for them will come separately. If you use those tools as well, answer no to the `AGENTS.md` question.
- Claude Code uses one output style at a time. Selecting `Anti-slop` replaces whatever style you had.
- The CLI never starts Claude Code. It calls the style active when the style file exists and the `outputStyle` setting, read with Claude Code's precedence (`.claude/settings.local.json`, then `.claude/settings.json`, then the user settings), names it. Managed settings and launch flags such as `--settings` are not seen. To check by hand, run `/config` in Claude Code and look at the output style setting.
- `settings.json` is rewritten with its own indentation and line endings, but only the `outputStyle` key is meant to change; other formatting may change.

### Without the CLI

Claude Code can also load a file into the system prompt at launch: `claude --append-system-prompt-file AGENTS.md`.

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
