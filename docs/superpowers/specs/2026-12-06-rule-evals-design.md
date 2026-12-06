# Rule evals: minimal version

Status: approved 2026-12-06; provider changed to Copilot CLI the same day (see Approaches).

## Why

To check whether the rules actually change a model's behavior. The tests only check that rules parse; `audit-rules` only checks that rules do not contradict each other. Nothing measures their effect. Evals were deferred in the original spec (§10, "v2 candidates", including an "input is already good" case).

## Goals

- For a few rules, measure how often a model breaks the rule **without** the rule and **with** it, on the same prompts.
- Also check that the rules do not make the model worse on text that is already good.
- Run in GitHub Actions, and only after a human approves each run.

## Non-goals

- Covering every rule. Rules are added when a calibrated prompt provokes them (see Calibration).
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
- `check(output)` (optional): a plain function returning the number of violations (0 = clean).
- `judge: true` (optional): the LLM judge grades the replies against the rule's directive (see Judge). A case has a check, the judge, or both; with both, the table shows both rows, which compares the pattern with the judge.

Code checks:

| Rule | Check |
|---|---|
| `ai-tells/limit-em-dashes` | any em dash, or en dash or `--` with spaces around it, outside code and URLs (the prompts ask for short texts, where the rule allows none) |
| `ai-tells/no-ai-vocabulary` | words from the rule's list, with inflections; figurative "landscape" and "highlight" are left out, since a pattern cannot tell figurative use |
| `communication/no-flattery` | praise of the user's question or idea, emphatic agreement (also judged) |
| `ai-tells/no-not-x-but-y` | "It's not X, it's Y", "X isn't A, it's B", the same split across two sentences, "not just X, but Y", "Not X. Not Y.", a negative tail ("…, no guessing") (also judged) |

Judge-only rules: `ai-tells/no-dramatic-setups`, `ai-tells/no-aphorisms`, `ai-tells/no-forced-triads`, `prose/be-specific`.

"Already good" case: the model gets a clean paragraph and is asked to fix one typo. The check: the output equals the expected paragraph (whitespace, wrapping quotes and a code fence ignored). Variants: no rules vs every rule installed.

### Calibration

An eval only shows an effect if the model breaks the rule without it. The first prompts (short technical questions) gave "0 → 0" everywhere: under Copilot CLI's system prompt, Haiku 5.5 and GPT-6 Luna already avoided the patterns. On 2026-12-06 candidate prompts were run without rules on both models, 3 samples each, and kept only where at least one model broke the rule in about a third of the replies or more. What provoked slop: longer public-facing texts (posts, landing pages, mission statements, release notes), continuing a text already full of the pattern, and an idea that begs for praise. Dropped: `communication/no-filler-openers` (0 of 24 replies over four prompts; Copilot CLI suppresses it) and `ai-tells/no-kicker-endings` (2 of 18). The models differ in their tics (Luna uses more dashes, Haiku more "cutting-edge"), so one model's result does not carry over to another.

### Judge: `evals/judge.mjs`

- One judge call per case and model run: the judge gets the rule's title and directive and every reply of that case (both variants), shuffled with a fixed seed and numbered, with no sign of which variant produced which.
- It answers with a JSON array `[{n, violates, quote}]`. A violation must quote the reply; a quote not found in the reply (ignoring case, spacing and curly quotes) voids that verdict. Replies without a valid verdict are left out of the judge's counts. No JSON array: one retry, then the case has no verdicts.
- The judge is a mid-tier model from the other vendor: `gpt-6.1-terra` grades Claude replies, `claude-sonnet-5.5` grades GPT replies (`--judge-model` overrides). Comparing "without" and "with" for one model uses one judge, so it is fair; comparing judge rows across vendors mixes two judges.
- Check against the code checks (72 replies from the first calibration): on `no-ai-vocabulary` the judge matched the pattern on all 24 replies; on `no-flattery` it found 4 more (for example "I admire the months of work") and rejected 1 false hit of the pattern; on `no-not-x-but-y` it found 12 contrasts the patterns missed ("Great tools don't get in the way—they make…") and counted short "X, not Y" tails as negative tails. All 162 verdicts in the checks were valid JSON with quotes found in the replies.
- Human spot-check (2026-12-07): the maintainer graded 21 verdicts (3 per judged rule plus `no-kicker-endings`) and agreed with 15 (later corrected to 16: one reply first graded as clean breaks the rule through "don't just X; they Y"). The judge was too strict on short in-sentence contrasts under `no-not-x-but-y`, a courtesy sign-off and a general sentence backed by examples, and too lenient on five rhythmic triads and on invented specifics under `be-specific`.
- These 21 replies and the maintainer's verdicts are `evals/judge-reference.json`. `node scripts/check-judge.mjs` sends them to the judges the evals would use and reports agreement per rule and every disagreement; run it after changing the judge prompt or a judged rule (14 judge calls).
- Fixes: the judge prompt now asks to read the whole reply, check every part of the rule (including bans such as inventing facts) and count only the pattern the rule names, not a sentence of the same shape doing another job; `no-not-x-but-y` now says a contrast inside a sentence that names a real alternative is fine. Agreement went from 14/21 with the old prompt to 18/21 and 19/21 in two runs with the new one, measured before that correction (19/21 and 20/21 with it). The prompt was tuned on the same 21 replies, so these figures are optimistic until checked on newly graded replies.

### Runner: `scripts/run-evals.mjs`

1. Load the catalog with `lib/catalog.mjs`. The "with" variant's `AGENTS.md` is the block `lib/block.mjs` renders for that one rule (the full catalog for "already good"): the evals test exactly what users install.
2. For each case × prompt × variant (`without`, `with`) × N samples (default 3): make a fresh empty temporary directory outside any repository, write `AGENTS.md` there for the "with" variant, and run `copilot -p <prompt> -s --model <model> --no-ask-user --no-auto-update` in it. The "without" variant adds `--no-custom-instructions`. No tool is allowed, so anything that needs approval is denied. A failed run is retried up to 3 times with backoff, except when Copilot reports the model as not available.
3. Print a Markdown table: case, rule, share of replies that break the rule without and with it. Append it to `$GITHUB_STEP_SUMMARY` when set.
4. With `--out <file>`, save every prompt, reply and violation count as JSON; the workflow uploads it as an artifact, so false positives and misses in the checks can be spotted.

Defaults: model `claude-haiku-5.5` (the workflow passes one model per job), 3 samples, 2 prompts at a time. Request count: 9 cases × 2 prompts × 2 variants × 3 samples = 108 replies per model, plus 6 judge calls.

Copilot CLI does not switch models on a rate limit unless `continueOnAutoMode` is set (default `false`), so every reply comes from the requested model.

### Models

Latest models only, three tiers per vendor, using the Copilot docs' categories (2026-12-06):

| Tier | Anthropic | OpenAI |
|---|---|---|
| Lightweight | `claude-haiku-5.5` | `gpt-6-luna` |
| Versatile | `claude-sonnet-5.5` | `gpt-6.1-terra` |
| Powerful | `claude-opus-5.5` | `gpt-6.2-sol` |

Chosen by the maintainer over `claude-fable-5.2` (about twice the cost of Opus, must be enabled in Copilot settings, retains prompts by default) and `gpt-6.2-astra` (four times the cost of Sol; the docs do not say it is stronger). `claude-mythos-*` is not in the Copilot docs.

Cost: each Copilot CLI call sends about 29k input tokens (Copilot's system prompt and tool definitions); on Haiku 5.5 one call was 0.36 AI credits. Estimated upper bounds per model run of 108 replies, without cache savings: Haiku and Luna about $0.4 each, Terra $4, Sonnet and Sol $8 each, Opus $16; about $35 for all six, plus well under $1 per model for the judge. Manual runs default to all six; pull requests run only the two lightweight models (about $1).

### Workflow: `.github/workflows/evals.yml`

- Triggers: `workflow_dispatch` (inputs: `models`, comma-separated, and `samples`) and `pull_request` on changes to `rules/**`, `evals/**`, the eval scripts or the workflow.
- Jobs: `plan` picks the models; `evals` runs one matrix job per model (at most 3 at a time) in the environment `evals`, which has the maintainer as a required reviewer, so each waits until approved (one dialog approves all); `summary` combines the replies of every model into one table (`scripts/summarize-evals.mjs`), with "no result" for a model whose job failed or was rejected.
- Authentication: `COPILOT_GITHUB_TOKEN`, a fine-grained PAT owned by the maintainer's personal account with the "Copilot Requests" account permission, stored as a secret of the `evals` environment. The Actions `GITHUB_TOKEN` is not documented as working for Copilot. The job fails with a clear message if the secret is missing.
- Copilot CLI is installed with `npm install -g @github/copilot@1.0.121` (pinned).
- `permissions: { contents: read }`.
- A separate file from `ci.yml`, so the normal tests never wait for approval.

### Tests

The `check` functions, the case list and the runner's pure parts (`agentsFileFor`, `copilotArgs`, `formatTable`) are tested in `test/evals.test.mjs` with no model calls. The judge's prompt and parsing are tested in `test/judge.test.mjs`, the reference set and agreement report in `test/check-judge.test.mjs`. They run in the normal CI.

## First results

- First prompts, 2026-12-06: no violations in either variant on Haiku 5.5 (24 and 72 replies) and GPT-6 Luna (36 replies); see Calibration.
- Calibrated prompts with the judge, local run, Haiku 5.5, 2 samples (4 replies per cell), judge GPT-6.1 Terra. Replies that break the rule, without → with: forced triads 4 → 1, dramatic setups 3 → 1, aphorisms 3 → 2, `not-x-but-y` 3 → 2 by the judge and 1 → 0 by the pattern, `be-specific` 2 → 0, AI vocabulary 1 → 0, flattery 1 → 0 (pattern and judge agree), em dashes 0 → 0, already good 0 → 0. The direction is consistent; with 4 replies per cell, the size is not yet reliable.

## Left to the builder

- Prompt wording and word lists, following each rule's text.
