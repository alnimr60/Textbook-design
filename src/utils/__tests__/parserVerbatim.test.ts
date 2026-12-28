import { describe, expect, it } from 'vitest';
import { parseTextbookChapter } from '../textbookParser';
import { analyzeStructure } from '../structureAnalyzer';

function allBlockText(text: string): string[] {
  const { markedText } = analyzeStructure({ rawText: text });
  const result = parseTextbookChapter(markedText);
  return result.blocks.map((b) => b.rawText || '');
}

describe('parseTextbookChapter (verbatim)', () => {
  it('never title-cases headings or subtitles', () => {
    const result = parseTextbookChapter(
      ['CHAPTER 7', 'growth assessment', 'a practical approach', '', 'Body text.'].join('\n')
    );
    expect(result.metadata.chapterNumber).toBe('CHAPTER 7');
    expect(result.metadata.chapterTitle).toBe('growth assessment');
    expect(result.metadata.chapterSubtitle).toBe('a practical approach');
  });

  it('keeps every sentence of plain notes intact', () => {
    const sentences = [
      'Growth is a dynamic process measured carefully in children.',
      'Always plot serial measurements on a growth chart.',
      'Poor growth may be caused by malnutrition or chronic disease.'
    ];
    const rawText = ['Growth Assessment', '', 'Introduction', ...sentences].join('\n');
    const texts = allBlockText(rawText).join(' ');
    for (const sentence of sentences) {
      expect(texts).toContain(sentence);
    }
  });

  it('preserves AI-style paste preamble words instead of silently removing them', () => {
    const rawText = [
      'Here is the revised chapter you requested:',
      '',
      'Introductory paragraph stays exactly as written.',
      '',
      'Hope this helps!'
    ].join('\n');
    const texts = allBlockText(rawText).join('\n');
    expect(texts).toContain('Here is the revised chapter you requested:');
    expect(texts).toContain('Introductory paragraph stays exactly as written.');
    expect(texts).toContain('Hope this helps!');
  });

  it('classifies labelled callouts without altering their words', () => {
    const rawText = [
      'Growth Assessment',
      '',
      'Definition: Growth is an increase in body size over time.',
      'Key takeaway: Serial measurements matter more than one point.'
    ].join('\n');
    const { markedText } = analyzeStructure({ rawText });
    const result = parseTextbookChapter(markedText);
    const callouts = result.blocks.filter((b) => b.type === 'callout');
    expect(callouts.map((c) => c.calloutType)).toEqual(['definition', 'key-takeaway']);
    expect(callouts[0].rawText).toBe('Growth is an increase in body size over time.');
    expect(callouts[1].rawText).toBe('Serial measurements matter more than one point.');
  });

  it('keeps numbered outline items and table cell content intact', () => {
    const rawText = [
      'Causes of Poor Growth',
      '',
      '1. Malnutrition',
      '2. Chronic disease',
      '',
      '| Sign | Meaning |',
      '| Weight loss | Inadequate intake |',
      '| Short stature | Chronic disease |'
    ].join('\n');
    const { markedText } = analyzeStructure({ rawText });
    const result = parseTextbookChapter(markedText);
    const ordered = result.blocks.find((b) => b.type === 'list-ordered');
    expect(ordered?.items).toEqual(['Malnutrition', 'Chronic disease']);
    const table = result.blocks.find((b) => b.type === 'table');
    expect(table?.tableData?.rows).toEqual([
      ['Weight loss', 'Inadequate intake'],
      ['Short stature', 'Chronic disease']
    ]);
  });

  it('keeps MCQ stems, options and answers intact', () => {
    const rawText = [
      'MCQ 1: Which measurement tracks linear growth?',
      'A) Weight',
      'B) Height',
      'C) Head circumference',
      'Answer: B',
      'Explanation: Height measures linear growth.'
    ].join('\n');
    const result = parseTextbookChapter(rawText);
    const mcq = result.blocks.find((b) => b.type === 'question-mcq');
    expect(mcq?.questionText).toBe('Which measurement tracks linear growth?');
    expect(mcq?.options?.map((o) => o.text)).toEqual(['Weight', 'Height', 'Head circumference']);
    expect(mcq?.correctAnswer).toBe('B');
  });

  it('recognises mixed-case special labels followed by an em dash', () => {
    const rawText = [
      'Lead — A short opening summary that sets the context.',
      'Formula — Taylor Rule — i_t = r + pi',
      'Stat: 42% — Benchmark share of total volume',
      'Step 01 — Policy Rate Adjustment — Target the overnight rate.',
      'Pullquote — "A memorable line about steady stewardship." — Author Name'
    ].join('\n');
    const result = parseTextbookChapter(rawText);
    expect(result.blocks.map((b) => b.type)).toEqual([
      'lead-paragraph',
      'formula-card',
      'stat-callout',
      'step-milestone',
      'pullquote'
    ]);
    expect(result.blocks[2].statValue).toBe('42%');
    expect(result.blocks[3].stepNumber).toBe('01');
    expect(result.blocks[4].author).toBe('Author Name');
    const joined = result.blocks.map((b) => b.rawText).join(' ');
    expect(joined).toContain('A short opening summary that sets the context.');
    expect(joined).toContain('Target the overnight rate.');
  });

  it('attaches stable content-derived override keys', () => {
    const result = parseTextbookChapter('Growth Assessment\n\nPlain paragraph.');
    expect(result.blocks.length).toBeGreaterThan(0);
    expect(result.blocks.every((b) => Boolean(b.overrideKey))).toBe(true);
    const again = parseTextbookChapter('Growth Assessment\n\nPlain paragraph.');
    expect(again.blocks.map((b) => b.overrideKey)).toEqual(result.blocks.map((b) => b.overrideKey));
  });
});
