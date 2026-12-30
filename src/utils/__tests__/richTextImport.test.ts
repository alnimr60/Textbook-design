// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { htmlToPlainTextAndHints } from '../richTextImport';
import { analyzeStructure } from '../structureAnalyzer';
import { parseTextbookChapter } from '../textbookParser';

const SAMPLE_HTML = `
  <h1>Growth Assessment</h1>
  <p>Growth is a <strong>dynamic</strong> process.</p>
  <h2>Introduction</h2>
  <p>Growth is measured carefully in children.</p>
  <blockquote>Measure twice, cut once.</blockquote>
  <h3>Key points</h3>
  <ul>
    <li>Weight
      <ul><li>Serial weights</li></ul>
    </li>
    <li>Height</li>
  </ul>
  <ol>
    <li>Assess</li>
    <li>Plan</li>
  </ol>
  <table>
    <thead><tr><th>Sign</th><th>Meaning</th></tr></thead>
    <tbody><tr><td>Weight loss</td><td>Inadequate intake</td></tr></tbody>
  </table>
`;

describe('htmlToPlainTextAndHints', () => {
  it('keeps editor text plain and readable while listing structure hints', () => {
    const result = htmlToPlainTextAndHints(SAMPLE_HTML);

    expect(result.plainText).not.toContain('##');
    expect(result.plainText).not.toContain('<');
    expect(result.plainText).toContain('Growth Assessment');
    expect(result.plainText).toContain('Growth is a **dynamic** process.');
    expect(result.plainText).toContain('- Weight\n  - Serial weights\n- Height');
    expect(result.plainText).toContain('1. Assess\n2. Plan');
    expect(result.plainText).toContain('| Sign | Meaning |');
    expect(result.plainText).toContain('| Weight loss | Inadequate intake |');

    expect(result.hints).toEqual([
      { plainText: 'Growth Assessment', formattedText: '## Growth Assessment', blockType: 'heading-2' },
      { plainText: 'Introduction', formattedText: '## Introduction', blockType: 'heading-2' },
      {
        plainText: 'Measure twice, cut once.',
        formattedText: '> Measure twice, cut once.',
        blockType: 'quote'
      },
      { plainText: 'Key points', formattedText: '### Key points', blockType: 'heading-3' }
    ]);
  });

  it('flows through the structure analyzer into rich parsed blocks', () => {
    const imported = htmlToPlainTextAndHints(SAMPLE_HTML);
    const analysis = analyzeStructure({ rawText: imported.plainText, pasteHints: imported.hints });
    const parsed = parseTextbookChapter(analysis.markedText);

    const headings = parsed.blocks.filter((b) => b.type === 'heading-2').map((b) => b.rawText);
    expect(headings).toContain('Introduction');
    const subheadings = parsed.blocks.filter((b) => b.type === 'heading-3').map((b) => b.rawText);
    expect(subheadings).toContain('Key points');
    const quote = parsed.blocks.find((b) => b.type === 'quote');
    expect(quote?.rawText).toBe('Measure twice, cut once.');
    const unordered = parsed.blocks.find((b) => b.type === 'list-unordered');
    expect(unordered?.items).toEqual(['Weight', 'Serial weights', 'Height']);
    const ordered = parsed.blocks.find((b) => b.type === 'list-ordered');
    expect(ordered?.items).toEqual(['Assess', 'Plan']);
    const table = parsed.blocks.find((b) => b.type === 'table');
    expect(table?.tableData?.headers).toEqual(['Sign', 'Meaning']);
    expect(table?.tableData?.rows).toEqual([['Weight loss', 'Inadequate intake']]);
  });

  it('returns an empty result for empty input', () => {
    expect(htmlToPlainTextAndHints('')).toEqual({ plainText: '', hints: [] });
  });
});
