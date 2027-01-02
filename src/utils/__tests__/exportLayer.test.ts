// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildExportDocument,
  collectExportStyleTags
} from '../exportLayer';
import { FORMAT_DIMENSIONS_MM } from '../pdfExport';
import { parsePageRange } from '../pageRange';
import {
  PAGE_SIZES_MM,
  getPageDimensionsMm,
  getPagePrintGeometry
} from '../pageSizes';

function stageSheets(count: number) {
  const pages = Array.from({ length: count }, (_, index) => `
    <div data-sheet-wrapper>
      <div
        class="textbook-page-sheet bg-white"
        style="width:700px;min-height:1000px;height:1000px;max-height:1000px;background-color: rgb(250, 249, 245);"
      >
        <p>Page ${index + 1} words</p>
        <img src="data:image/png;base64,iVBORw0KGgo=" alt="Figure ${index + 1}">
        <div class="no-print">Screen only hint</div>
        <span contenteditable="true">Editable words</span>
      </div>
    </div>`).join('');
  document.body.innerHTML = `<div id="staging-textbook-sheet">${pages}</div>`;
  return document.getElementById('staging-textbook-sheet')!;
}

describe('page geometry', () => {
  it('keeps every print format physical size in sync with PAGE_SIZES_MM', () => {
    expect(FORMAT_DIMENSIONS_MM).toEqual(PAGE_SIZES_MM);
  });

  it('maps laid-out design pixels onto exact physical pages without reflow', () => {
    const textbook = getPagePrintGeometry('Textbook');
    expect(textbook.widthPx).toBe(700);
    expect(textbook.heightPx).toBe(1000);
    expect(textbook.widthMm).toBe(177.8);
    expect(textbook.heightMm).toBe(254);
    expect(textbook.scaleX).toBeCloseTo(0.96, 8);
    expect(textbook.scaleY).toBeCloseTo(0.96, 8);
    expect(textbook.scale).toBeCloseTo(0.96, 8);

    const landscape = getPagePrintGeometry('Textbook', 'landscape');
    expect(landscape.widthPx).toBe(1000);
    expect(landscape.heightPx).toBe(700);
    expect(landscape.widthMm).toBe(254);
    expect(landscape.heightMm).toBe(177.8);
    expect(getPageDimensionsMm('Letter')).toEqual({ width: 215.9, height: 279.4 });
  });

  it('falls back to A4 for unknown formats, including prototype keys', () => {
    expect(getPagePrintGeometry('Unknown').widthMm).toBe(210);
    expect(getPagePrintGeometry('__proto__').widthMm).toBe(210);
  });
});

describe('parsePageRange', () => {
  it('parses 1-based selections into 0-based indexes', () => {
    expect([...parsePageRange('1-3,5', 6)!]).toEqual([0, 1, 2, 4]);
    expect(parsePageRange('2', 1)).toBeNull();
    expect(parsePageRange('', 4)).toBeNull();
    expect(parsePageRange('1-4', 4)).toBeNull();
    expect(parsePageRange('bad', 4)).toBeNull();
  });
});

describe('buildExportDocument', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    document.head.innerHTML = '';
  });

  it('wraps every staged sheet in an exact physical page and scales the sheet', () => {
    const container = stageSheets(2);
    const result = buildExportDocument({
      container,
      title: 'My <Chapter>',
      pageFormat: 'Textbook',
      styleTagsHtml: '<style id="app">/* app */</style>',
      baseHref: 'https://example.test/app/',
      includeToolbar: false,
      autoPrint: false
    });

    expect(result.pageCount).toBe(2);
    expect(result.totalPages).toBe(2);
    expect(result.html).toContain('<title>My &lt;Chapter&gt;</title>');
    expect(result.html).toContain('<base href="https://example.test/app/">');
    expect(result.html).toContain('<style id="app">/* app */</style>');
    expect(result.html).toContain('@page {\n      size: 177.8mm 254mm;\n      margin: 0;');
    expect(result.html.match(/class="export-page"/g)).toHaveLength(2);
    expect(result.html).toContain('width: 177.8mm !important;');
    expect(result.html).toContain('height: 254mm !important;');
    expect(result.html).toContain('width: 700px !important;');
    expect(result.html).toContain('height: 1000px !important;');
    expect(result.html).toContain('transform-origin: top left !important;');
    expect(result.html).toContain('transform: scale(0.96, 0.96) !important;');
    expect(result.html).toContain('page-break-after: auto !important;');
    expect(result.html).toContain('break-after: auto !important;');
    expect(result.html).not.toContain('class="export-toolbar');
    expect(result.html).toContain('var autoPrint = false;');

    // Screen-only and editing attributes are removed from the clean layer.
    expect(result.html).not.toContain('Screen only hint');
    expect(result.html).not.toContain('contenteditable');
    expect(result.html).toContain('Page 1 words');
    expect(result.html).toContain('Page 2 words');
    expect(result.html).toContain('Editable words');
    expect(result.html).toContain('src="data:image/png;base64,iVBORw0KGgo="');
    expect(result.html).toContain('alt="Figure 2"');
  });

  it('selects a page range, adds an escaped watermark and shows the toolbar', () => {
    const container = stageSheets(3);
    const result = buildExportDocument({
      container,
      title: 'Chapter',
      pageFormat: 'A4',
      pageRange: '2,3',
      watermarkText: 'Draft <copy>',
      includeToolbar: true,
      autoPrint: true,
      styleTagsHtml: ''
    });

    expect(result.pageCount).toBe(2);
    expect(result.totalPages).toBe(3);
    expect(result.html).not.toContain('Page 1 words');
    expect(result.html).toContain('Page 2 words');
    expect(result.html).toContain('Page 3 words');
    expect(result.html.match(/class="export-watermark"/g)).toHaveLength(2);
    expect(result.html).toContain('Draft &lt;copy&gt;');
    expect(result.html).not.toContain('Draft <copy>');
    expect(result.html).toContain('data-export-page="1"');
    expect(result.html).toContain('data-export-page="2"');
    expect(result.html).toContain('export-toolbar no-print');
    expect(result.html).toContain('var autoPrint = true;');
    expect(result.html).toContain('@page {\n      size: 210mm 297mm;\n      margin: 0;');
  });

  it('throws when there are no staged sheets', () => {
    document.body.innerHTML = '<div id="staging-textbook-sheet"></div>';
    expect(() =>
      buildExportDocument({
        container: document.getElementById('staging-textbook-sheet'),
        styleTagsHtml: ''
      })
    ).toThrow(/No textbook pages found/);
    expect(() =>
      buildExportDocument({ container: null, styleTagsHtml: '' })
    ).toThrow(/No textbook pages found/);
  });
});

describe('collectExportStyleTags', () => {
  afterEach(() => {
    document.head.innerHTML = '';
  });

  it('copies local stylesheet links and inline styles into the export document', () => {
    document.head.innerHTML = `
      <link rel="stylesheet" href="https://example.test/assets/index.css">
      <style>.textbook-page-sheet { color: red; }</style>
    `;
    const tags = collectExportStyleTags();
    expect(tags).toContain('<link rel="stylesheet" href="https://example.test/assets/index.css">');
    expect(tags).toContain('<style>.textbook-page-sheet { color: red; }</style>');
  });
});
