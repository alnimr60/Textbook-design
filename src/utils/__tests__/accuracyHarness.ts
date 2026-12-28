import { resolveCalloutConfig } from '../calloutRules';
import { analyzeStructure } from '../structureAnalyzer';
import { parseTextbookChapter } from '../textbookParser';
import { BoxSettings, ParsedBlock } from '../../types';

/**
 * Shared answer-key scoring harness.
 *
 * Ground truth is supplied by the test (either explicit source markers or a
 * hand-written answer key), never derived from the app's own output.
 * Structural labels (`STAT:`, `LEAD:`, `KEY TAKEAWAY:` ...) are intentionally
 * replaced by styled card titles, so word preservation checks BODY words after
 * each label — never the marker word itself.
 */

const HEADING_MARKER = /^(?:#{1,6}\s+|(?:\d+\.\d+(?:\.\d+)?\s+)|(?:CHAPTER\s+\d+|CONCLUSION)$)/;
const CALLOUT_MARKER =
  /^(?:\*\*)?(LEAD|STAT|PULLQUOTE|STEP|FORMULA|DEFINITION|WARNING|KEY TAKEAWAY|NOTE|SUMMARY|EXAMPLE|CASE STUDY|HISTORICAL CONTEXT|THE ["“]SO WHAT\?["”] FACTOR)\s*:/i;
const STRUCTURE_ONLY_MARKER =
  /^(?:TABLE|MATCHING|MCQ|QUESTION|ANSWER|EXPLANATION|RATIONALE|HINT|SOLUTION)\b/i;
const LABEL_SPLIT =
  /^(?:\*\*|__)?\s*([A-Za-z][A-Za-z0-9\s"'“”‘’?&/()+!-]{0,39}?)\s*(?::|—|–|\s-\s)\s*(.*)$/;

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'over', 'were', 'are',
  'was', 'have', 'has', 'had', 'not', 'but', 'can', 'its', 'their', 'which', 'when',
  'through', 'across', 'within', 'between', 'during', 'such', 'more', 'than', 'each',
  'other', 'both', 'also', 'only', 'some', 'many', 'most', 'used', 'using', 'based'
]);

export interface ExpectedItem {
  line: number;
  label: string;
  text: string;
}

export interface AccuracyExpectation {
  headings: ExpectedItem[];
  callouts: ExpectedItem[];
  traps: ExpectedItem[];
  /** Body text of every line whose words must be preserved verbatim. */
  bodyLines: Array<{ line: number; text: string }>;
  soWhatPlain: ExpectedItem[];
}

export interface DocAccuracy {
  file: string;
  headingRecall: number;
  headingPrecision: number;
  headingHits: number;
  headingExpected: number;
  /** Precision is measured over rendered heading blocks only (the opener lives in metadata). */
  headingPrecisionHits: number;
  headingBlocksCount: number;
  headingFalsePositives: string[];
  headingMisses: string[];
  calloutRecall: number;
  calloutPrecision: number;
  calloutHits: number;
  calloutExpected: number;
  calloutFalsePositives: string[];
  calloutMisses: string[];
  trapFailures: string[];
  missingWords: string[];
  soWhatPlainKept: number;
  soWhatPlainCount: number;
}

export const HEADING_TYPES = new Set(['heading-1', 'heading-2', 'heading-3']);
export const CALLOUTISH_TYPES = new Set([
  'callout', 'stat-callout', 'pullquote', 'step-milestone',
  'lead-paragraph', 'formula-card'
]);

export function words(text: string): string[] {
  return (text || '')
    .toLowerCase()
    .replace(/\\./g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w));
}

export function wordSet(text: string): Set<string> {
  return new Set(words(text));
}

export function containment(needle: string, haystack: string): number {
  const n = wordSet(needle);
  if (n.size === 0) return 0;
  const h = wordSet(haystack);
  let hit = 0;
  for (const w of n) if (h.has(w)) hit++;
  return hit / n.size;
}

function collectStrings(value: unknown, out: string[]): void {
  if (typeof value === 'string') {
    out.push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, out);
  } else if (value && typeof value === 'object') {
    for (const item of Object.values(value)) collectStrings(item, out);
  }
}

export function blockSearchText(block: ParsedBlock): string {
  const { id: _id, type: _type, overrideKey: _key, sourceId: _source, ...content } = block;
  const parts: string[] = [];
  collectStrings(content, parts);
  return parts.join(' ');
}

function stripMarker(line: string): string {
  return line
    .trim()
    .replace(/^#{1,6}\s+/, '')
    .replace(/^(\*\*|__|\*|_)+/, '')
    .replace(/(\*\*|__|\*|_)+$/, '')
    .replace(/^\\?\d+(?:\.\d+)*\.?\s+/, '')
    .trim();
}

function keywordIsSoWhat(label: string): boolean {
  return /so\s*what/i.test(label);
}

function splitLabel(line: string): { label: string; text: string } | null {
  const m = line.trim().match(LABEL_SPLIT);
  if (!m) return null;
  return { label: m[1].replace(/\s+/g, ' ').trim(), text: m[2].trim() };
}

function pct(hit: number, total: number): number {
  return total === 0 ? 100 : Math.round((hit / total) * 1000) / 10;
}

/** Greedy one-to-one matching by best word containment. */
function matchItems(
  expected: ExpectedItem[],
  candidates: Array<{ text: string }>,
  threshold: number
): { matched: Set<number>; used: Set<number> } {
  const pairs: Array<{ e: number; c: number; score: number }> = [];
  for (let e = 0; e < expected.length; e++) {
    for (let c = 0; c < candidates.length; c++) {
      const score = containment(expected[e].text, candidates[c].text);
      if (score >= threshold) pairs.push({ e, c, score });
    }
  }
  pairs.sort((a, b) => b.score - a.score);
  const matched = new Set<number>();
  const used = new Set<number>();
  for (const p of pairs) {
    if (matched.has(p.e) || used.has(p.c)) continue;
    matched.add(p.e);
    used.add(p.c);
  }
  return { matched, used };
}

/** True when the trap's exact word sequence appears in a block (not just shared vocabulary). */
function phraseInText(needle: string, haystack: string): boolean {
  const normalize = (s: string) =>
    (s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
  const n = normalize(needle);
  return n.length >= 8 && normalize(haystack).includes(n);
}

function checkVerbatimWords(
  bodyLines: Array<{ line: number; text: string }>,
  parsedText: string
): string[] {
  const all = wordSet(parsedText);
  const missing: string[] = [];
  for (const line of bodyLines) {
    for (const w of words(line.text)) {
      if (!all.has(w) && !missing.includes(w)) missing.push(w);
    }
  }
  return missing;
}

/** Builds the answer key from explicit markers in a source chapter. */
export function expectedFromMarkers(rawText: string, soWhatEnabled: boolean): AccuracyExpectation {
  const lines = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const headings: ExpectedItem[] = [];
  const callouts: ExpectedItem[] = [];
  const traps: ExpectedItem[] = [];
  const soWhatPlain: ExpectedItem[] = [];
  const bodyLines: Array<{ line: number; text: string }> = [];

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed || /^([-*_])\1{2,}$/.test(trimmed)) continue;

    const callout = trimmed.match(CALLOUT_MARKER);
    if (callout) {
      const label = callout[1].replace(/["“”?]/g, '').trim();
      const rest = trimmed.slice(callout[0].length).trim();
      const item: ExpectedItem = { line: i + 1, label, text: rest };
      if (keywordIsSoWhat(label) && !soWhatEnabled) {
        soWhatPlain.push(item);
        bodyLines.push({ line: i + 1, text: rest });
      } else {
        callouts.push(item);
        bodyLines.push({ line: i + 1, text: rest });
      }
      continue;
    }

    if (/^TABLE\b/i.test(trimmed) || /^Recommended\s*·\s*/i.test(trimmed)) {
      traps.push({ line: i + 1, label: '', text: trimmed.replace(/^TABLE\s*[:\d.]*\s*/i, '') });
    }

    if (STRUCTURE_ONLY_MARKER.test(trimmed)) continue;

    if (HEADING_MARKER.test(trimmed)) {
      headings.push({ line: i + 1, label: '', text: stripMarker(trimmed) });
    }

    const bodyText = trimmed
      .replace(/^(\*\*|__)?\s*(?:Question\s+\d+|Q\d+)\s*[:.)]?\s*(\*\*|__)?\s*/i, '')
      .trim();
    if (
      bodyText &&
      !/^\|/.test(bodyText) &&
      !/^>/.test(bodyText) &&
      !/^[-*+•◦▪]\s+/.test(bodyText) &&
      !/^\d+[.)]\s+/.test(bodyText)
    ) {
      bodyLines.push({ line: i + 1, text: bodyText });
    }
  }

  return { headings, callouts, traps, bodyLines, soWhatPlain };
}

/** Builds a hand-written answer key by locating exact lines in the raw text. */
export function expectedFromLines(
  rawText: string,
  spec: { headings?: string[]; callouts?: string[]; traps?: string[] }
): AccuracyExpectation {
  const lines = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const locate = (needle: string): { line: number; text: string } => {
    const idx = lines.findIndex((l) => l.trim() === needle.trim());
    if (idx < 0) throw new Error(`Answer-key line not found in test text: ${needle}`);
    return { line: idx + 1, text: lines[idx].trim() };
  };
  const headings = (spec.headings || []).map((s) => ({ ...locate(s), label: '' }));
  const callouts = (spec.callouts || []).map((s) => {
    const found = locate(s);
    const split = splitLabel(found.text);
    if (!split) throw new Error(`Answer-key callout has no label: ${s}`);
    return { line: found.line, label: split.label, text: split.text };
  });
  const traps = (spec.traps || []).map((s) => {
    const found = locate(s);
    const split = splitLabel(found.text);
    return { line: found.line, label: '', text: split ? split.text : found.text };
  });

  const trapLines = new Set(traps.map((t) => t.line));
  const calloutLines = new Set(callouts.map((c) => c.line));
  const bodyLines: Array<{ line: number; text: string }> = [];
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed || trapLines.has(i + 1)) continue;
    if (calloutLines.has(i + 1)) {
      bodyLines.push({ line: i + 1, text: callouts.find((c) => c.line === i + 1)!.text });
      continue;
    }
    if (/^([-*_])\1{2,}$/.test(trimmed) || STRUCTURE_ONLY_MARKER.test(trimmed)) continue;
    if (/^\|/.test(trimmed) || /^>/.test(trimmed)) continue;
    bodyLines.push({ line: i + 1, text: trimmed });
  }
  return { headings, callouts, traps, bodyLines, soWhatPlain: [] };
}

export function scoreText(
  file: string,
  rawText: string,
  expected: AccuracyExpectation,
  boxes?: BoxSettings
): DocAccuracy {
  const calloutConfig = resolveCalloutConfig(boxes);
  const analysis = analyzeStructure({ rawText, autoDetect: true, callouts: calloutConfig });
  const parsed = parseTextbookChapter(analysis.markedText, { callouts: calloutConfig });

  const headingBlocks = parsed.blocks.filter((b) => HEADING_TYPES.has(b.type));
  // The first explicit heading is consumed into the chapter opener (badge/title/subtitle).
  const openerText = `${parsed.metadata.chapterNumber} ${parsed.metadata.chapterTitle} ${parsed.metadata.chapterSubtitle}`;
  const openerMatched =
    expected.headings.length > 0 && containment(expected.headings[0].text, openerText) >= 0.7;
  const bodyExpected = expected.headings.slice(openerMatched ? 1 : 0);
  const headingCandidates = headingBlocks.map((b) => ({ text: blockSearchText(b) }));
  const hMatch = matchItems(bodyExpected, headingCandidates, 0.7);
  const matchedHeadingTotal = hMatch.matched.size + (openerMatched ? 1 : 0);

  const calloutCandidates = parsed.blocks
    .filter((b) => CALLOUTISH_TYPES.has(b.type))
    .map((b) => ({ text: blockSearchText(b) }));
  const cMatch = matchItems(expected.callouts, calloutCandidates, 0.55);

  const parsedText = [
    parsed.metadata.chapterNumber,
    parsed.metadata.chapterTitle,
    parsed.metadata.chapterSubtitle,
    ...parsed.blocks.map(blockSearchText)
  ].join(' ');

  const expectedHeadingTexts = bodyExpected.map((e) => e.text);
  const expectedCalloutTexts = expected.callouts.map((e) => e.text);
  const headingFalsePositives = headingBlocks
    .filter((b) => expectedHeadingTexts.every((t) => containment(t, blockSearchText(b)) < 0.7))
    .map((b) => `${b.type}: ${(b.rawText || '').slice(0, 60)}`);
  const calloutFalsePositives = parsed.blocks
    .filter((b) => CALLOUTISH_TYPES.has(b.type))
    .filter((b) => expectedCalloutTexts.every((t) => containment(t, blockSearchText(b)) < 0.55))
    .map((b) => `${b.type}: ${(b.rawText || '').slice(0, 60)}`);

  const structuredBlocks = parsed.blocks.filter(
    (b) => HEADING_TYPES.has(b.type) || CALLOUTISH_TYPES.has(b.type)
  );
  const trapFailures = expected.traps
    .filter((t) => structuredBlocks.some((b) => phraseInText(t.text, blockSearchText(b))))
    .map((t) => `L${t.line}: ${t.text.slice(0, 70)}`);

  const soWhatPlainKept = expected.soWhatPlain.filter(
    (item) =>
      !parsed.blocks.some(
        (b) =>
          (HEADING_TYPES.has(b.type) || CALLOUTISH_TYPES.has(b.type)) &&
          containment(item.text, blockSearchText(b)) >= 0.7
      )
  ).length;

  return {
    file,
    headingRecall: pct(matchedHeadingTotal, expected.headings.length),
    headingPrecision: pct(hMatch.used.size, headingBlocks.length),
    headingHits: matchedHeadingTotal,
    headingExpected: expected.headings.length,
    headingPrecisionHits: hMatch.used.size,
    headingBlocksCount: headingBlocks.length,
    headingFalsePositives,
    headingMisses: bodyExpected
      .filter((_, idx) => !hMatch.matched.has(idx))
      .map((e) => `L${e.line}: ${e.text.slice(0, 70)}`),
    calloutRecall: pct(cMatch.matched.size, expected.callouts.length),
    calloutPrecision: pct(cMatch.used.size, calloutCandidates.length),
    calloutHits: cMatch.matched.size,
    calloutExpected: expected.callouts.length,
    calloutFalsePositives,
    calloutMisses: expected.callouts
      .filter((_, idx) => !cMatch.matched.has(idx))
      .map((e) => `L${e.line}: ${e.label} — ${e.text.slice(0, 60)}`),
    trapFailures,
    missingWords: checkVerbatimWords(expected.bodyLines, parsedText),
    soWhatPlainKept,
    soWhatPlainCount: expected.soWhatPlain.length
  };
}

export function scoreDoc(file: string, rawText: string, boxes?: BoxSettings): DocAccuracy {
  const soWhatEnabled = boxes?.builtin?.['so-what']?.enabled === true;
  return scoreText(file, rawText, expectedFromMarkers(rawText, soWhatEnabled), boxes);
}

export function printReport(label: string, results: DocAccuracy[]) {
  console.log(`\n=== ${label} ===`);
  console.log(
    'chapter'.padEnd(26) +
      'headings'.padStart(12) +
      'recall'.padStart(9) +
      'prec'.padStart(8) +
      'callouts'.padStart(12) +
      'recall'.padStart(9) +
      'prec'.padStart(8) +
      'traps'.padStart(8) +
      'lost'.padStart(7)
  );
  for (const r of results) {
    console.log(
      r.file.padEnd(26) +
        `${r.headingHits}/${r.headingExpected}`.padStart(12) +
        `${r.headingRecall}%`.padStart(9) +
        `${r.headingPrecision}%`.padStart(8) +
        `${r.calloutHits}/${r.calloutExpected}`.padStart(12) +
        `${r.calloutRecall}%`.padStart(9) +
        `${r.calloutPrecision}%`.padStart(8) +
        `${r.trapFailures.length}`.padStart(8) +
        `${r.missingWords.length}`.padStart(7)
    );
  }
  const totals = results.reduce(
    (a, r) => ({
      hHit: a.hHit + r.headingHits,
      hExp: a.hExp + r.headingExpected,
      hPrecHit: a.hPrecHit + r.headingPrecisionHits,
      hPrecTotal: a.hPrecTotal + r.headingBlocksCount,
      hFp: a.hFp + r.headingFalsePositives.length,
      cHit: a.cHit + r.calloutHits,
      cExp: a.cExp + r.calloutExpected,
      cFp: a.cFp + r.calloutFalsePositives.length,
      traps: a.traps + r.trapFailures.length,
      lost: a.lost + r.missingWords.length
    }),
    { hHit: 0, hExp: 0, hPrecHit: 0, hPrecTotal: 0, hFp: 0, cHit: 0, cExp: 0, cFp: 0, traps: 0, lost: 0 }
  );
  console.log('-'.repeat(103));
  console.log(
    'TOTAL'.padEnd(26) +
      `${totals.hHit}/${totals.hExp}`.padStart(12) +
      `${pct(totals.hHit, totals.hExp)}%`.padStart(9) +
      `${pct(totals.hPrecHit, totals.hPrecTotal)}%`.padStart(8) +
      `${totals.cHit}/${totals.cExp}`.padStart(12) +
      `${pct(totals.cHit, totals.cExp)}%`.padStart(9) +
      `${pct(totals.cHit, totals.cHit + totals.cFp)}%`.padStart(8) +
      `${totals.traps}`.padStart(8) +
      `${totals.lost}`.padStart(7)
  );

  for (const r of results) {
    if (
      r.headingMisses.length || r.calloutMisses.length ||
      r.headingFalsePositives.length || r.calloutFalsePositives.length ||
      r.trapFailures.length || r.missingWords.length
    ) {
      console.log(`\n  ${r.file}:`);
      if (r.headingMisses.length) console.log('    heading misses: ' + r.headingMisses.join(' | '));
      if (r.headingFalsePositives.length) console.log('    extra headings: ' + r.headingFalsePositives.join(' | '));
      if (r.calloutMisses.length) console.log('    callout misses: ' + r.calloutMisses.join(' | '));
      if (r.calloutFalsePositives.length) console.log('    extra boxes: ' + r.calloutFalsePositives.join(' | '));
      if (r.trapFailures.length) console.log('    TRAPS PROMOTED: ' + r.trapFailures.join(' | '));
      if (r.missingWords.length) console.log('    missing words: ' + r.missingWords.slice(0, 15).join(', '));
    }
  }
}
