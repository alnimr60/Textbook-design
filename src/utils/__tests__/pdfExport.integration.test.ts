// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { downloadDirectPdf } from '../pdfExport';

describe('downloadDirectPdf integration (jsdom)', () => {
  beforeEach(() => {
    // Mock fetch so font binaries are unavailable; standard fallback fonts are used.
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 404 })));

    // Mock document.fonts
    (document as any).fonts = { ready: Promise.resolve() };

    // Mock getBoundingClientRect for sheets
    const rect = { left: 0, top: 0, right: 595, bottom: 842, width: 595, height: 842, x: 0, y: 0, toJSON: () => ({}) };
    (HTMLElement.prototype as any).getBoundingClientRect = () => rect;

    // Mock Range.getClientRects
    (Range.prototype as any).getClientRects = () => [rect];
    (Range.prototype as any).getBoundingClientRect = () => rect;

    document.body.innerHTML = `
      <div id="staging-textbook-sheet">
        <div class="textbook-page-sheet">
          <p>Hello world 😀</p>
        </div>
      </div>
    `;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
  });

  it('exports a PDF and reports dropped characters for unsupported glyphs', async () => {
    const result = await downloadDirectPdf('Test', 'A4', undefined, 'portrait', { containerId: 'staging-textbook-sheet' });
    expect(result).toBeDefined();
    expect(result.blob).toBeInstanceOf(Blob);
    expect(result.totalPages).toBe(1);
    // The emoji is not in a standard WinAnsi font, so it should be reported as dropped.
    expect(result.warnings?.some((w) => w.includes('left out'))).toBe(true);
  }, 30000);
});
