#!/usr/bin/env node
// Measures how often the LLM judge agrees with a human on evals/judge-reference.json: replies a maintainer graded by
// hand. Run it after changing the judge prompt or a judged rule. Each reply goes to the judge the evals would use
// for it (the other vendor's mid-tier model), grouped per rule and judge, shuffled and unlabeled.
//
//   node scripts/check-judge.mjs [--judge-model <id>]
//
// Needs Copilot CLI signed in, like scripts/run-evals.mjs.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCatalog } from '../lib/catalog.mjs';
import { judgeModelFor, judgePrompt, parseVerdicts, shuffled } from '../evals/judge.mjs';
import { complete, pool } from './run-evals.mjs';

const CONCURRENCY = 2;

/**
 * @param {{ rule: string, violates: boolean }[]} items
 * @param {{ violates: boolean | null, quote: string | null }[]} verdicts the judge's verdict for each item, same order
 */
export function scoreAgreement(items, verdicts) {
  const score = { agree: 0, total: items.length, noVerdict: 0, byRule: new Map(), misses: [] };
  items.forEach((item, i) => {
    const verdict = verdicts[i];
    const row = score.byRule.get(item.rule) ?? { agree: 0, total: 0 };
    row.total++;
    if (verdict.violates === null) score.noVerdict++;
    if (verdict.violates === item.violates) {
      score.agree++;
      row.agree++;
    } else {
      score.misses.push({ item, verdict });
    }
    score.byRule.set(item.rule, row);
  });
  return score;
}

const pct = (agree, total) => `${agree}/${total} (${total ? Math.round((100 * agree) / total) : 0}%)`;
const verdictText = (v) => (v === null ? 'no verdict' : v ? 'violation' : 'no violation');

export function formatAgreement(score) {
  const lines = [
    '## Judge agreement with human verdicts',
    '',
    `Overall: ${pct(score.agree, score.total)}, ${score.noVerdict} without a valid verdict.`,
    '',
    '| Rule | Agree |',
    '|---|---|',
    ...[...score.byRule].map(([rule, row]) => `| \`${rule}\` | ${row.agree}/${row.total} |`),
  ];
  if (score.misses.length) lines.push('', '### Disagreements', '');
  for (const { item, verdict } of score.misses) {
    const quote = verdict.violates && verdict.quote ? ` ("${verdict.quote}")` : '';
    lines.push(
      `- \`${item.rule}\`, prompt "${item.prompt}": human: ${verdictText(item.violates)}, judge: ${verdictText(verdict.violates)}${quote}`,
    );
  }
  return lines.join('\n') + '\n';
}

async function main() {
  const argv = process.argv.slice(2);
  let override = null;
  if (argv[0] === '--judge-model' && argv[1]) override = argv[1];
  else if (argv.length) throw new Error(`Unknown or incomplete option: ${argv[0]}`);

  const bin = process.env.COPILOT_BIN || 'copilot';
  const catalog = loadCatalog(fileURLToPath(new URL('../rules/', import.meta.url)));
  const items = JSON.parse(readFileSync(new URL('../evals/judge-reference.json', import.meta.url), 'utf8'));

  const groups = new Map();
  items.forEach((item, index) => {
    const judge = override ?? judgeModelFor(item.model);
    const key = `${item.rule}:${judge}`;
    if (!groups.has(key)) groups.set(key, { rule: item.rule, judge, indexes: [] });
    groups.get(key).indexes.push(index);
  });

  const verdicts = items.map(() => ({ violates: null, quote: null }));
  console.error(`Judging ${items.length} reference replies in ${groups.size} calls...`);
  await pool(
    [...groups.entries()].map(([key, group]) => async () => {
      const order = shuffled(group.indexes, key);
      const texts = order.map((i) => items[i].reply);
      const prompt = judgePrompt(catalog.rules.get(group.rule), texts);
      let parsed = null;
      for (let attempt = 1; attempt <= 2 && parsed === null; attempt++) {
        parsed = parseVerdicts(await complete(bin, { prompt, model: group.judge, agentsFile: null }), texts);
      }
      if (parsed === null) console.error(`warning: no valid verdicts from ${group.judge} for ${group.rule}`);
      else order.forEach((i, k) => (verdicts[i] = parsed[k]));
    }),
    CONCURRENCY,
  );

  process.stdout.write(formatAgreement(scoreAgreement(items, verdicts)));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`error: ${error.message}`);
    process.exit(1);
  });
}
