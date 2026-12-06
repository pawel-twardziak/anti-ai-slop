# anti-slop — repository design (minimal version)

Date: 2026-12-06 (updated 2026-12-07)
Status: approved

## 1. Purpose

A repository of universal, atomic instructions for AI coding agents (LLMs) that reduce "AI slop": comments that restate code, filler phrases, speculative abstractions, vague commit messages, and so on. A developer installs **selected** rules into their project and can later update or remove them without touching their own instructions.

The author adds rule content gradually, often adapted from other creators, repositories and publications. Adding a rule must be cheap: one Markdown file, no code changes, with its sources recorded.

Audience: developers using Claude Code, Codex, GitHub Copilot and Grok Build.

All repository content (rules, docs, CLI output, code) is in English.

## 2. Goals, non-goals, anti-goals

**Goals**
- Atomicity: one rule = one decision someone would want to switch on or off independently.
- Selection: a single rule, a whole category, or everything.
- Install, update and remove without touching user content outside the managed block.
- Every rule can record where it came from.
- Maximum simplicity: a small Node CLI with zero dependencies.

**Non-goals (deferred, §10)**: presets, skills, native scoped files (`.mdc`, `.instructions.md`, `.claude/rules/`), tool detection, a manifest, checksums, evals, a validation schema, publishing to npm, nested categories.

**Anti-goals**
- Changing user content outside the anti-slop block.
- Bloating the agent's context: only each rule's short directive and category titles are installed.

## 3. Approaches considered

1. **Full hybrid** (core in `AGENTS.md`, native scoped files per tool, skills, a planner guaranteeing each tool sees each rule exactly once). Rejected for v1: the tools read each other's files (§10), so the planner nearly always collapses to one shared file, at high cost and with many unknowns.
2. **Copy-paste files, no script.** Simplest, but assembling a selection and later updating or removing it would be manual.
3. **Rule files + a small CLI that writes a managed block into one instruction file — CHOSEN.** `AGENTS.md` (the default target) is read by all four tools; Claude Code reads it when the project has no `CLAUDE.md`. `--file` lets the user target `CLAUDE.md` or any other file instead.

## 4. Repository layout

```
rules/
  <category>/
    README.md                 # optional: category title and description
    <rule>.md
bin/anti-slop.mjs             # CLI entry point
lib/                          # CLI logic, split for testing
test/
package.json                  # "bin": { "anti-slop": "bin/anti-slop.mjs" }, no dependencies
README.md
```

## 5. Rule file

`rules/<category>/<rule>.md`, no frontmatter:

```markdown
# No comments that restate the code

Do not write comments that restate what the code does. Keep comments
that explain why: constraints, non-obvious ordering, workarounds.

## Why
...

## Examples
...

## Sources
- [Title of the source](https://example.com) — author; what was taken (adapted / paraphrased)
```

- **Id** = path relative to `rules/` without the extension, e.g. `code/no-redundant-comments`.
- **Title** = the `# …` heading; it must be the first non-empty line.
- **Directive** = text between the title and the first `## ` heading; required and non-empty. Only the title and directive are installed.
- `## Why`, `## Examples`, `## Sources` and any further sections are for humans; their content is free-form and never installed.
- **Sources**: optional `## Sources` section, a Markdown list of links or citations (author, repository or publication, and what was taken). README guidance: prefer paraphrasing; when copying text verbatim, check the license permits it and keep the attribution.
- A situational rule states its condition in the directive ("When writing a commit message, …").

## 6. Category

- A category = a directory directly under `rules/`. Only one level; deeper directories are ignored with a warning.
- Optional `rules/<category>/README.md`: a `# Title` heading followed by a one-paragraph description (same convention as a rule). Without it, the title is the slug.
- The category **title** is installed as a heading above that category's rules. The description is shown only by `list` (and on GitHub); it is not installed.
- A new category = a new directory; nothing to register.

## 7. CLI

Run straight from the repository: `npx github:pawel-twardziak/anti-ai-slop <command>`. Operates on a target file in the current directory: `AGENTS.md` by default, or the path given with `--file <path>`. Each target file has its own independent block.

| command | behavior |
|---|---|
| `list` | categories (title, description) and their rules (id, title), with installed rules marked for the target file |
| `add <id\|category>…` | adds rules to the block; creates the file and/or block if missing; already-installed rules are skipped |
| `add --all` | adds every rule |
| `remove --all` | removes every installed rule; `add`/`remove` without targets or `--all` is an error |
| `remove <id\|category>…` | removes rules from the block; when the block becomes empty, the block is removed (the file is kept) |
| `update` | re-renders installed rules from the current repository version |

- A target containing `/` is a rule id; otherwise a category slug. A leading `rules/`, a trailing `.md` or `/`, and backslashes are accepted, so the repository path works too. An unknown target is an error and nothing is written.
- `update` and `list` take no targets; passing any is an error.
- Per-rule messages are printed only after the file is written, so a failed write never reports rules as added or removed.
- A category in `add`/`remove` means its rules in the current repository version, not a subscription: rules added to the category later are not installed by `update`; run `add <category>` again.
- Every write re-renders the whole block from the catalog. Installed rules no longer in the catalog (deleted or moved) are reported and dropped on any write, `update` included.
- Line endings: the block (and the blank line separating it) uses CRLF if the target file contains CRLF, otherwise LF; a new file uses LF. Text outside the block is kept byte-for-byte, including mixed line endings.
- **Claude Code hint**: when the target is `AGENTS.md` and `CLAUDE.md` exists in the current directory without a line `@AGENTS.md`, `add` and `update` print a hint that Claude Code does not read `AGENTS.md` in that case and that adding `@AGENTS.md` to `CLAUDE.md` (or using `--file CLAUDE.md`) fixes it. The CLI never modifies a file other than the target.
- The README warns against installing the same rules into both `AGENTS.md` and `CLAUDE.md`: Copilot and Grok read both files and would see each rule twice.

## 8. The managed block

```markdown
<!-- anti-slop:start v0.1.0 — managed by anti-slop; edits inside will be overwritten -->
## Anti-slop rules

### Code

<!-- rule: code/no-redundant-comments -->
- **No comments that restate the code.** Do not write comments that restate what the code does. Keep comments that explain why: constraints, non-obvious ordering, workarounds.

### Commit messages

<!-- rule: commits/no-vague-messages -->
- **No vague commit messages.** …
<!-- anti-slop:end -->
```

- The block is the only state: installed rules = its `<!-- rule: … -->` markers; the start marker records the anti-slop version that wrote it (`v` + `package.json` version), and `update` reports a version change. Blocks without a version are still recognized. No separate manifest.
- Categories in alphabetical order of slug; rules within a category in alphabetical order of id. A category heading appears only if at least one of its rules is installed.
- A multi-line directive becomes one list item: continuation lines are indented by two spaces, so the list stays valid Markdown. A directive that opens with a list, heading, quote, code fence or table starts on the line below the bold title.
- A new block is appended at the end of the file after a blank line; an existing block is replaced in place.
- Markers count only at the start of a line and outside fenced code blocks, so examples in code (fenced or indented) are never mistaken for the block.
- Removing the block also removes the one blank line separating it from the text above; nothing else changes.
- More than one start or end marker, a start without an end, or an end before the start → error, nothing written.
- Manual edits inside the block are overwritten; the opening comment warns about this. Content outside the block is never changed.

## 9. Seed content

Three rules in three categories (`code`, `prose`, `commits`), each category with a `README.md` and each rule with a `## Sources` section, written so every CLI path can be tested. The author will replace or extend them.

## 10. Deferred (findings from the 2026-12-06 reviews)

Reviews by Codex (GPT-6.2-Astra) and Copilot (Gemini 4 Neon). Worth keeping for future versions:

- **Who reads what (as of 2026-12-06):** everyone reads `AGENTS.md` (Claude Code ≥ 2.1.277 only when there is no `CLAUDE.md`). Copilot CLI also reads `CLAUDE.md`, `.claude/CLAUDE.md`, `.claude/rules/**/*.md`, `.github/instructions/` and expands `@file` imports. Grok Agents Window reads `.cursor/rules/**/*.mdc` (`globs`, `alwaysApply`); Grok terminal reads flat `*.md` from `.grok/rules/`, `.cursor/rules/`, `.claude/rules/` (ignoring `paths`, skipping subdirectories). Codex caps instructions at 32 KiB in total and reads skills from `.agents/skills/`.
- **The only scoped carriers with no duplication risk:** `.github/instructions/*.instructions.md` (Copilot; `applyTo` is a comma-separated glob string) and `.cursor/rules/*.mdc` (Grok Agents Window).
- **v2 candidates:** core vs. scoped rules with native scoped files; skills (e.g. `slop-review` with full rule content); presets; a `lang` field; evals (including an "input is already good" case); a manifest with checksums (normalize CRLF before hashing, detect `CLAUDE.md` symlinked to `AGENTS.md`); a warning near Codex's 32 KiB limit.

## 11. Left to the implementer

Argument parsing (hand-written, no dependencies), message wording beyond what the plan pins, test organization (`node --test`), wording of the seed rules.
