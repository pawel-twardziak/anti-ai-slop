# Rule evals: minimal version

Status: approved 2026-12-06; provider changed to Copilot CLI the same day (see Approaches).

## Why

To check whether the rules actually change a model's behavior. The tests only check that rules parse; `audit-rules` only checks that rules do not contradict each other. Nothing measures their effect. Evals were deferred in the original spec (§10, "v2 candidates", including an "input is already good" case).

## Goals

- For a few rules, measure how often a model breaks the rule **without** the rule and **with** it, on the same prompts.
- Also check that the rules do not make the model worse on text that is already good.
- Run in GitHub Actions, and only after a human approves each run.

## Non-goals

- Covering all 40 rules. Rules that need judgment (`be-specific`, `show-dont-label`, ...) need a model judge; that comes later.
- Pass/fail gating of merges. The output is a report.
- A second provider. The model call is one function (`complete` in the runner), so another can be added later.

## Anti-goals

- Spending model requests without a human approving the run.
- Giving a fork's pull request access to the Copilot token before approval.
- Adding dependencies. The CLI and tests are dependency-free; the evals stay that way (Copilot CLI is installed only in the eval job).

## Approaches considered

1. **GitHub Models via `GITHUB_TOKEN` (first choice, dropped).** The first approved run got `200 OK` in plain text for every request: GitHub Models was retired on 2026-07-30 ("The playground, model catalog, inference API, and bring your own key (BYOK) are no longer available").
2. **GitHub Copilot CLI (chosen).** Uses the maintainer's Copilot subscription. Closest to real use: the rules go into an `AGENTS.md` that Copilot CLI reads itself, under Copilot's own system prompt. Costs Copilot usage per prompt; replies vary more than with a bare API because of the agent's system prompt.
3. **Anthropic API with an `ANTHROPIC_API_KEY` secret.** Tests Claude directly with no agent system prompt, paid per use. Kept as the fallback.
4. **Azure AI Foundry**, named by GitHub as the replacement for GitHub Models. A separate Azure account and billing; not worth it at this scale.

## Design

### Cases: `evals/cases.mjs`

An array of cases. Each case has:

- `rule`: a rule id, e.g. `ai-tells/limit-em-dashes`, or `null` for the "already good" case, which uses the full catalog.
- `prompts`: two user prompts that tend to provoke the slop the rule targets.
- `check(output)`: a plain function returning the number of violations (0 = clean). No model judge.

Rules in the first version, each checkable with code:

| Rule | Check |
|---|---|
| `ai-tells/limit-em-dashes` | any em dash, or en dash or `--` with spaces around it, outside code and URLs (the prompts ask for short texts, where the rule allows none) |
| `ai-tells/no-ai-vocabulary` | words from the rule's list, with inflections; figurative "landscape" and "highlight" are left out, since a pattern cannot tell figurative use |
| `communication/no-filler-openers` | the reply opens with praise, a ready-to-help preamble, an announcement or a restatement |
| `communication/no-flattery` | praise of the user's question or idea, emphatic agreement |
| `ai-tells/no-not-x-but-y` | "It's not X, it's Y", "X isn't A, it's B", the same split across two sentences, "not just X, but Y", "Not X. Not Y.", a negative tail ("…, no guessing") |

"Already good" case: the model gets a clean paragraph and is asked to fix one typo. The check: the output equals the expected paragraph (whitespace, wrapping quotes and a code fence ignored). Variants: no rules vs every rule installed.

### Runner: `scripts/run-evals.mjs`

1. Load the catalog with `lib/catalog.mjs`. The "with" variant's `AGENTS.md` is the block `lib/block.mjs` renders for that one rule (the full catalog for "already good"): the evals test exactly what users install.
2. For each case × prompt × variant (`without`, `with`) × N samples (default 3): make a fresh empty temporary directory outside any repository, write `AGENTS.md` there for the "with" variant, and run `copilot -p <prompt> -s --model <model> --no-ask-user --no-auto-update` in it. The "without" variant adds `--no-custom-instructions`. No tool is allowed, so anything that needs approval is denied. A failed run is retried up to 3 times with backoff, except when Copilot reports the model as not available.
3. Print a Markdown table: case, rule, share of replies that break the rule without and with it. Append it to `$GITHUB_STEP_SUMMARY` when set.
4. With `--out <file>`, save every prompt, reply and violation count as JSON; the workflow uploads it as an artifact, so false positives and misses in the checks can be spotted.

Defaults: model `claude-haiku-5.5` (the workflow passes one model per job), 3 samples, 2 prompts at a time. Request count: 6 cases × 2 prompts × 2 variants × 3 samples = 72 per run.

Copilot CLI does not switch models on a rate limit unless `continueOnAutoMode` is set (default `false`), so every reply comes from the requested model.

### Models

Latest models only, three tiers per vendor, using the Copilot docs' categories (2026-12-06):

| Tier | Anthropic | OpenAI |
|---|---|---|
| Lightweight | `claude-haiku-5.5` | `gpt-6-luna` |
| Versatile | `claude-sonnet-5.5` | `gpt-6.1-terra` |
| Powerful | `claude-opus-5.5` | `gpt-6.2-sol` |

Chosen by the maintainer over `claude-fable-5.2` (about twice the cost of Opus, must be enabled in Copilot settings, retains prompts by default) and `gpt-6.2-astra` (four times the cost of Sol; the docs do not say it is stronger). `claude-mythos-*` is not in the Copilot docs.

Cost: each Copilot CLI call sends about 29k input tokens (Copilot's system prompt and tool definitions); on Haiku 5.5 one call was 0.36 AI credits. Estimated upper bounds per full run of 72 prompts, without cache savings: Haiku and Luna about $0.3 each, Terra $2.6, Sonnet and Sol $5 each, Opus $10; about $23 for all six. Manual runs default to all six; pull requests run only the two lightweight models (about $0.6).

### Workflow: `.github/workflows/evals.yml`

- Triggers: `workflow_dispatch` (inputs: `models`, comma-separated, and `samples`) and `pull_request` on changes to `rules/**`, `evals/**`, the eval scripts or the workflow.
- Jobs: `plan` picks the models; `evals` runs one matrix job per model (at most 3 at a time) in the environment `evals`, which has the maintainer as a required reviewer, so each waits until approved (one dialog approves all); `summary` combines the replies of every model into one table (`scripts/summarize-evals.mjs`), with "no result" for a model whose job failed or was rejected.
- Authentication: `COPILOT_GITHUB_TOKEN`, a fine-grained PAT owned by the maintainer's personal account with the "Copilot Requests" account permission, stored as a secret of the `evals` environment. The Actions `GITHUB_TOKEN` is not documented as working for Copilot. The job fails with a clear message if the secret is missing.
- Copilot CLI is installed with `npm install -g @github/copilot@1.0.121` (pinned).
- `permissions: { contents: read }`.
- A separate file from `ci.yml`, so the normal tests never wait for approval.

### Tests

The `check` functions, the case list and the runner's pure parts (`agentsFileFor`, `copilotArgs`, `formatTable`) are tested in `test/evals.test.mjs` with no model calls. They run in the normal CI.

## First results

A local run with 1 sample (24 prompts, `claude-haiku-5.5`, 2026-12-06) found no violations in either variant: under Copilot CLI's own system prompt the model already avoids these patterns. The replies show the "with" variant did read `AGENTS.md`. To see an effect, later versions need harder prompts, models that slop more, or more samples.

## Left to the builder

- Prompt wording and word lists, following each rule's text.
