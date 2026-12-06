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
