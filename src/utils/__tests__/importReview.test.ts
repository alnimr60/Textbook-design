// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { htmlToPlainTextAndHints } from '../richTextImport';
import { buildImportReport } from '../importReport';
import { parseTextbookChapter } from '../textbookParser';

describe('rich text import: images and numbered lists', () => {
  it('keeps Word images as Markdown image lines with alt text', () => {
    const html =
      '<h1>Growth</h1>' +
      '<p><img src="data:image/png;base64,AAAA" alt="Height chart"></p>' +
      '<p>Body text.</p>' +
      '<figure><img src="data:image/png;base64,BBBB" alt=""><figcaption>Figure 1. Growth</figcaption></figure>';
    const result = htmlToPlainTextAndHints(html);
    expect(result.plainText).toContain('![Height chart](data:image/png;base64,AAAA)');
    expect(result.plainText).toContain('![Figure 1. Growth](data:image/png;base64,BBBB "Figure 1. Growth")');
    expect(result.plainText).toContain('Body text.');

    const { blocks } = parseTextbookChapter(result.plainText);
    const images = blocks.filter((b) => b.type === 'image');
    expect(images.length).toBe(2);
    expect(images[1].imageCaption).toBe('Figure 1. Growth');
  });

  it('keeps the start number of an ordered list and marks it as a list', () => {
    const result = htmlToPlainTextAndHints('<ol start="3"><li>First</li><li>Second</li></ol>');
    expect(result.plainText).toContain('3. First');
    expect(result.plainText).toContain('4. Second');
    const { blocks } = parseTextbookChapter(result.plainText);
    const list = blocks.find((b) => b.type === 'list-ordered');
    expect(list).toBeDefined();
    expect(list?.items?.length).toBe(2);
  });
});

describe('import review list', () => {
  it('lists low-confidence blocks with their block and override key', () => {
    const detection = {
      line: 1,
      text: 'Growth Chart',
      blockType: 'heading-2' as const,
      confidence: 'medium' as const,
      reason: 'heading-standalone' as const,
      label: 'Heading'
    };
    const blocks = [
      { id: 'blk-1', overrideKey: 'abc-0', type: 'heading-2' as const, rawText: 'Growth Chart' },
      { id: 'blk-2', overrideKey: 'abc-1', type: 'paragraph' as const, rawText: 'Body text.' }
    ];
    const report = buildImportReport('growth.docx', 'Growth Chart\n\nBody text.', blocks, [detection]);
    expect(report.review.length).toBe(1);
    expect(report.review[0].blockId).toBe('blk-1');
    expect(report.review[0].overrideKey).toBe('abc-0');
    expect(report.review[0].currentType).toBe('heading-2');
  });

  it('ignores high-confidence detections', () => {
    const detection = {
      line: 1,
      text: 'Overview',
      blockType: 'heading-2' as const,
      confidence: 'high' as const,
      reason: 'heading-known' as const,
      label: 'Heading'
    };
    const blocks = [{ id: 'blk-1', overrideKey: 'abc-0', type: 'heading-2' as const, rawText: 'Overview' }];
    const report = buildImportReport('growth.docx', 'Overview', blocks, [detection]);
    expect(report.review).toEqual([]);
  });
});
