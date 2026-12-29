import { describe, expect, it } from 'vitest';
import { ParsedBlock } from '../../types';
import { parseTextbookChapter } from '../textbookParser';
import { buildTocBlock, collectTocEntries, withTocBlock } from '../toc';
import { paginateBlocks } from '../paginator';
import { createDefaultConfig } from '../chapterStorage';

describe('table of contents', () => {
  it('collects headings in document order with their level', () => {
    const { blocks } = parseTextbookChapter(
      ['Growth Assessment', '', '## First part', '', 'Body text.', '', '## Second part', '', 'More text.'].join('\n')
    );
    const entries = collectTocEntries(blocks);

    expect(entries.map((entry) => entry.label)).toEqual(['First part', 'Second part']);
    expect(entries.every((entry) => entry.level === 2)).toBe(true);
    expect(entries[0].blockId).toBe(blocks.find((b) => b.type === 'heading-2')?.id);
  });

  it('puts one toc block at the top only when it is on', () => {
    const blocks: ParsedBlock[] = [
      { id: 'h', type: 'heading-1', rawText: 'Part one' },
      { id: 'p', type: 'paragraph', rawText: 'Text.' }
    ];
    const entries = collectTocEntries(blocks);
    expect(withTocBlock(blocks, entries, false)).toBe(blocks);

    const withToc = withTocBlock(blocks, entries, true);
    expect(withToc[0].type).toBe('toc');
    expect(withToc[0].tocEntries).toHaveLength(1);
    expect(withToc[1].id).toBe('h');
  });

  it('has no toc block when the chapter has no headings', () => {
    const blocks: ParsedBlock[] = [{ id: 'p', type: 'paragraph', rawText: 'Only text.' }];
    expect(withTocBlock(blocks, collectTocEntries(blocks), true)).toBe(blocks);
  });

  it('splits a long table of contents across pages when list splitting is on', () => {
    const entries = Array.from({ length: 40 }, (_, i) => ({
      blockId: `blk-${i + 1}`,
      label: `Section number ${i + 1} with a title`,
      level: 1 as const
    }));
    const toc = buildTocBlock(entries);
    const base = createDefaultConfig();
    const config = {
      ...base,
      layout: { ...base.layout!, splitLists: true, pageFillPercent: 70 }
    };
    const pages = paginateBlocks([toc], config, false, false);
    const allEntries = pages.flatMap((p) => p.blocks.flatMap((b) => b.tocEntries || []));

    expect(pages.length).toBeGreaterThan(1);
    expect(allEntries).toHaveLength(40);
    expect(pages[0].blocks[0].title).toBe('Table of Contents');
    expect(pages[1].blocks[0].title).toBe('');
  });
});
