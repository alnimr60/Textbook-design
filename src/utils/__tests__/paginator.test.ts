import { describe, expect, it } from 'vitest';
import { paginateBlocks } from '../paginator';
import { ParsedBlock, TextbookConfig } from '../../types';

const baseConfig: TextbookConfig = {
  theme: 'oxford-classic',
  pageFormat: 'A4',
  pageOrientation: 'portrait',
  columnLayout: 'single-column',
  fontFamily: 'garamond',
  fontSize: 'base',
  enableDropCap: true,
  enableRunningHeader: true,
  enableRunningFooter: true,
  enableSectionNumbers: true,
  textAlignment: 'justify',
  showDecorators: true
};

function makeParagraphs(count: number): ParsedBlock[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `blk-${i}`,
    overrideKey: `key-${i}`,
    type: 'paragraph' as const,
    rawText:
      `Paragraph ${i + 1}. Growth is a dynamic process that should be measured carefully in every child. ` +
      'Serial measurements over time reveal the true growth trajectory and help distinguish normal variation from disease.'
  }));
}

describe('paginateBlocks', () => {
  it('keeps every block in strict order across pages', () => {
    const blocks = makeParagraphs(40);
    const pages = paginateBlocks(blocks, baseConfig, false, false);
    expect(pages.length).toBeGreaterThan(1);
    // Paragraphs may be split into -a / -b parts across a page boundary, but order must hold.
    const flattened = pages.flatMap((p) => p.blocks.map((b) => b.id));
    const order = flattened
      .map((id) => id.replace(/-[a-z]$/, ''))
      .filter((id, i, arr) => id !== arr[i - 1]);
    expect(order).toEqual(blocks.map((b) => b.id));
    const rejoined = pages
      .flatMap((p) => p.blocks)
      .filter((b) => b.id.startsWith('blk-8'))
      .map((b) => b.rawText)
      .join(' ');
    expect(rejoined.replace(/\s+/g, ' ')).toBe(blocks[8].rawText);
    expect(pages[0].isFirstPage).toBe(true);
    expect(pages[1].isFirstPage).toBe(false);
  });

  it('uses landscape page height when orientation is landscape', () => {
    const blocks = makeParagraphs(40);
    const portrait = paginateBlocks(blocks, baseConfig, false, false);
    const landscape = paginateBlocks(
      blocks,
      { ...baseConfig, pageOrientation: 'landscape' },
      false,
      false
    );
    expect(landscape.length).toBeGreaterThan(portrait.length);
  });

  it('reduces usable height when page margins grow', () => {
    const blocks = makeParagraphs(40);
    const normal = paginateBlocks(blocks, baseConfig, false, false);
    const wideMargins = paginateBlocks(
      blocks,
      {
        ...baseConfig,
        styleOverrides: { pageMargin: { top: 35, bottom: 35, left: 30, right: 30 } }
      },
      false,
      false
    );
    expect(wideMargins.length).toBeGreaterThan(normal.length);
  });

  it('prefers measured inner height when supplied', () => {
    const blocks = makeParagraphs(20);
    const fallback = paginateBlocks(blocks, baseConfig, false, false);
    const tight = paginateBlocks(blocks, baseConfig, false, false, {
      innerPageHeight: 360,
      blockHeights: {},
      listItemHeights: {}
    });
    expect(tight.length).toBeGreaterThan(fallback.length);
  });
});
