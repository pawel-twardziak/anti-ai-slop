#!/usr/bin/env node
// Runs the rule evals against GitHub Models: every case prompt, without and with the rule installed, N times each,
// and prints a Markdown table of how many replies break the rule. Needs GITHUB_TOKEN with models:read.
// Usage: node scripts/run-evals.mjs [--model <id>] [--samples <n>] [--out <replies.json>]
import { appendFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCatalog } from '../lib/catalog.mjs';
import { renderBlock } from '../lib/block.mjs';
import { CASES } from '../evals/cases.mjs';

const API = 'https://models.github.ai';
const DEFAULT_MODEL = 'openai/gpt-4.1-mini';
const DEFAULT_SAMPLES = 3;
const CONCURRENCY = 2;
const MAX_ATTEMPTS = 5;

/**
 * The system prompt of the "with" variant: the block users install, for one rule or for every rule.
 * @param {string | null} rule
 * @param {import('../lib/catalog.mjs').Catalog} catalog
 */
export function systemPromptFor(rule, catalog) {
  return renderBlock(rule === null ? [...catalog.rules.keys()] : [rule], catalog);
}

const rate = ({ violations, total }) => `${violations}/${total} (${Math.round((100 * violations) / total)}%)`;

/**
 * @param {{ id: string, rule: string | null, without: { violations: number, total: number }, with: { violations: number, total: number } }[]} results
 * @param {{ model: string, samples: number }} meta
 */
export function formatTable(results, meta) {
  const lines = [
    '## Rule evals',
    '',
    `Model \`${meta.model}\`, ${meta.samples} samples per prompt and variant. Each cell counts replies that break the rule.`,
    '',
    '| Case | Rule | Without rule | With rule |',
    '|---|---|---|---|',
  ];
  for (const r of results) {
    lines.push(`| ${r.id} | ${r.rule === null ? 'all rules' : `\`${r.rule}\``} | ${rate(r.without)} | ${rate(r.with)} |`);
  }
  return lines.join('\n') + '\n';
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

function headers(token) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'Content-Type': 'application/json',
  };
}

/** @returns {Promise<string[] | null>} model ids, or null when the catalog cannot be read */
async function catalogIds(token) {
  const res = await fetch(`${API}/catalog/models`, { headers: headers(token) });
  if (!res.ok) return null;
  const body = await res.json().catch(() => null);
  return Array.isArray(body) ? body.map((m) => m.id) : null;
}

/** One chat completion; retries on HTTP 429 and 5xx, honoring retry-after. */
async function complete(token, model, system, prompt) {
  const messages = system === null ? [] : [{ role: 'system', content: system }];
  messages.push({ role: 'user', content: prompt });
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`${API}/inference/chat/completions`, {
      method: 'POST',
      headers: headers(token),
      body: JSON.stringify({ model, messages }),
    });
    if (res.ok) {
      const body = await res.json();
      return body.choices?.[0]?.message?.content ?? '';
    }
    const retryable = res.status === 429 || res.status >= 500;
    if (!retryable || attempt === MAX_ATTEMPTS) {
      throw new Error(`HTTP ${res.status} from ${model}: ${(await res.text()).slice(0, 500)}`);
    }
    const after = Number(res.headers.get('retry-after'));
    await sleep(Math.min(60_000, after > 0 ? after * 1000 : 2000 * 2 ** attempt));
  }
}

/** Runs `tasks` (functions returning promises) with at most `limit` in flight; results keep the input order. */
async function pool(tasks, limit) {
  const results = new Array(tasks.length);
  let next = 0;
  const worker = async () => {
    while (next < tasks.length) {
      const i = next++;
      results[i] = await tasks[i]();
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
  return results;
}

function parseArgs(argv) {
  const opts = { model: DEFAULT_MODEL, samples: DEFAULT_SAMPLES, out: null };
  for (let i = 0; i < argv.length; i++) {
    const [flag, value] = [argv[i], argv[i + 1]];
    if (flag === '--model' && value) opts.model = value;
    else if (flag === '--samples' && Number.isInteger(Number(value)) && Number(value) > 0) opts.samples = Number(value);
    else if (flag === '--out' && value) opts.out = value;
    else throw new Error(`Unknown or incomplete option: ${flag}`);
    i++;
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error('GITHUB_TOKEN is not set (it needs the models:read permission).');

  const ids = await catalogIds(token);
  if (ids === null) console.error('warning: could not read the GitHub Models catalog; trying the model anyway');
  else if (!ids.includes(opts.model)) {
    throw new Error(`Model ${opts.model} is not in the GitHub Models catalog. Available:\n${ids.sort().join('\n')}`);
  }

  const catalog = loadCatalog(fileURLToPath(new URL('../rules/', import.meta.url)));
  const jobs = [];
  for (const c of CASES) {
    for (const prompt of c.prompts) {
      for (const variant of ['without', 'with']) {
        const system = variant === 'with' ? systemPromptFor(c.rule, catalog) : null;
        for (let s = 0; s < opts.samples; s++) jobs.push({ c, prompt, variant, system });
      }
    }
  }
  console.error(`Running ${jobs.length} requests against ${opts.model}...`);
  const replies = await pool(
    jobs.map((job) => async () => {
      const reply = await complete(token, opts.model, job.system, job.prompt);
      return { case: job.c.id, variant: job.variant, prompt: job.prompt, reply, violations: job.c.check(reply) };
    }),
    CONCURRENCY,
  );

  const results = CASES.map((c) => {
    const tally = (variant) => {
      const mine = replies.filter((r) => r.case === c.id && r.variant === variant);
      return { violations: mine.filter((r) => r.violations > 0).length, total: mine.length };
    };
    return { id: c.id, rule: c.rule, without: tally('without'), with: tally('with') };
  });

  const table = formatTable(results, opts);
  process.stdout.write(table);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, table);
  if (opts.out) writeFileSync(opts.out, JSON.stringify({ model: opts.model, samples: opts.samples, replies }, null, 2) + '\n');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`error: ${error.message}`);
    process.exit(1);
  });
}
