---
name: add-rules
description: Use when adding rules to the anti-slop catalog in this repository (rules/<category>/<rule>.md) from any source - pasted text, a URL, a local file or PDF, another repository, a book or paper, or the maintainer's own idea.
---

# Adding rules to the catalog

A rule is `rules/<category>/<rule>.md`. Its id is the path without `.md` and is permanent: renaming or moving a released rule breaks every project that installed it. Only the title and the directive (the text before the first `## `) are installed into users' AGENTS.md or CLAUDE.md. README.md, section "Adding a rule", is the file format.

## 1. Get the source text

| Source | What to do |
|---|---|
| Pasted text | Use it as given. If it is borrowed but has no author, title or link, go on with what is known and list the gaps in your report. |
| URL | Fetch it. If the fetch fails, say so and ask for the text; never write rules from what you remember of a page. |
| Local file or PDF | Read it. |
| Another repository | Read its license file first, then the files that hold the rules. |
| Book or paper you cannot open | Work only from text the maintainer gives you; cite author, title, year and chapter or page. |
| The maintainer's own idea | Source line: `- Original to this repository.` |

Note the license. Paraphrase by default. Copy wording verbatim only when the license allows it (for example CC BY or MIT, with attribution); without a license, paraphrase and quote at most a short phrase.

## 2. Turn the source into candidate rules

One rule is one decision that someone would want to switch on or off on its own. Merge source items that are the same decision; split an item that bundles two.

## 3. Compare every candidate with the catalog

Run `node scripts/dump-rules.mjs` and read the whole output. Give each candidate exactly one outcome:

| Outcome | Condition | Action |
|---|---|---|
| new | no existing rule makes this decision | write it (step 4) |
| new, narrowed | it clashes with or repeats an existing rule only in part, and a narrower wording removes that part while keeping what the source asked for | write the narrowed rule; say in the report what you narrowed and why |
| covered by `<id>` | an agent that follows `<id>` already avoids the behaviour, or `<id>` names the same concrete pattern | do not add it |
| conflicts with `<id>` | removing the clash would change what the source asked for (for example dropping a hard limit such as "always under 5 sentences") | do not write a file; report one situation where the two rules clash and a wording that removes the clash |
| changes `<id>` | it would sharpen or extend an existing rule | do not edit `<id>`; propose the new wording |

A specific candidate is new, not covered, when it names a concrete pattern that the general rule does not mention and agents produce often. Every rule reaches the same agent when a user runs `add --all`, so a conflicting rule is not made safe by being optional.

## 4. Write the files

- **Category:** use an existing category whose README describes the rule's subject. Create a new directory only when none fits, with a `README.md` holding `# Title` and one paragraph.
- **File name:** kebab-case, naming the behaviour (`no-hedging.md`, `tests-assert-behavior.md`). Check it is not already taken.
- **Title:** `# ` heading, short: "No X" or an imperative.
- **Directive:** one to three English sentences, imperative, specific enough to check. It must make sense alone, without the Why section. A rule that applies only in some situations says so here: "When writing tests, ...".
- **`## Why` and `## Examples`:** optional, for human readers. Text you write yourself is fine; do not attribute it to the source.
- **`## Sources`:** one line per source, in the form the existing rules use:
  - borrowed: `- Author, [Title](URL), license — what was taken (which item or section) and how (quoted, paraphrased, adapted; what you added).`
  - the maintainer's own idea: `- Original to this repository.`

  - borrowed, with details missing: say what is known and what is not, for example `- Anonymous list in a GitHub gist; author, URL and license unknown — paraphrased item 4.`

  Never invent an author, title, URL, date or license. List every missing detail in your report; without a known license, paraphrase only.

Do not rename, move or reword existing rules in this task; propose such changes in the report.

## 5. Verify

1. `npm test` - every rule and category must parse.
2. `node scripts/dump-rules.mjs` - each new rule's directive reads correctly on its own.

## 6. Report

1. A table with one row per source item: the item, its outcome (`added as <id>`, `covered by <id>`, `conflicts with <id>`, `proposed change to <id>`, `skipped: <reason>`).
2. The files you created or changed.
3. Open questions: unknown source details, licence doubts, proposed changes to existing rules.
4. Versioning: new rules or categories mean a minor release (README, section "Versioning"). Do not commit, tag or release unless the maintainer asks.
