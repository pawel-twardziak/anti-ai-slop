#!/usr/bin/env node
// Runs the rule evals through GitHub Copilot CLI: every case prompt, without and with the rule installed, N times each,
// and prints a Markdown table of how many replies break the rule. Each run gets a fresh empty directory; the "with"
// variant puts the installed block in its AGENTS.md, which Copilot CLI reads like any user's project would.
// Needs `copilot` on PATH (or COPILOT_BIN) and a login or COPILOT_GITHUB_TOKEN.
// Usage: node scripts/run-evals.mjs [--model <id>] [--samples <n>] [--out <replies.json>]
import { spawn } from 'node:child_process';
import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCatalog } from '../lib/catalog.mjs';
import { renderBlock } from '../lib/block.mjs';
import { CASES } from '../evals/cases.mjs';

const DEFAULT_MODEL = 'claude-haiku-5.5';
const DEFAULT_SAMPLES = 3;
const CONCURRENCY = 2;
const MAX_ATTEMPTS = 3;
const TIMEOUT_MS = 180_000;

/**
 * The AGENTS.md of the "with" variant: the block users install, for one rule or for every rule.
 * @param {string | null} rule
 * @param {import('../lib/catalog.mjs').Catalog} catalog
 */
export function agentsFileFor(rule, catalog) {
  return renderBlock(rule === null ? [...catalog.rules.keys()] : [rule], catalog) + '\n';
}

/**
 * Copilot CLI arguments for one non-interactive prompt. No tool is allowed, so anything needing approval is denied.
 * The "without" variant also turns off custom instructions, so no user-level file leaks in.
 */
export function copilotArgs({ prompt, model, withRules }) {
  const args = ['-p', prompt, '-s', '--model', model, '--no-ask-user', '--no-auto-update'];
  if (!withRules) args.push('--no-custom-instructions');
  return args;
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
    `Copilot CLI, model \`${meta.model}\`, ${meta.samples} samples per prompt and variant. Each cell counts replies that break the rule.`,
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

function run(bin, args, cwd) {
  return new Promise((done, fail) => {
    const child = spawn(bin, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], timeout: TIMEOUT_MS });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => (stdout += chunk));
    child.stderr.on('data', (chunk) => (stderr += chunk));
    child.on('error', fail);
    child.on('close', (code, signal) => done({ code, signal, stdout, stderr }));
  });
}

/** One prompt in a fresh directory; retries a failed run with backoff. */
async function complete(bin, { prompt, model, agentsFile }) {
  for (let attempt = 1; ; attempt++) {
    const dir = mkdtempSync(join(tmpdir(), 'anti-slop-eval-'));
    try {
      if (agentsFile !== null) writeFileSync(join(dir, 'AGENTS.md'), agentsFile);
      const result = await run(bin, copilotArgs({ prompt, model, withRules: agentsFile !== null }), dir);
      if (result.code === 0) return result.stdout.trim();
      if (attempt === MAX_ATTEMPTS) {
        const reason = result.signal ? `killed by ${result.signal}` : `exit ${result.code}`;
        throw new Error(`copilot ${reason}: ${(result.stderr || result.stdout).trim().slice(0, 500)}`);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    await sleep(5000 * 2 ** attempt);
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
  const bin = process.env.COPILOT_BIN || 'copilot';
  const catalog = loadCatalog(fileURLToPath(new URL('../rules/', import.meta.url)));

  const jobs = [];
  for (const c of CASES) {
    for (const prompt of c.prompts) {
      for (const variant of ['without', 'with']) {
        const agentsFile = variant === 'with' ? agentsFileFor(c.rule, catalog) : null;
        for (let s = 0; s < opts.samples; s++) jobs.push({ c, prompt, variant, agentsFile });
      }
    }
  }
  console.error(`Running ${jobs.length} prompts through Copilot CLI with ${opts.model}...`);
  let done = 0;
  const replies = await pool(
    jobs.map((job) => async () => {
      const reply = await complete(bin, { prompt: job.prompt, model: opts.model, agentsFile: job.agentsFile });
      if (++done % 10 === 0) console.error(`${done}/${jobs.length}`);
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
