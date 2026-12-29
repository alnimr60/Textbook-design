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

  it('marks a page when one block is taller than the page and cannot split', () => {
    const blocks: ParsedBlock[] = [
      { id: 'short', type: 'paragraph', rawText: 'A short opening line.' },
      { id: 'tall', type: 'callout', rawText: 'A long box that cannot continue on the next page.' }
    ];
    const config: TextbookConfig = {
      ...baseConfig,
      layout: {
        pageFillPercent: 85,
        keepHeadingsWithNext: true,
        splitParagraphs: true,
        splitLists: true,
        splitTrees: true,
        splitBoxes: false,
        splitTables: true,
        splitQuestions: true,
        splitCards: true
      }
    };
    const pages = paginateBlocks(blocks, config, false, false, {
      innerPageHeight: 600,
      blockHeights: { short: 40, tall: 900 },
      listItemHeights: {}
    });
    const pageWithTall = pages.find((p) => p.blocks.some((b) => b.id === 'tall'));
    expect(pageWithTall).toBeDefined();
    expect(pageWithTall!.overflowPx).toBeGreaterThan(0);
  });

  it('does not mark a page when all blocks fit', () => {
    const blocks: ParsedBlock[] = [
      { id: 'a', type: 'paragraph', rawText: 'First line.' },
      { id: 'b', type: 'paragraph', rawText: 'Second line.' }
    ];
    const pages = paginateBlocks(blocks, baseConfig, false, false, {
      innerPageHeight: 600,
      blockHeights: { a: 40, b: 40 },
      listItemHeights: {}
    });
    expect(pages.every((p) => p.overflowPx === undefined)).toBe(true);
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

  it('starts a new page before a block marked pageBreakBefore', () => {
    const blocks = makeParagraphs(12).map((b, i) =>
      i === 5 ? { ...b, pageBreakBefore: true } : b
    );
    const pages = paginateBlocks(blocks, baseConfig, false, false, {
      innerPageHeight: 900,
      blockHeights: {},
      listItemHeights: {}
    });
    expect(pages.length).toBeGreaterThan(1);
    const pageWithBreak = pages.find((p) => p.blocks.some((b) => b.id === 'blk-5'));
    expect(pageWithBreak).toBeDefined();
    expect(pageWithBreak!.blocks[0].id).toBe('blk-5');
  });

  it('keeps a block with the next block when keepWithNext is on', () => {
    const blocks: ParsedBlock[] = [
      { id: 'a', type: 'paragraph', rawText: 'A' },
      { id: 'b', type: 'paragraph', rawText: 'B', keepWithNext: true },
      { id: 'c', type: 'paragraph', rawText: 'C' }
    ];
    const metrics = {
      innerPageHeight: 600,
      blockHeights: { a: 300, b: 50, c: 100 },
      listItemHeights: {}
    };
    const kept = paginateBlocks(blocks, baseConfig, false, false, metrics);
    expect(kept[0].blocks.map((b) => b.id)).toEqual(['a']);
    expect(kept[1].blocks.map((b) => b.id)).toEqual(['b', 'c']);

    const plainBlocks = blocks.map((b) => ({ ...b, keepWithNext: false }));
    const plain = paginateBlocks(plainBlocks, baseConfig, false, false, metrics);
    expect(plain[0].blocks.map((b) => b.id)).toEqual(['a', 'b']);
    expect(plain[1].blocks.map((b) => b.id)).toEqual(['c']);
  });

  it('splits a long table across pages and keeps every row', () => {
    const rows = Array.from({ length: 40 }, (_, i) => [`Row ${i + 1}`, 'Value '.repeat(6)]);
    const table: ParsedBlock = {
      id: 'tbl-1',
      type: 'table',
      rawText: '',
      tableData: { headers: ['Name', 'Note'], rows, caption: 'Growth values' }
    };
    const pages = paginateBlocks([table], baseConfig, false, false, {
      innerPageHeight: 520,
      blockHeights: {},
      listItemHeights: {}
    });
    const tableParts = pages.flatMap((p) => p.blocks).filter((b) => b.type === 'table');
    expect(tableParts.length).toBeGreaterThan(1);
    expect(tableParts[0].tableData?.headers).toEqual(['Name', 'Note']);
    expect(tableParts.slice(1).every((p) => p.tableData?.headers.length === 2)).toBe(true);
    const allRows = tableParts.flatMap((p) => p.tableData?.rows || []);
    expect(allRows).toEqual(rows);
  });

  it('keeps a table on one page when splitTables is off', () => {
    const rows = Array.from({ length: 40 }, (_, i) => [`Row ${i + 1}`, 'Value '.repeat(6)]);
    const table: ParsedBlock = {
      id: 'tbl-1',
      type: 'table',
      rawText: '',
      tableData: { headers: ['Name', 'Note'], rows }
    };
    const config = {
      ...baseConfig,
      layout: {
        pageFillPercent: 85,
        keepHeadingsWithNext: true,
        splitParagraphs: true,
        splitLists: true,
        splitTrees: true,
        splitBoxes: true,
        splitTables: false,
        splitQuestions: true,
        splitCards: true
      }
    };
    const pages = paginateBlocks([table], config, false, false, {
      innerPageHeight: 520,
      blockHeights: {},
      listItemHeights: {}
    });
    const tableParts = pages.flatMap((p) => p.blocks).filter((b) => b.type === 'table');
    expect(tableParts.length).toBe(1);
  });

  it('keeps the answer hint with the start of a split open question', () => {
    const longQuestion = 'Explain how growth charts are used in clinical practice. '.repeat(12).trim();
    const block: ParsedBlock = {
      id: 'q-open',
      type: 'question-open',
      rawText: longQuestion,
      questionText: longQuestion,
      questionNumber: 'Q1',
      hintOrAnswer: 'Use serial measurements.'
    };
    const pages = paginateBlocks([block], baseConfig, false, false, {
      innerPageHeight: 400,
      blockHeights: {},
      listItemHeights: {}
    });
    const parts = pages.flatMap((p) => p.blocks);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts[0].hintOrAnswer).toBe('Use serial measurements.');
    expect(parts.slice(1).every((p) => !p.hintOrAnswer)).toBe(true);
  });

  it('keeps matching pairs on the same page when a matching question splits', () => {
    const leftItems = Array.from({ length: 8 }, (_, i) => ({
      id: String(i + 1),
      text: `Left item ${i + 1}`
    }));
    const rightItems = Array.from({ length: 8 }, (_, i) => ({
      id: String.fromCharCode(65 + i),
      text: `Right text ${i + 1}`
    })).reverse();
    const solutions = leftItems.map((item, i) => ({
      leftId: item.id,
      rightId: String.fromCharCode(65 + i)
    }));
    const block: ParsedBlock = {
      id: 'match-1',
      type: 'question-matching',
      rawText: 'Match the pairs',
      matchingData: {
        title: 'Match the pairs',
        instruction: 'Match the pairs',
        leftItems,
        rightItems,
        solutions
      }
    };
    const pages = paginateBlocks([block], baseConfig, false, false, {
      innerPageHeight: 330,
      blockHeights: {},
      listItemHeights: {}
    });
    const parts = pages.flatMap((p) => p.blocks).filter((b) => b.type === 'question-matching');
    expect(parts.length).toBeGreaterThan(1);

    // Each part holds complete pairs: the right item for every left item stays on the same page.
    for (const part of parts) {
      const data = part.matchingData!;
      const leftIds = new Set(data.leftItems.map((i) => i.id));
      const rightIds = new Set(data.rightItems.map((i) => i.id));
      expect(data.solutions.length).toBe(data.leftItems.length);
      for (const solution of data.solutions) {
        expect(leftIds.has(solution.leftId)).toBe(true);
        expect(rightIds.has(solution.rightId)).toBe(true);
      }
    }
    expect(parts.flatMap((p) => p.matchingData!.leftItems).map((i) => i.id)).toEqual(leftItems.map((i) => i.id));
    expect(parts.flatMap((p) => p.matchingData!.rightItems).map((i) => i.id).sort()).toEqual(
      rightItems.map((i) => i.id).sort()
    );
    expect(parts.flatMap((p) => p.matchingData!.solutions)).toEqual(solutions);
  });

  it('reduces page space when the header height is larger', () => {
    const blocks = makeParagraphs(30);
    const normal = paginateBlocks(blocks, baseConfig, false, false);
    const tallHeader = paginateBlocks(
      blocks,
      { ...baseConfig, styleOverrides: { header: { height: 120 } } },
      false,
      false
    );
    expect(tallHeader.length).toBeGreaterThanOrEqual(normal.length);
  });
});
