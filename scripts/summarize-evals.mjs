#!/usr/bin/env node
// Combines the replies files of several eval runs (one per model) into one Markdown table: a row per case,
// a column per model, each cell "without → with" as replies that break the rule out of all replies.
// Usage: node scripts/summarize-evals.mjs <dir with replies JSON files, searched recursively> [--models a,b,c]
import { appendFileSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CASES } from '../evals/cases.mjs';

/**
 * @param {{ case: string, variant: 'without' | 'with', violations: number }[]} replies
 * @param {string} caseId
 */
export function tally(replies, caseId) {
  const count = (variant) => {
    const mine = replies.filter((r) => r.case === caseId && r.variant === variant);
    return { violations: mine.filter((r) => r.violations > 0).length, total: mine.length };
  };
  return { without: count('without'), with: count('with') };
}

/**
 * @param {{ model: string, samples: number, replies: { case: string, variant: string, violations: number }[] }[]} runs
 * @param {string[]} models column order; models with no run show "no result"
 */
export function formatMatrix(runs, models) {
  const byModel = new Map(runs.map((run) => [run.model, run]));
  const lines = [
    '## Rule evals across models',
    '',
    'Each cell: replies that break the rule without the rule → with it. Copilot CLI; rules as in this commit.',
    '',
    `| Case | ${models.join(' | ')} |`,
    `|---|${models.map(() => '---').join('|')}|`,
  ];
  for (const c of CASES) {
    const cells = models.map((model) => {
      const run = byModel.get(model);
      if (!run) return 'no result';
      const t = tally(run.replies, c.id);
      if (t.without.total + t.with.total === 0) return 'no result';
      return `${t.without.violations}/${t.without.total} → ${t.with.violations}/${t.with.total}`;
    });
    lines.push(`| ${c.id} | ${cells.join(' | ')} |`);
  }
  return lines.join('\n') + '\n';
}

function jsonFiles(dir) {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
    .map((entry) => join(entry.parentPath, entry.name));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [dir, flag, list] = process.argv.slice(2);
  if (!dir) {
    console.error('usage: node scripts/summarize-evals.mjs <dir> [--models a,b,c]');
    process.exit(1);
  }
  const runs = jsonFiles(dir).map((file) => JSON.parse(readFileSync(file, 'utf8')));
  const models = flag === '--models' && list ? list.split(',').map((m) => m.trim()).filter(Boolean) : runs.map((r) => r.model);
  const table = formatMatrix(runs, models);
  process.stdout.write(table);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, table);
}
