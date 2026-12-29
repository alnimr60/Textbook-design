import { describe, expect, it } from 'vitest';
import { applySmartQuotes, applySmartTypographyToDoc } from '../smartTypography';
import { createEmptyDoc } from '../chapterStorage';

describe('smart typography', () => {
  it('turns straight quotes into curly quotes', () => {
    expect(applySmartQuotes('He said "hello" to the class.')).toBe('He said “hello” to the class.');
    expect(applySmartQuotes("It's a child's growth chart.")).toBe('It’s a child’s growth chart.');
    expect(applySmartQuotes("She said 'yes' twice.")).toBe('She said ‘yes’ twice.');
  });

  it('turns ellipsis and dashes into typographic marks', () => {
    expect(applySmartQuotes('Wait... then go.')).toBe('Wait… then go.');
    expect(applySmartQuotes('Pages 1--3 are shown.')).toBe('Pages 1–3 are shown.');
    expect(applySmartQuotes('A break --- then more.')).toBe('A break — then more.');
  });

  it('keeps code, math and link targets as written', () => {
    expect(applySmartQuotes('Use `a "quote"` here.')).toBe('Use `a "quote"` here.');
    expect(applySmartQuotes('$$x\' = "y"$$')).toBe('$$x\' = "y"$$');
    expect(applySmartQuotes("See [the chart](https://example.org/a'b) now.")).toBe(
      "See [the chart](https://example.org/a'b) now."
    );
  });

  it('keeps markdown structure lines as written', () => {
    expect(applySmartQuotes('| A | B |\n| --- | --- |\n| "x" | y |')).toBe(
      '| A | B |\n| --- | --- |\n| “x” | y |'
    );
    expect(applySmartQuotes('```\nconst a = "x" -- 1;\n```')).toBe('```\nconst a = "x" -- 1;\n```');
  });

  it('leaves text without straight quotes unchanged', () => {
    expect(applySmartQuotes('Growth is normal.')).toBe('Growth is normal.');
    expect(applySmartQuotes('')).toBe('');
  });

  it('applies smart quotes to the raw text, edits and added blocks', () => {
    const doc = {
      ...createEmptyDoc(),
      rawText: 'He said "hello" and it\'s fine.',
      blockEdits: { 'blk-1': { rawText: '"Edited" text.' } },
      extraBlocks: [
        { id: 'new-1', type: 'paragraph' as const, rawText: 'A "new" block.' }
      ]
    };
    const next = applySmartTypographyToDoc(doc);

    expect(next.rawText).toBe('He said “hello” and it’s fine.');
    expect(next.blockEdits['blk-1'].rawText).toBe('“Edited” text.');
    expect(next.extraBlocks[0].rawText).toBe('A “new” block.');

    // A second run changes nothing and returns the same object.
    expect(applySmartTypographyToDoc(next)).toBe(next);
  });
});
