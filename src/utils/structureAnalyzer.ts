import {
  BlockType,
  CalloutType,
  PasteHint,
  StructureDetection
} from '../types';
import { ResolvedCalloutConfig, lineLooksLikeCallout, resolveCalloutConfig } from './calloutRules';

export interface StructureAnalysisInput {
  rawText: string;
  autoDetect?: boolean;
  pasteHints?: PasteHint[];
  /** Same callout rules given to the parser, so labelled boxes never become headings. */
  callouts?: ResolvedCalloutConfig;
}

export interface StructureAnalysisResult {
  /** Text handed to the block parser. It may contain hidden markers, but never different wording. */
  markedText: string;
  detections: StructureDetection[];
}

const KNOWN_HEADING_PHRASES = new Set([
  'introduction', 'overview', 'abstract', 'objectives', 'learning objectives', 'aims', 'aim',
  'definition', 'definitions', 'terminology', 'key terms', 'key concepts',
  'causes', 'etiology', 'aetiology', 'risk factors', 'pathophysiology', 'pathogenesis',
  'mechanism', 'mechanisms', 'anatomy', 'physiology', 'histology', 'embryology',
  'classification', 'types', 'stages', 'grades', 'epidemiology', 'incidence', 'prevalence',
  'clinical features', 'clinical presentation', 'signs', 'symptoms', 'signs and symptoms',
  'presentation', 'history', 'physical examination', 'examination', 'investigations',
  'diagnosis', 'diagnostic criteria', 'differential diagnosis', 'differentials', 'management',
  'treatment', 'therapy', 'pharmacology', 'medications', 'drugs', 'procedures', 'surgery',
  'complications', 'prognosis', 'prevention', 'screening', 'follow up', 'follow-up',
  'summary', 'key points', 'key takeaways', 'takeaways', 'takeaway', 'high yield', 'high-yield',
  'conclusion', 'conclusions', 'questions', 'questions and answers', 'mcqs', 'mcq',
  'self assessment', 'self-assessment', 'review questions', 'practice questions', 'answers',
  'references', 'further reading', 'case study', 'case studies', 'clinical pearls', 'pearls',
  'red flags', 'warning signs', 'approach', 'algorithm', 'stepwise approach', 'examples',
  'example', 'note', 'important', 'clinical correlation', 'correlation', 'applied anatomy'
]);

const SENTENCE_STARTERS = new Set([
  'the', 'this', 'these', 'those', 'that', 'it', 'its', 'they', 'their', 'we', 'our', 'i',
  'a', 'an', 'in', 'on', 'at', 'for', 'of', 'to', 'from', 'with', 'by', 'as', 'if', 'when',
  'while', 'because', 'although', 'though', 'however', 'therefore', 'thus', 'hence', 'also',
  'there', 'here', 'most', 'many', 'some', 'all', 'each', 'every', 'both', 'few', 'several',
  'patients', 'treatment', 'management', 'diagnosis', 'note', 'remember', 'always', 'never',
  'consider', 'avoid', 'use', 'give', 'check', 'monitor', 'refer', 'start', 'stop', 'do', 'does',
  'is', 'are', 'was', 'were', 'can', 'may', 'might', 'must', 'should', 'will', 'would'
].map((word) => word.toLowerCase()));

const MINOR_TITLE_WORDS = new Set([
  'a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'from', 'in', 'into', 'nor', 'of', 'on',
  'or', 'over', 'per', 'the', 'to', 'via', 'with', 'without'
]);

const CALLOUT_PREFIX =
  /^(?:definition|def|meaning|key\s+takeaway|takeaway|key\s+point|important|note|remark|insight|example|worked\s+example|case\s+study|warning|caution|pitfall|theorem|law|lemma|summary|so\s+what\??|the\s+["“]?so\s+what\??["”]?\s+factor|clinical\s+pearl|pearl|mcq|quiz|question|problem|exercise|review\s+question|stat|metric|finding|pullquote|quote|featured\s+quote|step|phase|stage|formula|equation|matching|table|answer|explanation|hint|solution)\b[\s*_]*[:\-–—]/i;

function stripSurroundingEmphasis(text: string): string {
  return text.replace(/^(\*\*|__|\*|_)+/, '').replace(/(\*\*|__|\*|_)+$/, '').trim();
}

function normalizeKnownPhrase(text: string): string {
  let t = stripSurroundingEmphasis(text).toLowerCase();
  t = t.replace(/^\(?[0-9]+(?:[.)]\d+)*\)?[.):\-\s]+/i, '');
  t = t.replace(/^(?:chapter|section|part|unit|topic|module)\s+[0-9ivxlcdm]+[.:\-\s]+/i, '');
  t = t.replace(/\s*\((?:cont(?:inued)?|cont'd)\.?\)\s*$/i, '');
  t = t.replace(/[:：]\s*$/, '');
  t = t.replace(/\s+/g, ' ').trim();
  return t;
}

function isKnownHeading(text: string): boolean {
  return KNOWN_HEADING_PHRASES.has(normalizeKnownPhrase(text));
}

function hasSentencePunctuation(text: string): boolean {
  return /[.,;:!?]$/.test(text) || /\s+[=+→←]|\|/.test(text);
}

function isAllCapsHeading(text: string): boolean {
  const stripped = stripSurroundingEmphasis(text).replace(/[0-9\s.\-–—:()/]/g, '');
  if (stripped.length < 3) return false;
  if (!/[A-Za-z]{3,}/.test(stripped)) return false;
  return stripped === stripped.toUpperCase() && stripped !== stripped.toLowerCase();
}

function isTitleLike(text: string): boolean {
  const words = stripSurroundingEmphasis(text).split(/\s+/).filter(Boolean);
  if (words.length === 0) return false;
  const first = words[0];
  if (!/^["'“(\[]?[A-Z0-9]/.test(first)) return false;
  const significant = words.filter((w, idx) => {
    const clean = w.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '').toLowerCase();
    return idx === 0 || idx === words.length - 1 || !MINOR_TITLE_WORDS.has(clean);
  });
  if (significant.length === 0) return false;
  let capped = 0;
  for (const word of significant) {
    const clean = word.replace(/^[^A-Za-z0-9]+/, '');
    if (/^[A-Z]/.test(clean)) capped++;
  }
  return capped / significant.length >= 0.75;
}

function stripListPrefix(text: string): string {
  return text.replace(/^(?:[-*+•◦▪–—]\s+|\d+[.)]\s+|[a-zA-Z][.)]\s+)/, '').trim();
}

function isExplicitOrStructuralLine(trimmed: string): boolean {
  if (!trimmed) return true;
  if (/^#{1,6}\s+/.test(trimmed)) return true;
  if (/^!\[/.test(trimmed)) return true;
  if (/^<img\b/i.test(trimmed)) return true;
  if (/^```/.test(trimmed)) return true;
  if (/^\|/.test(trimmed)) return true;
  if (/^>\s?/.test(trimmed)) return true;
  if (/^([-*_])\1{2,}$/.test(trimmed)) return true;
  if (/^[-*+•◦▪]\s+/.test(trimmed)) return true;
  if (/^\d+[.)]\s+/.test(trimmed)) return true;
  if (/^[a-zA-Z][.)]\s+/.test(trimmed)) return true;
  if (/^[│┌┐└┘├┤┬┴┼─═↓↑]/.test(trimmed)) return true;
  return false;
}

function nextNonEmptyIndex(lines: string[], from: number): number {
  for (let i = from; i < lines.length; i++) {
    if (lines[i].trim()) return i;
  }
  return -1;
}

function prevNonEmptyIndex(lines: string[], from: number): number {
  for (let i = from; i >= 0; i--) {
    if (lines[i].trim()) return i;
  }
  return -1;
}

interface HeadingHit {
  level: 'heading-2' | 'heading-3';
  confidence: 'high' | 'medium';
  reason: StructureDetection['reason'];
}

function detectHeading(
  trimmed: string,
  index: number,
  lines: string[],
  firstContentIndex: number,
  callouts: ResolvedCalloutConfig
): HeadingHit | null {
  if (index === firstContentIndex) return null;
  if (lineLooksLikeCallout(trimmed, callouts)) return null;
  if (CALLOUT_PREFIX.test(trimmed)) return null;
  if (isExplicitOrStructuralLine(trimmed)) {
    // Numbered / labelled heading forms are not ordinary list lines; handle those separately below.
    const numberedHeading = trimmed.match(/^(\d+(?:\.\d+){1,3})\.?\s+(.+)$/);
    if (!numberedHeading) return null;
  }

  const text = stripSurroundingEmphasis(trimmed);
  if (text.length < 2 || text.length > 84) return null;
  if (hasSentencePunctuation(text)) return null;
  if (/https?:\/\//i.test(text)) return null;
  // Table captions and "Recommended · ..." study-promo lines are not headings.
  if (/^(?:TABLE|TABULAR)\b/i.test(text)) return null;
  if (/^(?:recommended|suggested|related|try|explore|download)\s*[·•|]\s*\S/i.test(text)) return null;
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length > 10) return null;

  // 1. Multi-level numbering: 1.2 Pathophysiology, 1.2.3 Details
  const multi = trimmed.match(/^(\d+(?:\.\d+){1,3})\.?\s+(.+)$/);
  if (multi) {
    const segments = multi[1].split('.').length;
    return {
      level: segments >= 3 ? 'heading-3' : 'heading-2',
      confidence: 'high',
      reason: 'heading-numbered'
    };
  }

  // 2. Single-level numbered heading (only when it is not the start of a numbered list)
  const single = trimmed.match(/^(\d+)[.)]\s+(.+)$/);
  if (single) {
    const rest = single[2].trim();
    const restWords = rest.split(/\s+/).filter(Boolean);
    if (restWords.length > 8 || restWords.length === 0) return null;
    const nextIdx = nextNonEmptyIndex(lines, index + 1);
    const nextLine = nextIdx >= 0 ? lines[nextIdx].trim() : '';
    const nextIsListItem = /^(?:\d+[.)]|[a-zA-Z][.)]|[-*+•◦▪])\s+/.test(nextLine);
    const previousIsBlank = index === 0 || !lines[index - 1].trim();
    if (!nextIsListItem && previousIsBlank && (isKnownHeading(rest) || isTitleLike(rest))) {
      return { level: 'heading-2', confidence: 'medium', reason: 'heading-numbered' };
    }
    return null;
  }

  // 3. Explicit "Section 2: Title" / "Part II — Title"
  if (/^(?:section|part|appendix)\s+[0-9ivxlcdm]+[.:\-–—]?\s+\S/i.test(text)) {
    return { level: 'heading-2', confidence: 'high', reason: 'heading-numbered' };
  }

  // 4. Common section headings, with or without numbering
  if (isKnownHeading(text)) {
    return { level: 'heading-2', confidence: 'high', reason: 'heading-known' };
  }

  // 4b. A list continuation word after a list item is not a heading.
  const prevIdx = prevNonEmptyIndex(lines, index - 1);
  const prevLine = prevIdx >= 0 ? lines[prevIdx].trim() : '';
  const prevIsList = /^(?:\d+[.)]|[-*•◦▪])\s+/.test(prevLine);
  if (
    prevIsList &&
    /^(?:first|second|third|fourth|fifth|next|another|last|final)\s+(?:point|item|one|thing|step)\b/i.test(text)
  ) {
    return null;
  }

  // 5. ALL CAPS standalone heading
  if (isAllCapsHeading(text) && words.length <= 8) {
    const previousBlank = index === 0 || !lines[index - 1].trim();
    const nextIdx = nextNonEmptyIndex(lines, index + 1);
    const nextBlank = nextIdx === -1 || nextIdx > index + 1;
    if (previousBlank || nextBlank) {
      return { level: 'heading-2', confidence: 'medium', reason: 'heading-caps' };
    }
  }

  // 6. Title-like standalone line, isolated from body text above
  const previousBlank = index === 0 || !lines[index - 1].trim();
  if (!previousBlank) return null;
  const firstWord = words[0].replace(/^[^A-Za-z0-9]+/, '').toLowerCase();
  const articleTitleStarters = new Set(['the', 'a', 'an', 'note']);
  if (SENTENCE_STARTERS.has(firstWord) && !articleTitleStarters.has(firstWord)) return null;
  if (!/^[A-Z0-9"“'([]/.test(text)) return null;

  if (isTitleLike(text) && words.length <= 10) {
    return { level: 'heading-2', confidence: 'medium', reason: 'heading-standalone' };
  }
  // Block sentence openers such as "The patient..." even with an article allowed above.
  if (articleTitleStarters.has(firstWord)) return null;

  // Sentence-case heading only when clearly isolated by blank lines on both sides
  const nextIdx = nextNonEmptyIndex(lines, index + 1);
  const nextIsBlankLine = nextIdx === -1 || nextIdx > index + 1;
  if (nextIsBlankLine && words.length <= 6) {
    return { level: 'heading-2', confidence: 'medium', reason: 'heading-standalone' };
  }

  return null;
}

function normalizeHintLines(text: string): string[] {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

function findHintPlacements(lines: string[], hints: PasteHint[]): Map<number, { hint: PasteHint; lineCount: number }> {
  const used = new Array<boolean>(lines.length).fill(false);
  const placements = new Map<number, { hint: PasteHint; lineCount: number }>();

  for (const hint of hints) {
    const hintLines = normalizeHintLines(hint.plainText);
    if (hintLines.length === 0) continue;

    for (let i = 0; i <= lines.length - hintLines.length; i++) {
      let matches = true;
      for (let k = 0; k < hintLines.length; k++) {
        if (used[i + k] || lines[i + k].trim() !== hintLines[k]) {
          matches = false;
          break;
        }
      }
      if (!matches) continue;
      for (let k = 0; k < hintLines.length; k++) used[i + k] = true;
      placements.set(i, { hint, lineCount: hintLines.length });
      break;
    }
  }

  return placements;
}

const HINT_REASON_LABELS: Record<string, string> = {
  'heading-1': 'Heading 1',
  'heading-2': 'Heading 2',
  'heading-3': 'Heading 3',
  callout: 'Callout',
  quote: 'Quote',
  paragraph: 'Paragraph',
  'list-unordered': 'List',
  'list-ordered': 'Numbered list',
  table: 'Table'
};

/**
 * Local, deterministic structure detection.
 *
 * It works on a hidden copy of the text and only adds parser markers for
 * unambiguous block boundaries. The editor text is never changed, and block
 * content words are never rewritten. When in doubt, a line stays a paragraph.
 */
export function analyzeStructure({
  rawText,
  autoDetect = true,
  pasteHints = [],
  callouts
}: StructureAnalysisInput): StructureAnalysisResult {
  const calloutConfig = callouts || resolveCalloutConfig(undefined);
  const normalized = (rawText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = normalized.split('\n');
  const detections: StructureDetection[] = [];

  const validHints = pasteHints.filter((hint) => hint.plainText.trim() && hint.formattedText.trim());
  const placements = validHints.length > 0 ? findHintPlacements(lines, validHints) : new Map();

  for (const [start, { hint }] of Array.from(placements.entries())) {
    if (!hint.blockType || hint.blockType === 'paragraph') continue;
    let line = start;
    while (line < lines.length && !lines[line].trim()) line++;
    detections.push({
      line: line + 1,
      text: lines[line]?.trim() || hint.plainText.trim(),
      blockType: hint.blockType,
      calloutType: hint.calloutType,
      confidence: 'high',
      reason: 'pasted-format',
      label: HINT_REASON_LABELS[hint.blockType] || 'Formatted block'
    });
  }

  let firstContentIndex = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim()) {
      firstContentIndex = i;
      break;
    }
  }

  const out: string[] = [];
  let inFence = false;
  let i = 0;

  while (i < lines.length) {
    const placement = placements.get(i);
    if (placement) {
      out.push(placement.hint.formattedText);
      i += placement.lineCount;
      continue;
    }

    const line = lines[i];
    const trimmed = line.trim();

    if (/^```/.test(trimmed)) {
      inFence = !inFence;
      out.push(line);
      i++;
      continue;
    }

    if (!autoDetect || inFence || !trimmed) {
      out.push(line);
      i++;
      continue;
    }

    const hit = detectHeading(trimmed, i, lines, firstContentIndex, calloutConfig);
    if (hit) {
      const marker = hit.level === 'heading-3' ? '### ' : '## ';
      out.push(`${marker}${trimmed}`);
      detections.push({
        line: i + 1,
        text: trimmed,
        blockType: hit.level,
        confidence: hit.confidence,
        reason: hit.reason,
        label: hit.level === 'heading-3' ? 'Subheading' : 'Heading'
      });
    } else {
      out.push(line);
    }
    i++;
  }

  detections.sort((a, b) => a.line - b.line);

  return {
    markedText: out.join('\n'),
    detections
  };
}

export function countDetectionsByLabel(detections: StructureDetection[]): Array<{ label: string; count: number }> {
  const counts = new Map<string, number>();
  for (const detection of detections) {
    counts.set(detection.label, (counts.get(detection.label) || 0) + 1);
  }
  return Array.from(counts.entries()).map(([label, count]) => ({ label, count }));
}

export type { BlockType, CalloutType };
