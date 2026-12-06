# Rule Evals Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **Update 2026-12-06:** GitHub Models was retired on 2026-07-30, so the runner calls Copilot CLI instead (see the spec). Task 2's model calls and Task 3's permissions and secret changed accordingly; the GitHub Models details below are kept as written.

**Goal:** Measure, for five rules, how often a model breaks the rule without and with the rule installed, in a GitHub Actions job that runs only after a human approves it.

**Architecture:** Pure check functions (`evals/checks.mjs`) and case data (`evals/cases.mjs`) are unit-tested offline. A runner (`scripts/run-evals.mjs`) builds the system prompt from the real catalog with `renderBlock`, calls GitHub Models, and prints a Markdown table. A separate workflow runs it in the `evals` environment.

**Tech Stack:** Node 22+, built-in `fetch` and `node:test`, no dependencies; GitHub Actions; GitHub Models (`models.github.ai`).

**Spec:** `docs/superpowers/specs/2026-12-06-rule-evals-design.md`

## Global Constraints

- No dependencies.
- Model calls only in the `evals` environment, which requires the maintainer's approval.
- Workflow permissions: `contents: read`, `models: read`; no secrets.
- The "with" variant's system prompt is exactly `renderBlock(ids, catalog)`.
- Defaults: 3 samples, concurrency 2, model `openai/gpt-4.1-mini` (overridable).
- Repository content in English.

## Review Focus

- A model id missing from the catalog: the run stops before any inference call and lists the available ids.
- HTTP 429: retried with backoff (honoring `retry-after`), up to 5 attempts; other HTTP errors fail the run with the status and body.
- A case whose rule id is renamed or removed: caught by the offline test, not at run time.
- Model output wrapped in quotes or a code fence in the "already good" case: stripped before comparing.
- Checks must not flag clean text: every check has a clean example in the tests.

---

### Task 1: Check functions and cases

**Files:**
- Create: `evals/checks.mjs`, `evals/cases.mjs`
- Test: `test/evals.test.mjs`

**Interfaces:**
- Produces: `countEmDashes(text): number`, `countAiVocabulary(text): number`, `hasFillerOpener(text): number` (0 or 1), `countFlattery(text): number`, `countNotXButY(text): number`, `differsFrom(expected): (text) => number` (0 or 1) in `evals/checks.mjs`.
- Produces: `CASES: { id: string, rule: string | null, prompts: string[], check: (text: string) => number }[]` in `evals/cases.mjs`. `rule: null` means the "with" variant installs every rule.

- [ ] Tests: for each check, one clean string returns 0 and one violating string returns > 0. Every non-null `rule` exists in the repository catalog; every case has at least 2 prompts; ids are unique.
- [ ] Run `npm test`: fails (modules missing).
- [ ] Implement. Word lists come from each rule's directive text.
- [ ] Run `npm test`: passes. Commit.

### Task 2: Runner

**Files:**
- Create: `scripts/run-evals.mjs`
- Test: `test/evals.test.mjs`

**Interfaces:**
- Consumes: `CASES`; `loadCatalog`, `renderBlock`.
- Produces: `systemPromptFor(rule: string | null, catalog): string`; `formatTable(results: { id, rule, without: { violations, total }, with: { violations, total } }[], meta: { model, samples }): string`; CLI `node scripts/run-evals.mjs [--model id] [--samples n]` reading `GITHUB_TOKEN`, appending to `$GITHUB_STEP_SUMMARY` when set.

- [ ] Tests: `systemPromptFor` returns the single-rule block and the all-rules block; `formatTable` prints rates as `k/n (p%)`.
- [ ] Implement; inference via `POST https://models.github.ai/inference/chat/completions`, catalog via `GET https://models.github.ai/catalog/models`.
- [ ] Run `npm test`: passes. Without `GITHUB_TOKEN` the CLI exits 1 with a clear message. Commit.

### Task 3: Workflow and environment

**Files:**
- Create: `.github/workflows/evals.yml`

- [ ] Workflow: `workflow_dispatch` (inputs `model`, `samples`) and `pull_request` on `rules/**`, `evals/**`, `scripts/run-evals.mjs`; job in environment `evals`; Node 24.
- [ ] Create the `evals` environment with the maintainer as required reviewer via `gh api`.
- [ ] Commit, push branch, open PR; confirm the evals job waits for approval.
