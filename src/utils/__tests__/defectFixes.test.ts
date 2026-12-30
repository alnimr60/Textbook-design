// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { analyzeStructure } from '../structureAnalyzer';
import { parseTextbookChapter } from '../textbookParser';
import { htmlToPlainTextAndHints } from '../richTextImport';
import { buildImportReport } from '../importReport';
import { collectSheetTags } from '../pdfExport';
import { importManualMetadata } from '../chapterStorage';

function parse(raw: string) {
  const analysis = analyzeStructure({ rawText: raw, autoDetect: true, pasteHints: [] });
  return parseTextbookChapter(analysis.markedText);
}

describe('defect fixes', () => {
  it('keeps fenced code as one code block, with no heading and no backtick', () => {
    const raw = [
      '# Proposal',
      '',
      '## Method',
      '',
      '```python',
      'def mean(values):',
      '    return sum(values) / len(values)',
      '```',
      '',
      'Short note.'
    ].join('\n');
    const parsed = parse(raw);
    const code = parsed.blocks.find((b) => b.type === 'code');
    expect(code).toBeDefined();
    expect(code?.rawText).toBe('def mean(values):\n    return sum(values) / len(values)');
    expect(parsed.blocks.some((b) => b.rawText.includes('DEF MEAN'))).toBe(false);
    expect(parsed.blocks.some((b) => b.rawText.includes('```'))).toBe(false);
  });

  it('keeps a generic first heading as the chapter title', () => {
    const parsed = parse('# Course Syllabus\n\nCS 101 · Fall 2026\n\n## Week 1\n\nReading.');
    expect(parsed.metadata.chapterTitle).toBe('Course Syllabus');
    expect(parsed.blocks.some((b) => b.rawText === 'Course Syllabus')).toBe(false);
  });

  it('keeps bold and italic text from HTML and DOCX-style markup', () => {
    const imported = htmlToPlainTextAndHints(
      '<p>Growth is a <strong>dynamic</strong> and <em>careful</em> process.</p>'
    );
    expect(imported.plainText).toBe('Growth is a **dynamic** and *careful* process.');
    const parsed = parse(imported.plainText);
    expect(parsed.blocks[0].rawText).toContain('**dynamic**');
    expect(parsed.blocks[0].rawText).toContain('*careful*');
  });

  it('turns Word list paragraphs into a real bulleted list', () => {
    const html = [
      '<p class="MsoListParagraphCxSpFirst" style="mso-list:l0 level1 lfo1">· First point</p>',
      '<p class="MsoListParagraphCxSpLast" style="mso-list:l0 level1 lfo1">Second point</p>'
    ].join('');
    const imported = htmlToPlainTextAndHints(html);
    expect(imported.plainText).toBe('- First point\n- Second point');
    const parsed = parse(imported.plainText);
    const list = parsed.blocks.find((b) => b.type === 'list-unordered');
    expect(list?.items).toEqual(['First point', 'Second point']);
    expect(parsed.blocks.some((b) => b.type.startsWith('heading'))).toBe(false);
  });

  it('does not make a heading from a plain line after a bullet', () => {
    const raw = '- First point\n\nSecond point\n\nMore text.';
    const parsed = parse(raw);
    expect(parsed.blocks.some((b) => b.type.startsWith('heading') && b.rawText === 'Second point')).toBe(false);
  });

  it('reports a local file image path from Word HTML', () => {
    const imported = htmlToPlainTextAndHints(
      '<p><img src="file:///C:/Users/me/chart.png" alt="Chart"></p>'
    );
    const parsed = parse(imported.plainText);
    const image = parsed.blocks.find((b) => b.type === 'image');
    expect(image?.imageSrc).toBe('file:///C:/Users/me/chart.png');
    const report = buildImportReport('word.html', imported.plainText, parsed.blocks);
    expect(report.warnings.some((w) => w.includes('local file path'))).toBe(true);
  });

  it('collects PDF structure tags from block wrappers', () => {
    const sheet = document.createElement('div');
    sheet.innerHTML = [
      '<div data-block-id="blk-1" data-block-type="heading-1" style="display: contents"><div><h2>Title</h2></div></div>',
      '<div data-block-id="blk-2" data-block-type="paragraph" style="display: contents"><p>Body text.</p></div>',
      '<div data-block-id="blk-3" data-block-type="image" style="display: contents"><figure><img alt="Chart"></figure></div>'
    ].join('');
    const tags = collectSheetTags(sheet);
    expect(tags.map((t) => t.tag)).toEqual(['H1', 'P', 'Figure']);
    expect(tags[0].text).toBe('Title');
    expect(tags[2].alt).toBe('Chart');
  });

  it('keeps a hidden template chapter badge on import', () => {
    expect(importManualMetadata({ chapterNumber: '' })).toEqual({ chapterNumber: '' });
    expect(importManualMetadata({ chapterTitle: 'CV' })).toBeUndefined();
    expect(importManualMetadata({ chapterNumber: 'CHAPTER 2' })).toBeUndefined();
  });
});
