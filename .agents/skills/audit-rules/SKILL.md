---
name: audit-rules
description: Use when checking the anti-slop rule catalog in this repository for conflicts, contradictions, duplicates, overlaps or misplaced rules - on request, after adding or rewording rules, or before a release.
---

# Auditing the rule catalog

Users install any subset of rules, often all of them at once, so two rules that pull in opposite directions reach the same agent. This audit finds those pairs and reports them; it changes no files.

## 1. Load the catalog and the release state

1. `node scripts/dump-rules.mjs` - every category and rule with id, title and installed directive. Read it all and take every count from it.
2. `git tag --sort=-v:refname` - the first line is the latest release. `git ls-tree -r --name-only <tag> rules/` lists the rule files released in it. A released id is permanent: deleting, renaming or moving it is a breaking change.

If the maintainer names specific rules (for example the ones just added), compare those against the whole catalog. Otherwise compare every pair: first group the rules by subject (scope, honesty, comments, length, ...) regardless of category, then compare within each group and between groups that share a subject.

## 2. Classify each problem

| Type | Test |
|---|---|
| Contradiction | You can name a concrete situation where obeying one rule breaks the other. |
| Tension | A literal reading of one pushes against the other, but a careful agent can satisfy both. |
| Duplicate | Both make the same decision: with one installed, switching the other off changes nothing. |
| Misplaced | The rule's subject does not match its category's README description. |
| Unclear rule | One rule contradicts itself or does not say when it applies. |
| Subsumption | One rule is a general form of the other, and the specific rule adds nothing the general one does not already make concrete. |
| Overlap | The rules share part of a decision and each also decides something of its own. |

A finding can involve more than two rules; name all of them. Give each finding one type, the most severe that fits (the order of the table), and mention other problems of the same rules inside it.

## 3. Report

Write the report in this shape and order:

1. One line: `<N> rules in <M> categories checked; <count> <type>, ...`, copying N and M from the first line of the dump and listing only types with findings (overlaps count as a type).
2. Sections, in this order, leaving out empty ones: Contradictions, Tensions, Duplicates, Misplaced, Unclear rules, Subsumptions, Overlaps.
3. Each finding except overlaps:
   - **`<id>` vs `<id>`** (every id involved; one id for Misplaced and Unclear rule)
   - The clashing words, quoted from both directives.
   - Situation: one concrete case where an agent following the rules goes wrong.
   - Fix: the exact new directive wording, or delete, merge or move into a named category. When the finding involves an unreleased rule, fix that one first, because the fix is free. For a released id, lead with a rewording that fixes the problem, because it does not break installs; give deleting, merging or moving as the alternative.
   - Cost: for a released id, deleting, renaming or moving it is breaking (minor before 1.0, major after) and rewording is a patch; for an unreleased id, every fix is free.
4. Overlaps: one line each, the ids and the shared part. Add a fix only when the shared part makes either rule ambiguous.
5. If nothing is found: `No conflicts or duplicates found`, followed by what you compared.

Do not edit rule files. The maintainer chooses which fixes to apply; new or reworded rules follow the add-rules skill.
