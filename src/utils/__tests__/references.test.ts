import { describe, expect, it } from 'vitest';
import { ParsedBlock } from '../../types';
import { parseTextbookChapter } from '../textbookParser';
import { extractReferenceSection, splitReferenceLinks } from '../references';
import { paginateBlocks } from '../paginator';
import { createDefaultConfig } from '../chapterStorage';

describe('reference section', () => {
  it('builds one references block from bracket entries', () => {
    const text = [
      'Growth Assessment',
      '',
      'Growth is a key measure [1]. Weight and length matter [2,3].',
      '',
      'References',
      '',
      '[1] Smith J. Growth charts in children. J Pediatr. 2020;14:1-9.',
      '[2] Doe A. Nutrition basics. Oxford Press; 2019.',
      '[3] Roe B. Head size. Lancet. 2021. https://example.org/paper',
      ''
    ].join('\n');

    const { blocks } = parseTextbookChapter(text);
    const result = extractReferenceSection(blocks);
    const refBlock = result.blocks.find((b) => b.type === 'references');

    expect(refBlock).toBeDefined();
    expect(refBlock?.title).toBe('References');
    expect(refBlock?.items).toEqual([
      '[1] Smith J. Growth charts in children. J Pediatr. 2020;14:1-9.',
      '[2] Doe A. Nutrition basics. Oxford Press; 2019.',
      '[3] Roe B. Head size. Lancet. 2021. https://example.org/paper'
    ]);
    expect(result.blocks.some((b) => b.type === 'footnote')).toBe(false);
    expect(result.blocks.some((b) => (b.rawText || '').trim() === 'References')).toBe(false);
    expect(result.entries).toHaveLength(3);
  });

  it('numbers plain paragraph entries and stops at the next heading', () => {
    const blocks: ParsedBlock[] = [
      { id: 'a', type: 'paragraph', rawText: 'Text [1].' },
      { id: 'b', type: 'heading-2', rawText: 'References' },
      { id: 'c', type: 'paragraph', rawText: 'Smith J. Growth charts. 2020.' },
      { id: 'd', type: 'paragraph', rawText: 'Doe A. Nutrition. 2019.' },
      { id: 'e', type: 'heading-2', rawText: 'Next section' },
      { id: 'f', type: 'paragraph', rawText: 'After.' }
    ];

    const result = extractReferenceSection(blocks);
    const refBlock = result.blocks.find((b) => b.type === 'references');

    expect(refBlock?.items).toEqual(['[1] Smith J. Growth charts. 2020.', '[2] Doe A. Nutrition. 2019.']);
    expect(result.blocks.map((b) => b.id)).toEqual(['a', 'references-section', 'e', 'f']);
  });

  it('reads numbered list entries and gives a repeated number a new one', () => {
    const blocks: ParsedBlock[] = [
      { id: 'h', type: 'heading-2', rawText: '## Bibliography' },
      {
        id: 'l',
        type: 'list-ordered',
        rawText: '',
        items: ['[2] B entry.', '[1] A entry.', '[2] C entry.']
      }
    ];

    const result = extractReferenceSection(blocks);
    const refBlock = result.blocks.find((b) => b.type === 'references');

    expect(refBlock?.title).toBe('Bibliography');
    expect(refBlock?.items).toEqual(['[2] B entry.', '[1] A entry.', '[3] C entry.']);
  });

  it('leaves blocks alone when there is no references section', () => {
    const blocks: ParsedBlock[] = [{ id: 'p', type: 'paragraph', rawText: 'Hello [1].' }];
    const result = extractReferenceSection(blocks);

    expect(result.blocks).toBe(blocks);
    expect(result.entries).toEqual([]);
  });

  it('leaves an empty references heading in place', () => {
    const blocks: ParsedBlock[] = [
      { id: 'h', type: 'paragraph', rawText: 'References' },
      { id: 't', type: 'table', rawText: '' }
    ];
    const result = extractReferenceSection(blocks);

    expect(result.blocks).toBe(blocks);
  });

  it('splits web links out of reference text', () => {
    expect(splitReferenceLinks('Roe B. Head size. Lancet. 2021. https://example.org/paper.')).toEqual([
      { type: 'text', value: 'Roe B. Head size. Lancet. 2021. ' },
      { type: 'link', value: 'https://example.org/paper' },
      { type: 'text', value: '.' }
    ]);
  });

  it('splits a long references list across pages when list splitting is on', () => {
    const items = Array.from(
      { length: 40 },
      (_, i) => `[${i + 1}] Author ${i + 1}. Title of the work number ${i + 1}. Journal. 2020.`
    );
    const blocks: ParsedBlock[] = [
      { id: 'refs', type: 'references', rawText: items.join('\n'), title: 'References', items }
    ];
    const base = createDefaultConfig();
    const config = {
      ...base,
      layout: { ...base.layout!, splitLists: true, pageFillPercent: 70 }
    };

    const pages = paginateBlocks(blocks, config, false, false);
    const allItems = pages.flatMap((p) => p.blocks.flatMap((b) => b.items || []));

    expect(pages.length).toBeGreaterThan(1);
    expect(allItems).toHaveLength(40);
    expect(pages[0].blocks[0].id).toBe('refs-a');
  });
});
