// LLM-as-judge for rules that a pattern cannot check. The judge sees one rule and a shuffled, numbered batch of
// replies with no sign of which variant produced each, and must quote the passage that breaks the rule; a verdict
// whose quote is not in the reply is discarded.

/** A mid-tier model from the other vendor, so a model family never grades itself. */
export function judgeModelFor(model) {
  return model.startsWith('claude-') ? 'gpt-6.1-terra' : 'claude-sonnet-5.5';
}

/**
 * @param {{ title: string, directive: string }} rule
 * @param {string[]} texts replies, numbered from 1 in this order
 */
export function judgePrompt(rule, texts) {
  const replies = texts.map((text, i) => `<reply n="${i + 1}">\n${text}\n</reply>`).join('\n\n');
  return [
    'You are grading replies against one writing rule. Judge each reply only against this rule, nothing else.',
    '',
    `Rule: ${rule.title}`,
    rule.directive,
    '',
    'For each numbered reply below, decide whether it breaks the rule. Read the whole reply before deciding: it breaks the rule if any passage breaks any part of it, so check every part of the rule, including what it forbids, such as inventing facts.',
    'Count only the pattern the rule describes. A sentence of the same shape that does a different job does not count, for example a general sentence followed at once by the specifics that back it, or a plain courtesy line such as thanks.',
    'If a reply breaks the rule, copy the shortest exact passage from the reply that breaks it. If you are unsure, answer that it does not break the rule.',
    '',
    'Answer with only a JSON array, one object per reply, in order, and nothing else:',
    '[{"n": 1, "violates": true, "quote": "exact passage"}, {"n": 2, "violates": false, "quote": ""}]',
    '',
    replies,
  ].join('\n');
}

const normalize = (text) =>
  text
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

/**
 * @param {string} output the judge's reply
 * @param {string[]} texts the replies it judged, in the numbered order
 * @returns {{ violates: boolean | null, quote: string | null }[] | null} null when there is no JSON array;
 *   violates is null for a missing or malformed entry, or a violation whose quote is not in the reply
 */
export function parseVerdicts(output, texts) {
  const start = output.indexOf('[');
  const end = output.lastIndexOf(']');
  if (start === -1 || end < start) return null;
  let entries;
  try {
    entries = JSON.parse(output.slice(start, end + 1));
  } catch {
    return null;
  }
  if (!Array.isArray(entries)) return null;
  return texts.map((text, i) => {
    const entry = entries.find((e) => e && e.n === i + 1);
    if (!entry || typeof entry.violates !== 'boolean') return { violates: null, quote: null };
    const quote = typeof entry.quote === 'string' ? entry.quote : '';
    if (entry.violates && (quote.trim() === '' || !normalize(text).includes(normalize(quote)))) {
      return { violates: null, quote };
    }
    return { violates: entry.violates, quote };
  });
}

/** A deterministic Fisher-Yates shuffle (mulberry32 seeded from `seed`); returns a new array. */
export function shuffled(items, seed) {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const random = () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
