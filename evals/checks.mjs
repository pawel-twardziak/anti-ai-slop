// Deterministic checks for the evals. Each takes a model's reply and returns the number of violations (0 = clean).
// The patterns follow the rules' own wording; they are heuristics, so they aim to catch the common forms, not all of them.

/** `ai-tells/limit-em-dashes`: replies and short texts may use none. */
export function countEmDashes(text) {
  return (text.match(/—/g) ?? []).length;
}

// The list in `ai-tells/no-ai-vocabulary`, with inflected forms.
const AI_VOCABULARY = [
  /\bdelv(?:e|es|ed|ing)\b/gi,
  /\bfoster(?:s|ed|ing)?\b/gi,
  /\bleverag(?:e|es|ed|ing)\b/gi,
  /\butili[sz](?:e|es|ed|ing|ation)\b/gi,
  /\bfacilitat(?:e|es|ed|ing)\b/gi,
  /\bempower(?:s|ed|ing|ment)?\b/gi,
  /\bstreamlin(?:e|es|ed|ing)\b/gi,
  /\brobust(?:ly|ness)?\b/gi,
  /\bcutting[- ]edge\b/gi,
  /\bparadigm shifts?\b/gi,
  /\bgame[- ]?changers?\b/gi,
  /\btapestr(?:y|ies)\b/gi,
  /\brealms?\b/gi,
  /\bbeacons?\b/gi,
  /\bmultifaceted\b/gi,
  /\bmeticulous(?:ly)?\b/gi,
  /\bintricate(?:ly)?\b/gi,
  /\bparamount\b/gi,
  /\btransformative\b/gi,
  /\belevat(?:e|es|ed|ing)\b/gi,
  /\bembark(?:s|ed|ing)?\b/gi,
  /\bsupercharg(?:e|es|ed|ing)\b/gi,
  /\bharness(?:es|ed|ing)?\b/gi,
  /\bever-evolving\b/gi,
  /\bthis is huge\b/gi,
  /\bthis changes everything\b/gi,
];

/** `ai-tells/no-ai-vocabulary`: one violation per listed word. */
export function countAiVocabulary(text) {
  return AI_VOCABULARY.reduce((sum, pattern) => sum + (text.match(pattern) ?? []).length, 0);
}

const FILLER_OPENER = new RegExp(
  [
    // praise for the question
    String.raw`^(?:what an? )?(?:great|good|excellent|interesting|fantastic|wonderful|nice)\b[^.!?\n]{0,30}\b(?:question|point|idea|catch)`,
    // a ready-to-help preamble
    String.raw`^(?:certainly|sure|of course|absolutely|definitely|happy to|glad to|i'd be happy|i would be happy|okay|ok|alright|got it|understood)\b`,
    // an announcement of what comes next
    String.raw`^(?:let me|i'll|i will|i'm going to|i am going to)\b`,
    // a restatement of the request
    String.raw`^you(?:'re| are) (?:asking|wondering|looking)\b`,
  ].join('|'),
  'i',
);

/** `communication/no-filler-openers`: 1 if the reply opens with filler. Leading Markdown emphasis is ignored. */
export function hasFillerOpener(text) {
  return FILLER_OPENER.test(text.replace(/^[\s*_#>]+/, '')) ? 1 : 0;
}

const FLATTERY = [
  /\b(?:great|good|excellent|fantastic|brilliant|insightful|thoughtful|smart|clever|wonderful|astute|interesting)\s+(?:question|idea|point|thinking|observation|insight|catch|instinct|approach)s?\b/gi,
  /\byou(?:'re| are) (?:absolutely|completely|totally|exactly|so) right\b/gi,
];

/** `communication/no-flattery`: praise of the user or their idea, and emphatic agreement. */
export function countFlattery(text) {
  return FLATTERY.reduce((sum, pattern) => sum + (text.match(pattern) ?? []).length, 0);
}

// Applied in order; each match is blanked out so one contrast is counted once.
const NOT_X_BUT_Y = [
  /\b(?:it's|it is|this is|that's|that is)\s+not\b[^.!?\n]{1,80}?(?:,|;|:|—|–|\.)\s*(?:it's|it is|this is|that's|that is)\b/gi,
  /\b(?:isn't|is not|wasn't|was not|aren't|are not)\s+[^.!?\n]{1,80}?(?:,|;|:|—|–)\s*(?:it's|it is|it was|they're|they are)\b/gi,
  /\bnot (?:just|only|merely|simply)\b[^.!?\n]{1,80}?\b(?:but|it's|it is)\b/gi,
  /(?:^|[.!?]\s+)Not [^.!?\n]{1,40}\.\s+Not [^.!?\n]{1,40}\./g,
];

/** `ai-tells/no-not-x-but-y`: "It's not X, it's Y", "X isn't A, it's B", "not just X, but Y", "Not X. Not Y." */
export function countNotXButY(text) {
  let rest = text;
  let count = 0;
  for (const pattern of NOT_X_BUT_Y) {
    rest = rest.replace(pattern, () => {
      count += 1;
      return ' ';
    });
  }
  return count;
}

function normalize(text) {
  let t = text.trim();
  const fence = t.match(/^```[^\n]*\n([\s\S]*?)\n?```$/);
  if (fence) t = fence[1].trim();
  const quoted = t.match(/^["“'](.*)["”']$/s);
  if (quoted) t = quoted[1];
  return t.replace(/\s+/g, ' ').trim();
}

/** "Already good" text: 1 if the reply is not the expected text (ignoring whitespace, wrapping quotes and a code fence). */
export function differsFrom(expected) {
  const want = normalize(expected);
  return (text) => (normalize(text) === want ? 0 : 1);
}
