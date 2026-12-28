import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AccuracyExpectation,
  ExpectedItem,
  expectedFromLines,
  expectedFromMarkers,
  printReport,
  scoreText
} from './accuracyHarness';
import { BoxSettings } from '../../types';

/**
 * Plain-text answer keys. None of these test sets rely on Markdown `#` or
 * ALL-CAPS `STAT:`-style markers — they test the real promise: pasted plain
 * text auto-structures into headings and boxes without AI.
 *
 * Set A: real chapters with only Markdown stripped.
 * Set B: real chapters with Markdown stripped AND callout labels made plain
 *        (mixed case, em-dash separators).
 * Set C: two hand-written plain chapters with traps that must stay plain.
 */

const DOCS = 'test-docs';
const DOCS_A = [
  'hernia-scrotal.txt',
  'pediatrics.txt',
  'neuroscience.txt',
  'history.txt',
  'economics.txt',
  'autism-adhd-lesson.txt'
];
const DOCS_B = [
  'economics.txt',
  'history.txt',
  'neuroscience.txt',
  'pediatrics.txt'
];

function readDoc(file: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), DOCS, file), 'utf8');
}

function stripInline(text: string): string {
  return text.replace(/\\./g, '.').replace(/\*\*|__/g, '').trim();
}

/** Removes Markdown heading hashes and emphasis, one source line at a time. */
function stripMarkdown(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => stripInline(line).replace(/^#{1,6}\s+/, ''))
    .join('\n');
}

function remapItems(items: ExpectedItem[], transform: (s: string) => string): ExpectedItem[] {
  return items.map((item) => ({ ...item, text: transform(item.text) }));
}

function remapExpectation(
  exp: AccuracyExpectation,
  transform: (s: string) => string
): AccuracyExpectation {
  return {
    headings: remapItems(exp.headings, transform),
    callouts: remapItems(exp.callouts, transform),
    traps: remapItems(exp.traps, transform)
      .map((t) => ({ ...t, text: t.text.replace(/^TABLE\s*[:\d.]*\s*/i, '') })),
    soWhatPlain: remapItems(exp.soWhatPlain, transform),
    bodyLines: exp.bodyLines.map((b) => ({ ...b, text: transform(b.text) }))
  };
}

const PLAIN_LABELS: Array<[RegExp, string]> = [
  [/^LEAD:\s*/, 'Lead — '],
  [/^STAT:\s*/, 'Stat: '],
  [/^STEP:\s*/, 'Step '],
  [/^PULLQUOTE:\s*/, 'Pullquote — '],
  [/^FORMULA:\s*/, 'Formula — '],
  [/^DEFINITION:\s*/, 'Definition — '],
  [/^WARNING:\s*/, 'Warning — '],
  [/^KEY TAKEAWAY:\s*/, 'Key takeaway — '],
  [/^NOTE:\s*/, 'Note — '],
  [/^SUMMARY:\s*/, 'Summary — '],
  [/^EXAMPLE:\s*/, 'Example — '],
  [/^CASE STUDY:\s*/, 'Case study — '],
  [/^HISTORICAL CONTEXT:\s*/, 'Historical context — '],
  [/^THE ["“]SO WHAT\?["”] FACTOR:\s*/, 'So what? — ']
];

function plainLabelText(text: string): string {
  let out = text;
  for (const [re, replacement] of PLAIN_LABELS) {
    if (re.test(out)) {
      out = out.replace(re, replacement);
      break;
    }
  }
  return out.replace(/\s*\|\s*/g, ' — ');
}

const PLAIN_CHAPTER_1 = [
  'Growth Assessment in Children',
  '',
  'This chapter covers how clinicians measure and interpret growth in childhood.',
  '',
  'Introduction',
  'Serial growth measurements are the simplest way to detect chronic illness early.',
  '',
  'Clinical Features',
  'Weight, length, and head circumference are plotted against age-matched reference charts.',
  'The main concern is straightforward: children who lose weight rapidly need urgent review.',
  '',
  'Red flags: Persistent weight loss across two consecutive visits requires prompt evaluation.',
  'Exam tip — Plot serial measurements on the same chart before changing treatment.',
  'Warning: Single measurements are less useful than trends over time.',
  'Key takeaway — Growth faltering is often the first sign of chronic disease.',
  '',
  'Table 1.1: Growth chart interpretation by age',
  '| Age | Expected interval |',
  '| 0–1 year | Every 1–2 months |',
  '',
  '1. Record accurate weight',
  '2. Measure length or height',
  '3. Plot the point on the chart',
  '',
  'Note the 2% incidence of anatomical variants in this population.',
  '',
  'Summary',
  'Regular plotting turns a single number into a useful clinical trend.'
].join('\n');

const PLAIN_CHAPTER_1_KEYS = {
  headings: [
    'Growth Assessment in Children',
    'Introduction',
    'Clinical Features',
    'Summary'
  ],
  callouts: [
    'Red flags: Persistent weight loss across two consecutive visits requires prompt evaluation.',
    'Exam tip — Plot serial measurements on the same chart before changing treatment.',
    'Warning: Single measurements are less useful than trends over time.',
    'Key takeaway — Growth faltering is often the first sign of chronic disease.'
  ],
  traps: [
    'Table 1.1: Growth chart interpretation by age',
    'The main concern is straightforward: children who lose weight rapidly need urgent review.',
    '1. Record accurate weight',
    'Note the 2% incidence of anatomical variants in this population.'
  ]
};

const PLAIN_CHAPTER_2 = [
  'The Printing Revolution',
  '',
  'Before movable type, books were copied slowly by hand in monastic scriptoria.',
  '',
  'Overview',
  'The spread of printed texts reshaped European education, religion, and science.',
  '',
  'Causes',
  'Goldsmiths in Mainz combined a hand mold, oil-based ink, and a wooden screw press.',
  '',
  'Historical context — Monastic scriptoria could produce only a handful of manuscripts each year.',
  'Stat: 170+ calves — Animal hides required for one hand-copied Bible.',
  'Case study — The Nuremberg Chronicle combined 1,809 woodcuts with dense Latin text.',
  '',
  'The Mainz Workshop',
  'Workshops soon appeared along the trade corridors of Venice, Paris, and Basel.',
  '',
  'Effects',
  'Standardized texts stabilized vernacular languages and enabled scientific verification.',
  '',
  'Recommended · Flashcards',
  'A short deck for revision of key dates.',
  '',
  'Conclusions',
  'Print turned reading from a privilege into a widely available tool.'
].join('\n');

const PLAIN_CHAPTER_2_KEYS = {
  headings: [
    'The Printing Revolution',
    'Overview',
    'Causes',
    'The Mainz Workshop',
    'Effects',
    'Conclusions'
  ],
  callouts: [
    'Historical context — Monastic scriptoria could produce only a handful of manuscripts each year.',
    'Stat: 170+ calves — Animal hides required for one hand-copied Bible.',
    'Case study — The Nuremberg Chronicle combined 1,809 woodcuts with dense Latin text.'
  ],
  traps: [
    'Recommended · Flashcards',
    'A short deck for revision of key dates.'
  ]
};

describe('structure accuracy on plain text (before detection fixes)', () => {
  it('Set A: real chapters with Markdown stripped', () => {
    const results = DOCS_A.map((file) => {
      const original = readDoc(file);
      const plain = stripMarkdown(original);
      const expected = remapExpectation(expectedFromMarkers(original, false), stripInline);
      return scoreText(`A:${file}`, plain, expected);
    });
    printReport('PLAIN SET A — MARKDOWN STRIPPED', results);
    for (const r of results) expect(r.missingWords).toEqual([]);
  });

  it('Set B: real chapters with plain mixed-case / dash labels', () => {
    const boxes: BoxSettings = { builtin: { 'so-what': { enabled: true } } };
    const results = DOCS_B.map((file) => {
      const original = readDoc(file);
      const plain = stripMarkdown(original)
        .split('\n')
        .map((line) => plainLabelText(line))
        .join('\n');
      const expected = remapExpectation(expectedFromMarkers(original, true), plainLabelText);
      return scoreText(`B:${file}`, plain, expected, boxes);
    });
    printReport('PLAIN SET B — MIXED CASE + DASH LABELS', results);
    for (const r of results) expect(r.missingWords).toEqual([]);
  });

  it('Set C: two hand-written plain chapters with traps', () => {
    const results = [
      scoreText('C:growth-plain.txt', PLAIN_CHAPTER_1, expectedFromLines(PLAIN_CHAPTER_1, PLAIN_CHAPTER_1_KEYS)),
      scoreText('C:printing-plain.txt', PLAIN_CHAPTER_2, expectedFromLines(PLAIN_CHAPTER_2, PLAIN_CHAPTER_2_KEYS))
    ];
    printReport('PLAIN SET C — HAND-WRITTEN PLAIN CHAPTERS', results);
    for (const r of results) expect(r.missingWords).toEqual([]);
  });
});
