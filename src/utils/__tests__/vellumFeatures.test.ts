import { describe, expect, it } from 'vitest';
import { ParsedBlock, TextbookConfig } from '../../types';
import { paginateBlocks } from '../paginator';
import {
  buildBackPageBlock,
  buildTitlePageBlock,
  dividerPlainText,
  resolveDividerLook,
  withFrontMatter
} from '../frontMatter';
import { buildEpubFiles } from '../epubExport';
import { createDefaultConfig, sanitizeConfig } from '../chapterStorage';
import { resolveLayoutSettings, sanitizeLayoutSettings } from '../layoutRules';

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

const metadata = {
  chapterNumber: 'Chapter 4',
  chapterTitle: 'Growth Assessment',
  chapterSubtitle: 'A practical guide'
};

function fileText(files: Array<{ path: string; content: string | Uint8Array }>, path: string): string {
  const file = files.find((f) => f.path === path);
  expect(file).toBeDefined();
  return typeof file!.content === 'string' ? file!.content : new TextDecoder().decode(file!.content);
}

describe('title page and back page', () => {
  it('adds the title page first and the closing page last only when they are on', () => {
    const body: ParsedBlock[] = [{ id: 'blk-1', type: 'paragraph', rawText: 'Body text.' }];
    const off = withFrontMatter(body, metadata, baseConfig);
    expect(off.map((b) => b.type)).toEqual(['paragraph']);

    const on = withFrontMatter(body, metadata, {
      ...baseConfig,
      showTitlePage: true,
      titlePageName: 'Dr. Smith',
      backPageEnabled: true,
      backPageTitle: 'About the Author',
      backPageText: 'The author writes about child growth.'
    });
    expect(on.map((b) => b.type)).toEqual(['title-page', 'paragraph', 'back-page']);
    expect(on[0].title).toBe('Growth Assessment');
    expect(on[0].subtitle).toBe('A practical guide');
    expect(on[0].author).toBe('Dr. Smith');
    expect(on[0].source).toBe('Chapter 4');
    expect(on[2].title).toBe('About the Author');
  });

  it('does not add an empty closing page', () => {
    const blocks = withFrontMatter([{ id: 'blk-1', type: 'paragraph', rawText: 'Text.' }], metadata, {
      ...baseConfig,
      backPageEnabled: true,
      backPageText: '   '
    });
    expect(blocks.some((b) => b.type === 'back-page')).toBe(false);
  });

  it('gives the title page and the closing page one sheet each, without overflow', () => {
    const bodyBlocks = withFrontMatter(
      [
        { id: 'blk-1', type: 'heading-1', rawText: 'First section' },
        { id: 'blk-2', type: 'paragraph', rawText: 'Growth is a key measure in every child.' }
      ],
      metadata,
      {
        ...baseConfig,
        showTitlePage: true,
        backPageEnabled: true,
        backPageText: 'About the author text.'
      }
    );
    const pages = paginateBlocks(bodyBlocks, baseConfig, false, false, {
      innerPageHeight: 600,
      headerHeight: 120,
      blockHeights: { 'blk-1': 50, 'blk-2': 60 },
      listItemHeights: {}
    });

    expect(pages[0].blocks.map((b) => b.type)).toEqual(['title-page']);
    expect(pages[0].overflowPx).toBeUndefined();
    // The chapter content starts on its own page right after the title page.
    expect(pages[1].blocks.map((b) => b.type)).toEqual(['heading-1', 'paragraph']);
    expect(pages[pages.length - 1].blocks.map((b) => b.type)).toEqual(['back-page']);
    expect(pages[pages.length - 1].overflowPx).toBeUndefined();
  });

  it('keeps the last heading on the chapter page before the closing page', () => {
    const blocks = withFrontMatter(
      [
        { id: 'p1', type: 'paragraph', rawText: 'Body text stays first.' },
        { id: 'h1', type: 'heading-1', rawText: 'Last heading' }
      ],
      metadata,
      { ...baseConfig, backPageEnabled: true, backPageText: 'About the author text.' }
    );
    const pages = paginateBlocks(blocks, baseConfig, false, false, {
      innerPageHeight: 800,
      blockHeights: { p1: 500, h1: 50, 'back-page-section': 800 },
      listItemHeights: {}
    });
    expect(pages).toHaveLength(2);
    expect(pages[0].blocks.map((b) => b.id)).toEqual(['p1', 'h1']);
    expect(pages[1].blocks.map((b) => b.type)).toEqual(['back-page']);
  });

  it('builds the page blocks with default closing title', () => {
    const title = buildTitlePageBlock(metadata, { ...baseConfig, titlePageName: '' });
    expect(title.type).toBe('title-page');
    const back = buildBackPageBlock({ ...baseConfig, backPageTitle: '', backPageText: 'Text.' });
    expect(back.title).toBe('About the Author');
  });
});

describe('scene-break ornaments', () => {
  it('maps each style to its mark', () => {
    expect(resolveDividerLook('ornament')).toEqual({ mark: '❦', markCount: 1, showRules: true });
    expect(resolveDividerLook('stars')).toEqual({ mark: '✦', markCount: 3, showRules: false });
    expect(resolveDividerLook('dots')).toEqual({ mark: '•', markCount: 3, showRules: false });
    expect(resolveDividerLook('rule')).toEqual({ mark: '', markCount: 0, showRules: true });
    expect(resolveDividerLook('blank')).toEqual({ mark: '', markCount: 0, showRules: false });
    expect(resolveDividerLook(undefined).mark).toBe('❦');
    expect(dividerPlainText('stars')).toBe('✦ ✦ ✦');
    expect(dividerPlainText('blank')).toBe('');
    expect(dividerPlainText('rule')).toBe('');
  });

  it('renders a plain rule divider as a horizontal rule in the EPUB export', () => {
    const files = buildEpubFiles(
      {
        title: 'Growth',
        dividerStyle: 'rule',
        blocks: [{ id: 'blk-1', type: 'divider', rawText: '' }]
      },
      '2026-12-29T00:00:00Z'
    );
    const html = fileText(files, 'OEBPS/chapter.xhtml');
    expect(html).toContain('<hr class="divider"/>');
    expect(html).not.toContain('class="divider ornament"');
  });

  it('uses the chosen ornament in the EPUB export', () => {
    const files = buildEpubFiles(
      {
        title: 'Growth',
        dividerStyle: 'stars',
        blocks: [{ id: 'blk-1', type: 'divider', rawText: '' }]
      },
      '2026-12-29T00:00:00Z'
    );
    expect(fileText(files, 'OEBPS/chapter.xhtml')).toContain('✦ ✦ ✦');
  });
});

describe('EPUB front and back pages', () => {
  it('includes the title page and closing page when set', () => {
    const files = buildEpubFiles(
      {
        title: 'Growth Assessment',
        blocks: [{ id: 'blk-1', type: 'paragraph', rawText: 'Body text.' }],
        titlePage: { title: 'Growth Assessment', subtitle: 'A guide', name: 'Dr. Smith' },
        backPage: { title: 'About the Author', text: 'Writes about growth.' }
      },
      '2026-12-29T00:00:00Z'
    );
    const html = fileText(files, 'OEBPS/chapter.xhtml');
    expect(html).toContain('class="title-page"');
    expect(html).toContain('Dr. Smith');
    expect(html).toContain('class="back-page"');
    expect(html).toContain('About the Author');
    expect(html.indexOf('title-page')).toBeLessThan(html.indexOf('chapter-header'));
    expect(html.indexOf('back-page')).toBeGreaterThan(html.indexOf('Body text.'));
  });

  it('writes the author name from the title page into the EPUB metadata', () => {
    const files = buildEpubFiles(
      {
        title: 'Growth Assessment',
        author: 'Dr. Smith',
        blocks: [{ id: 'blk-1', type: 'paragraph', rawText: 'Body text.' }]
      },
      '2026-12-29T00:00:00Z'
    );
    expect(fileText(files, 'OEBPS/content.opf')).toContain('<dc:creator>Dr. Smith</dc:creator>');
  });
});

describe('widow and orphan control', () => {
  const longText = Array.from(
    { length: 80 },
    (_, i) => `word${i + 1}`
  ).join(' ');

  function splitWith(avoidWidows: boolean) {
    const blocks: ParsedBlock[] = [
      { id: 'spacer', type: 'paragraph', rawText: 'Short intro line.' },
      { id: 'long', type: 'paragraph', rawText: longText }
    ];
    const config: TextbookConfig = {
      ...baseConfig,
      layout: { ...resolveLayoutSettings(baseConfig), avoidWidows }
    };
    return paginateBlocks(blocks, config, false, false, {
      innerPageHeight: 400,
      blockHeights: { spacer: 240, long: 600 },
      listItemHeights: {}
    });
  }

  it('keeps at least two lines of a split paragraph on each page', () => {
    const pages = splitWith(true);
    const parts = pages.flatMap((p) => p.blocks).filter((b) => b.sourceId === 'long' || b.id.startsWith('long'));
    expect(parts.length).toBeGreaterThanOrEqual(2);
    // Base font in one column fits about 102 characters per line; two lines need more than that.
    for (const part of parts) {
      expect(part.rawText.length).toBeGreaterThan(102);
    }
    expect(parts.map((p) => p.rawText).join(' ').replace(/\s+/g, ' ')).toBe(longText);
  });

  it('can be turned off', () => {
    const settings = sanitizeLayoutSettings({ avoidWidows: false });
    expect(settings.avoidWidows).toBe(false);
    expect(sanitizeLayoutSettings({}).avoidWidows).toBe(true);
    const pages = splitWith(false);
    const parts = pages.flatMap((p) => p.blocks).filter((b) => b.id.startsWith('long'));
    expect(parts.map((p) => p.rawText).join(' ').replace(/\s+/g, ' ')).toBe(longText);
  });

  it('does not split a paragraph with fewer than four lines', () => {
    const shortText = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen';
    const blocks: ParsedBlock[] = [
      { id: 'spacer', type: 'paragraph', rawText: 'Short intro line.' },
      { id: 'shortp', type: 'paragraph', rawText: shortText }
    ];
    const pages = paginateBlocks(blocks, baseConfig, false, false, {
      innerPageHeight: 400,
      blockHeights: { spacer: 300, shortp: 90 },
      listItemHeights: {}
    });
    const parts = pages.flatMap((p) => p.blocks).filter((b) => b.id.startsWith('shortp'));
    expect(parts).toHaveLength(1);
    expect(parts[0].rawText).toBe(shortText);
  });
});

describe('config defaults for the Vellum features', () => {
  it('is off by default and keeps old saved configs safe', () => {
    const defaults = createDefaultConfig();
    expect(defaults.showTitlePage).toBe(false);
    expect(defaults.backPageEnabled).toBe(false);
    expect(defaults.mirrorMargins).toBe(false);
    expect(defaults.dividerStyle).toBe('ornament');
    expect(resolveLayoutSettings(defaults).avoidWidows).toBe(true);

    const old = sanitizeConfig({ theme: 'oxford-classic' });
    expect(old.showTitlePage).toBe(false);
    expect(old.dividerStyle).toBe('ornament');

    const saved = sanitizeConfig({
      showTitlePage: true,
      titlePageName: 'Dr. Smith',
      dividerStyle: 'stars',
      mirrorMargins: true
    });
    expect(saved.showTitlePage).toBe(true);
    expect(saved.titlePageName).toBe('Dr. Smith');
    expect(saved.dividerStyle).toBe('stars');
    expect(saved.mirrorMargins).toBe(true);
  });
});
