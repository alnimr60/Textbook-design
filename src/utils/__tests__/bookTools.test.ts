import { describe, expect, it } from 'vitest';
import { PDFDocument, PDFName } from 'pdf-lib';
import { findMatches, replaceAllMatches, replaceMatchAt, toggleEmphasis } from '../findReplace';
import { altTextFromFileName, fitImageSize, imageAltFromFileName, isImageFile } from '../imageInsert';
import { mathToPlainText, parseMath, splitInlineMath } from '../mathNotation';
import { sanitizeInlineText } from '../textSanitize';
import { labelFrontMatterPages, paginateBlocks, toRoman } from '../paginator';
import { createDefaultConfig } from '../chapterStorage';
import {
  addPdfStructureTags,
  applyPrintMarks,
  structTagForBlockType
} from '../pdfExport';
import { mergeChapterPdfs } from '../bookPdf';
import type { ParsedBlock } from '../../types';

describe('find and replace', () => {
  const text = 'Growth is a growth chart. Growth matters.';

  it('finds every match with case and whole-word options', () => {
    expect(findMatches(text, 'growth').length).toBe(3);
    expect(findMatches(text, 'growth', { caseSensitive: true }).length).toBe(1);
    expect(findMatches(text, 'grow', { wholeWord: true }).length).toBe(0);
    expect(findMatches(text, '').length).toBe(0);
  });

  it('replaces one match and all matches', () => {
    const match = findMatches(text, 'growth')[1];
    expect(replaceMatchAt(text, match, 'height')).toBe('Growth is a height chart. Growth matters.');
    const all = replaceAllMatches(text, 'growth', 'height');
    expect(all.count).toBe(3);
    expect(all.text.match(/growth/gi)).toBeNull();
  });

  it('wraps and unwraps bold and italic markers', () => {
    const bold = toggleEmphasis('say hello now', 4, 9, 'bold');
    expect(bold.text).toBe('say **hello** now');
    const unbold = toggleEmphasis(bold.text, bold.start, bold.end, 'bold');
    expect(unbold.text).toBe('say hello now');
    const italic = toggleEmphasis('say hello now', 4, 9, 'italic');
    expect(italic.text).toBe('say *hello* now');
  });
});

describe('local image insert limits', () => {
  it('scales large images down and keeps the ratio', () => {
    expect(fitImageSize(2800, 1400)).toEqual({ width: 1400, height: 700 });
    expect(fitImageSize(400, 300, 1400, 1800)).toEqual({ width: 400, height: 300 });
    expect(fitImageSize(1000, 3000)).toEqual({ width: 600, height: 1800 });
  });

  it('makes alt text from the file name and spots image files', () => {
    expect(altTextFromFileName('growth-chart_final.PNG')).toBe('growth chart final');
    expect(isImageFile({ type: 'image/png', name: 'a.png' })).toBe(true);
    expect(isImageFile({ type: '', name: 'photo.JPG' })).toBe(true);
    expect(isImageFile({ type: 'application/pdf', name: 'x.pdf' })).toBe(false);
    expect(imageAltFromFileName('IMG_4821.JPG')).toBe('Photo');
    expect(imageAltFromFileName('PXL_20260301_120000.jpg')).toBe('Photo');
    expect(imageAltFromFileName('growth-chart_final.PNG')).toBe('growth chart final');
    expect(imageAltFromFileName('')).toBe('Image');
  });
});

describe('LaTeX and inline math', () => {
  it('splits inline $...$ math from plain text', () => {
    const parts = splitInlineMath('Area $x^2$ and price $5.');
    expect(parts.map((p) => p.type)).toEqual(['text', 'math', 'text']);
    expect(parts[1].value).toBe('x^2');
    expect(parts[2].value).toBe(' and price $5.');
  });

  it('keeps inline $...$ math through the inline text cleaner', () => {
    expect(sanitizeInlineText('Area $x^2 + y^2 = r^2$ and price $5.')).toBe(
      'Area $x^2 + y^2 = r^2$ and price $5.'
    );
    expect(sanitizeInlineText('Use $\\frac{a}{b}$ here')).toBe('Use $\\frac{a}{b}$ here');
  });

  it('reads function names and accents', () => {
    expect(mathToPlainText('\\sin x + \\cos y')).toBe('sin x + cos y');
    expect(mathToPlainText('\\vec{v} = \\hat{x}')).toContain('v');
    expect(parseMath('\\mathbb{R}').length).toBeGreaterThan(0);
  });
});

describe('book page rules', () => {
  it('writes Roman numerals', () => {
    expect(toRoman(1)).toBe('i');
    expect(toRoman(4)).toBe('iv');
    expect(toRoman(9)).toBe('ix');
    expect(toRoman(14)).toBe('xiv');
  });

  it('labels front matter with Roman numerals and restarts the body at 1', () => {
    const labeled = labelFrontMatterPages([
      { pageNumber: 1, isFirstPage: true, blocks: [{ id: 't', type: 'title-page', rawText: '' }] },
      { pageNumber: 2, isFirstPage: false, blocks: [{ id: 'toc', type: 'toc', rawText: '', items: ['A'] }] },
      { pageNumber: 3, isFirstPage: false, blocks: [{ id: 'p', type: 'paragraph', rawText: 'Body' }] },
      { pageNumber: 4, isFirstPage: false, blocks: [{ id: 'p2', type: 'paragraph', rawText: 'More' }] }
    ]);
    expect(labeled.map((p) => p.pageLabel)).toEqual(['i', 'ii', '1', '2']);
  });

  it('adds a blank page when a chapter would start on a left-hand page', () => {
    const config = { ...createDefaultConfig(), chapterStartsRecto: true };
    const blocks: ParsedBlock[] = [
      { id: 'blk-1', type: 'paragraph', rawText: 'A short paragraph on a new chapter.' }
    ];
    const evenStart = paginateBlocks(blocks, config, false, false, undefined, 2);
    expect(evenStart[0].isBlank).toBe(true);
    expect(evenStart[0].pageNumber).toBe(2);
    expect(evenStart[1].pageNumber).toBe(3);
    expect(evenStart[1].blocks[0].id).toBe('blk-1');

    const oddStart = paginateBlocks(blocks, config, false, false, undefined, 3);
    expect(oddStart[0].isBlank).toBeFalsy();
    expect(oddStart[0].pageNumber).toBe(3);
  });

  it('prepends a preview blank page without changing chapter page numbers', () => {
    const config = { ...createDefaultConfig(), chapterStartsRecto: true };
    const blocks: ParsedBlock[] = [
      { id: 'blk-1', type: 'paragraph', rawText: 'A short paragraph on a new chapter.' }
    ];
    const pages = paginateBlocks(blocks, config, false, false, undefined, 1, true);
    expect(pages[0].isBlank).toBe(true);
    expect(pages[0].isFirstPage).toBe(false);
    expect(pages[1].isBlank).toBeFalsy();
    expect(pages[1].pageNumber).toBe(1);
    expect(pages[pages.length - 1].pageNumber).toBe(pages.length - 1);
  });

  it('adds a blank page between chapters in the merged book PDF', async () => {
    const makePdf = async (pageCount: number) => {
      const doc = await PDFDocument.create();
      for (let i = 0; i < pageCount; i++) doc.addPage([300, 400]);
      return new Blob([(await doc.save()) as unknown as BlobPart], { type: 'application/pdf' });
    };
    const merged = await mergeChapterPdfs(
      [
        { title: 'Chapter 1', blob: await makePdf(1) },
        { title: 'Chapter 2', blob: await makePdf(1) }
      ],
      'Book',
      undefined,
      { chapterStartsRecto: true }
    );
    expect(merged.totalPages).toBe(3);
  });
});

describe('accessible PDF structure tags', () => {
  it('writes a structure tree with heading, paragraph and figure tags', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([300, 400]);
    addPdfStructureTags(
      doc,
      [
        {
          page,
          blocks: [
            { tag: 'H1', text: 'Growth' },
            { tag: 'P', text: 'Body text.' },
            { tag: 'Figure', alt: 'Height chart' }
          ]
        }
      ],
      { language: 'en-US' }
    );
    // No object streams, so the structure tags show in a plain byte dump.
    const bytes = await doc.save({ useObjectStreams: false });
    const reloaded = await PDFDocument.load(bytes);
    expect(reloaded.catalog.get(PDFName.of('StructTreeRoot'))).toBeDefined();
    expect(reloaded.catalog.get(PDFName.of('Lang'))).toBeDefined();
    const raw = new TextDecoder('latin1').decode(bytes);
    expect(raw).toContain('/StructTreeRoot');
    expect(raw).toContain('/H1');
    expect(raw).toContain('/Figure');
    expect(raw).toContain('/Alt');
    expect(structTagForBlockType('heading-1')).toBe('H1');
    expect(structTagForBlockType('image')).toBe('Figure');
    expect(structTagForBlockType('table')).toBe('Table');
  });
});

describe('print house marks', () => {
  it('sets a larger media box with bleed and keeps the trim box', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([200, 300]);
    applyPrintMarks([page], 200, 300, { cropMarks: true, bleedMm: 3 });
    const reloaded = await PDFDocument.load(await doc.save());
    const result = reloaded.getPage(0);
    const media = result.getMediaBox();
    const bleedPt = (3 * 72) / 25.4;
    expect(media.width).toBeCloseTo(200 + bleedPt * 2, 1);
    expect(media.height).toBeCloseTo(300 + bleedPt * 2, 1);
    expect(media.x).toBeLessThan(0);
    const trim = result.getTrimBox();
    expect(trim.width).toBeCloseTo(200, 1);
    expect(trim.height).toBeCloseTo(300, 1);
  });
});
