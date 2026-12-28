import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { printReport, scoreDoc } from './accuracyHarness';
import { BoxSettings } from '../../types';

/** Ground truth from explicit markers in the 6 real `test-docs/` chapters. */

const DOCS = 'test-docs';
const TEST_DOCS = [
  'hernia-scrotal.txt',
  'pediatrics.txt',
  'neuroscience.txt',
  'history.txt',
  'economics.txt',
  'autism-adhd-lesson.txt'
];

function readDoc(file: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), DOCS, file), 'utf8');
}

describe('structure accuracy baseline (answer key from explicit source markers)', () => {
  it('scores all 6 real chapters with default box settings', () => {
    const results = TEST_DOCS.map((file) => scoreDoc(file, readDoc(file)));
    printReport('MARKED CHAPTERS — DEFAULT BOXES', results);
    for (const r of results) expect(r.missingWords).toEqual([]);
    const hernia = results.find((r) => r.file === 'hernia-scrotal.txt');
    expect(hernia?.soWhatPlainKept).toBe(hernia?.soWhatPlainCount);
  });

  it('scores all 6 real chapters with "So what?" boxes enabled', () => {
    const boxes: BoxSettings = { builtin: { 'so-what': { enabled: true } } };
    const results = TEST_DOCS.map((file) => scoreDoc(file, readDoc(file), boxes));
    printReport('MARKED CHAPTERS — SO-WHAT ENABLED', results);
    for (const r of results) expect(r.missingWords).toEqual([]);
  });

  it('self-checks the scoring harness on a small synthetic chapter', () => {
    const synthetic = [
      'Introduction',
      '',
      '1.1 Clear Heading',
      'Body sentence with unique vocabulary.',
      '',
      'KEY TAKEAWAY: A short memorable summary point.',
      'STAT: 42% | Unique benchmark value description.'
    ].join('\n');
    const score = scoreDoc('synthetic.txt', synthetic);
    expect(score.headingRecall).toBe(100);
    expect(score.headingPrecision).toBe(100);
    expect(score.calloutRecall).toBe(100);
    expect(score.calloutPrecision).toBe(100);
    expect(score.missingWords).toEqual([]);
  });
});
