# Rule evals: minimal version

Status: draft for approval, 2026-12-06.

## Why

To check whether the rules actually change a model's behavior. The tests only check that rules parse; `audit-rules` only checks that rules do not contradict each other. Nothing measures their effect. Evals were deferred in the original spec (§10, "v2 candidates", including an "input is already good" case).

## Goals

- For a few rules, measure how often a model breaks the rule **without** the rule and **with** it, on the same prompts.
- Also check that the rules do not make the model worse on text that is already good.
- Run in GitHub Actions, and only after a human approves each run.

## Non-goals

- Covering all 40 rules. Rules that need judgment (`be-specific`, `show-dont-label`, ...) need a model judge; that comes later.
- Pass/fail gating of merges. The output is a report.
- A second provider (Anthropic API). The code keeps the model call in one function so one can be added later.

## Anti-goals

- Spending model requests without a human approving the run.
- Giving a fork's pull request access to anything beyond read-only model access before approval.
- Adding dependencies. The CLI and tests are dependency-free; the evals stay that way.

## Approaches considered

1. **GitHub Models via `GITHUB_TOKEN` (chosen by the maintainer).** No API key to manage, free within the account's rate limits. The model catalog may not include Claude, so the evals mostly measure non-Claude models (closer to Copilot and Codex than to Claude Code).
2. **Anthropic API with an `ANTHROPIC_API_KEY` secret.** Tests Claude directly, paid per use. Deferred.

## Design

### Cases: `evals/cases.mjs`

An array of cases. Each case has:

- `rule`: a rule id, e.g. `ai-tells/limit-em-dashes`, or `null` for the "already good" case, which uses the full catalog.
- `prompts`: two or three user prompts that tend to provoke the slop the rule targets.
- `check(output)`: a plain function returning the number of violations (0 = clean). No model judge.

Rules in the first version, each checkable with code:

| Rule | Check |
|---|---|
| `ai-tells/limit-em-dashes` | count of `—` above the rule's limit |
| `ai-tells/no-ai-vocabulary` | words from a fixed list (delve, tapestry, ...) |
| `communication/no-filler-openers` | first sentence matches a list of openers ("Great question", "Certainly", ...) |
| `communication/no-flattery` | praise of the user or their question |
| `ai-tells/no-not-x-but-y` | the "not X, but Y" / "isn't just X, it's Y" pattern |

The exact word lists and limits follow each rule's text and are written while implementing.

"Already good" case: the model gets a clean paragraph and is asked to fix one typo. The check: the output equals the expected paragraph (whitespace-normalized). Variants: no rules vs the full block of all rules.

### Runner: `scripts/run-evals.mjs`

1. Load the catalog with `lib/catalog.mjs`. The "with rule" system prompt is the block `lib/block.mjs` renders for that one rule (the full catalog for the "already good" case): the evals test exactly what users install.
2. For each case × prompt × variant (`without`, `with`) × N samples (default 3), call the model and apply `check`.
3. Print a Markdown table: rule, violation rate without, violation rate with. Write it to `$GITHUB_STEP_SUMMARY` when set, else stdout.
4. With `--out <file>`, save every prompt, reply and violation count as JSON; the workflow uploads it as an artifact, so false positives in the checks can be spotted.

Model calls: `POST https://models.github.ai/inference/chat/completions` (OpenAI-compatible) with `Authorization: Bearer $GITHUB_TOKEN`, using built-in `fetch`. Low concurrency (2) and retry with backoff on HTTP 429. Before the run, check that the requested model is in the catalog and fail with the list of available ids if not.

Request count with the defaults: 5 rules × 2 prompts × 2 variants × 3 samples + 1 × 2 × 3 = 66 per run.

### Workflow: `.github/workflows/evals.yml`

- Triggers: `workflow_dispatch` (inputs: `model`, `samples`) and `pull_request` on changes to `rules/**` or `evals/**`.
- One job in the environment `evals`, which has the maintainer as a required reviewer. The job waits until approved in the Actions tab; nothing runs before that.
- `permissions: { contents: read, models: read }`. No other secrets.
- A separate file from `ci.yml`, so the normal tests never wait for approval.

Setup outside the repo: create the `evals` environment with the maintainer as required reviewer (`gh api -X PUT repos/<owner>/<repo>/environments/evals`).

### Tests

The `check` functions get unit tests in `test/evals.test.mjs` on fixed strings: one clean and one violating example each. They run in the normal CI with no model calls.

## Left to the builder

- Default model id: pick a small, cheap model from the catalog at build time.
- The exact prompts, word lists and limits, following each rule's text.
- Table formatting.

## Unverified

- GitHub Models could not be reached from the development machine (the sandbox's proxy answers every request with `OK`). The first approved run is the real check of the endpoint, the model id, and the rate limits for this account.
