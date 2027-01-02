import type { PageFormat, PageOrientation } from '../types';
import { getPagePrintGeometry, type PagePrintGeometry } from './pageSizes';
import { parsePageRange } from './pageRange';

/**
 * One clean export layer for print and future PDF writers.
 *
 * The sheets come straight from the hidden staging renderer (the same
 * TextbookRenderer the preview uses), so preview, export layer and printed PDF
 * share one layout. Each page wrapper has the exact physical page size; the
 * already-paginated sheet inside is scaled as a whole, never reflowed.
 */

export interface ExportDocumentOptions {
  container: Element | null;
  title?: string;
  pageFormat?: PageFormat | string;
  pageOrientation?: PageOrientation;
  pageRange?: string;
  /** Show the screen-only print bar. It is always hidden in print. */
  includeToolbar?: boolean;
  /** Optional export-time stamp repeated on every selected page. */
  watermarkText?: string;
  /** Trigger the browser print dialog once fonts and images are ready. */
  autoPrint?: boolean;
  /** Pre-collected stylesheet tags; by default read from document.head. */
  styleTagsHtml?: string;
  baseHref?: string;
}

export interface BuiltExportDocument {
  html: string;
  title: string;
  pageCount: number;
  totalPages: number;
  geometry: PagePrintGeometry;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function safeCssValue(value: string): string {
  return value.replace(/[;{}<>"\\]/g, '').trim();
}

/** Copies the loaded stylesheets (including local @font-face CSS) into the export document. */
export function collectExportStyleTags(doc: Document | undefined = typeof document !== 'undefined' ? document : undefined): string {
  if (!doc) return '';
  const tags: string[] = [];
  const headNodes = doc.head.querySelectorAll('link[rel="stylesheet"], style');
  headNodes.forEach((node) => {
    if (node.tagName === 'LINK') {
      const href = (node as HTMLLinkElement).href;
      if (href) {
        tags.push(`<link rel="stylesheet" href="${escapeHtml(href)}">`);
      }
    } else if (node.tagName === 'STYLE') {
      const cssText = node.textContent || '';
      if (cssText.trim()) {
        tags.push(`<style>${cssText}</style>`);
      }
    }
  });
  return tags.join('\n  ');
}

function buildExportCss(
  geometry: PagePrintGeometry,
  autoPrint: boolean
): string {
  const widthMm = Number(geometry.widthMm.toFixed(4));
  const heightMm = Number(geometry.heightMm.toFixed(4));
  const widthPx = geometry.widthPx;
  const heightPx = geometry.heightPx;
  const sx = Number(geometry.scaleX.toFixed(8));
  const sy = Number(geometry.scaleY.toFixed(8));

  return `
    @page {
      size: ${widthMm}mm ${heightMm}mm;
      margin: 0;
    }
    *, *::before, *::after {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    html {
      -webkit-text-size-adjust: 100%;
      text-size-adjust: 100%;
    }
    body.export-document {
      margin: 0 !important;
      padding: 0 !important;
      min-height: 100vh;
      background: #f3f2ed !important;
      color: #171717;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      overflow-x: auto;
      -webkit-text-size-adjust: none !important;
      text-size-adjust: none !important;
    }

    /* Screen-only print bar and page cards. */
    .export-toolbar {
      position: sticky;
      top: 0;
      left: 0;
      z-index: 50;
      width: 100%;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 16px;
      background: #1c1c1a;
      color: #f4f4f5;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      font-size: 13px;
      line-height: 1.35;
    }
    .export-toolbar__title {
      font-weight: 700;
    }
    .export-toolbar__hint {
      margin-left: 8px;
      color: #a1a1aa;
    }
    .export-toolbar__actions {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .export-toolbar button {
      appearance: none;
      border-radius: 6px;
      padding: 7px 16px;
      font: inherit;
      font-weight: 600;
      cursor: pointer;
    }
    .export-toolbar__print {
      border: none;
      background: #2563eb;
      color: #ffffff;
    }
    .export-toolbar__close {
      border: 1px solid #3f3f46;
      background: transparent;
      color: #d4d4f8;
    }
    .export-pages {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 24px;
      padding: 24px 16px 56px;
      margin: 0;
    }
    .export-page {
      position: relative !important;
      flex: none;
      width: ${widthMm}mm !important;
      height: ${heightMm}mm !important;
      min-width: ${widthMm}mm !important;
      max-width: ${widthMm}mm !important;
      min-height: ${heightMm}mm !important;
      max-height: ${heightMm}mm !important;
      margin: 0 auto !important;
      padding: 0 !important;
      overflow: hidden !important;
      background: #ffffff;
      box-shadow: 0 4px 18px rgba(0, 0, 0, 0.14);
      page-break-after: always;
      break-after: page;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .export-page:last-child {
      page-break-after: auto;
      break-after: auto;
    }

    /* The inner sheet keeps its laid-out px geometry and is scaled to the page. */
    .export-page > .textbook-page-sheet {
      position: absolute !important;
      top: 0 !important;
      left: 0 !important;
      width: ${widthPx}px !important;
      min-width: ${widthPx}px !important;
      max-width: ${widthPx}px !important;
      height: ${heightPx}px !important;
      min-height: ${heightPx}px !important;
      max-height: ${heightPx}px !important;
      margin: 0 !important;
      border: none !important;
      border-radius: 0 !important;
      box-shadow: none !important;
      box-sizing: border-box !important;
      overflow: hidden !important;
      transform-origin: top left !important;
      transform: scale(${sx}, ${sy}) !important;
      zoom: 1 !important;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
      page-break-after: auto !important;
      break-after: auto !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
      -webkit-text-size-adjust: none !important;
      text-size-adjust: none !important;
    }
    .export-page .no-print {
      display: none !important;
    }
    .export-watermark {
      position: absolute;
      inset: 0;
      z-index: 2;
      display: flex;
      align-items: center;
      justify-content: center;
      pointer-events: none;
      overflow: hidden;
      font-family: 'Inter', 'Helvetica Neue', Arial, sans-serif;
      font-weight: 700;
      font-size: ${Math.round(Math.min(widthPx, heightPx) * 0.12)}px;
      line-height: 1;
      color: rgba(107, 114, 128, 0.14);
      transform: rotate(-30deg);
      white-space: nowrap;
      user-select: none;
    }
    .export-page .export-watermark {
      position: absolute !important;
    }

    @media print {
      html, body.export-document {
        width: auto !important;
        height: auto !important;
        min-height: 0 !important;
        margin: 0 !important;
        padding: 0 !important;
        background: #ffffff !important;
        overflow: visible !important;
        -webkit-text-size-adjust: none !important;
        text-size-adjust: none !important;
      }
      body.export-document {
        display: block !important;
      }
      .no-print,
      .export-toolbar {
        display: none !important;
      }
      .export-pages {
        display: block !important;
        margin: 0 !important;
        padding: 0 !important;
        gap: 0 !important;
      }
      .export-page {
        margin: 0 !important;
        box-shadow: none !important;
        border: none !important;
        border-radius: 0 !important;
        width: ${widthMm}mm !important;
        height: ${heightMm}mm !important;
        min-width: ${widthMm}mm !important;
        max-width: ${widthMm}mm !important;
        min-height: ${heightMm}mm !important;
        max-height: ${heightMm}mm !important;
        overflow: hidden !important;
        page-break-inside: avoid !important;
        break-inside: avoid !important;
        page-break-after: always !important;
        break-after: page !important;
      }
      .export-page:last-child {
        page-break-after: auto !important;
        break-after: auto !important;
      }
      .export-page > .textbook-page-sheet {
        box-shadow: none !important;
        border: none !important;
        margin: 0 !important;
      }
    }
    /* autoPrint=${autoPrint ? '1' : '0'} */
  `;
}

/** Inline script: wait for used fonts and images, then print without fixed delays. */
function buildPrintScript(autoPrint: boolean): string {
  return `
    (function() {
      var autoPrint = ${autoPrint ? 'true' : 'false'};
      var triggered = false;
      function usedFontSpecs(root) {
        var usage = new Map();
        if (!root || typeof document.createTreeWalker !== 'function') return usage;
        var walker = document.createTreeWalker(root, 4);
        var node = walker.nextNode();
        while (node) {
          var text = node.nodeValue || '';
          var parent = node.parentElement;
          if (text && parent) {
            var style = window.getComputedStyle(parent);
            if (style && style.display !== 'none' && style.visibility !== 'hidden' && style.fontFamily) {
              var spec = (style.fontStyle || 'normal') + ' ' + (style.fontWeight || '400') + ' 16px ' + style.fontFamily;
              var chars = usage.get(spec);
              if (!chars) {
                chars = new Set();
                usage.set(spec, chars);
              }
              for (var i = 0; i < text.length; i++) chars.add(text[i]);
            }
          }
          node = walker.nextNode();
        }
        return usage;
      }
      function loadUsedFonts() {
        if (!document.fonts || typeof document.fonts.load !== 'function') {
          return Promise.resolve();
        }
        var root = document.querySelector('.export-pages') || document.body;
        var usage = usedFontSpecs(root);
        var loads = [];
        usage.forEach(function(chars, spec) {
          loads.push(document.fonts.load(spec, Array.from(chars).join('')));
        });
        var ready = document.fonts.ready || Promise.resolve();
        return Promise.allSettled(loads).then(function() {
          return ready;
        }).catch(function() {});
      }
      function waitForImages() {
        if (!document.images) return Promise.resolve();
        return Promise.all(Array.prototype.map.call(document.images, function(img) {
          if (img.complete) return Promise.resolve();
          return new Promise(function(resolve) {
            img.addEventListener('load', resolve, { once: true });
            img.addEventListener('error', resolve, { once: true });
          });
        }));
      }
      function nextFrames() {
        return new Promise(function(resolve) {
          if (typeof requestAnimationFrame !== 'function') {
            resolve();
            return;
          }
          requestAnimationFrame(function() {
            requestAnimationFrame(function() { resolve(); });
          });
        });
      }
      function triggerPrint() {
        if (!autoPrint || triggered) return;
        triggered = true;
        try {
          window.focus();
          window.print();
        } catch (e) {}
      }
      function start() {
        Promise.all([loadUsedFonts(), waitForImages()])
          .then(nextFrames)
          .then(triggerPrint, triggerPrint);
      }
      if (document.readyState === 'complete') {
        start();
      } else {
        window.addEventListener('load', start, { once: true });
      }
    })();
  `;
}

function serializeSheet(sheet: HTMLElement, pageNumber: number, watermarkText: string): string {
  const clone = sheet.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('.no-print').forEach((el) => el.remove());
  clone.querySelectorAll('[contenteditable]').forEach((el) => el.removeAttribute('contenteditable'));

  const background =
    safeCssValue(sheet.style.backgroundColor || sheet.style.getPropertyValue('--tb-page-bg')) || '#ffffff';
  const watermark = watermarkText
    ? `<div class="export-watermark" aria-hidden="true">${escapeHtml(watermarkText)}</div>`
    : '';
  return `<div class="export-page" data-export-page="${pageNumber}" style="background-color: ${background};">${clone.outerHTML}${watermark}</div>`;
}

/**
 * Builds the standalone export document from the staged sheets.
 */
export function buildExportDocument(options: ExportDocumentOptions): BuiltExportDocument {
  const container = options.container;
  if (!container) {
    throw new Error('No textbook pages found to export. Please ensure chapter content is loaded.');
  }
  const allSheets = Array.from(container.querySelectorAll<HTMLElement>('.textbook-page-sheet'));
  if (allSheets.length === 0) {
    throw new Error('No textbook pages found to export. Please ensure chapter content is loaded.');
  }

  const selection = parsePageRange(options.pageRange, allSheets.length);
  const selected = selection
    ? allSheets.filter((_, index) => selection.has(index))
    : allSheets;
  if (selected.length === 0) {
    throw new Error('No pages selected for export.');
  }

  const title = (options.title || 'Textbook Chapter').trim() || 'Textbook Chapter';
  const geometry = getPagePrintGeometry(options.pageFormat || 'A4', options.pageOrientation || 'portrait');
  const watermark = (options.watermarkText || '').trim().slice(0, 60);
  const styleTags = options.styleTagsHtml ?? collectExportStyleTags();
  const baseHref = (
    options.baseHref ??
    (typeof document !== 'undefined' ? document.baseURI : '')
  )
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;');
  const safeTitle = escapeHtml(title);
  const autoPrint = options.autoPrint !== false;

  const pagesHtml = selected
    .map((sheet, index) => serializeSheet(sheet, index + 1, watermark))
    .join('\n');

  const toolbarHtml = options.includeToolbar
    ? `<header class="export-toolbar no-print">
    <div>
      <span class="export-toolbar__title">Print / Save as PDF</span>
      <span class="export-toolbar__hint">${selected.length} page${selected.length === 1 ? '' : 's'}. Choose <strong>Save as PDF</strong>, margins <strong>None</strong>, scale <strong>100%</strong>, and turn off headers and footers.</span>
    </div>
    <div class="export-toolbar__actions">
      <button type="button" class="export-toolbar__print" onclick="window.print()">Print / Save PDF</button>
      <button type="button" class="export-toolbar__close" onclick="window.close()">Close</button>
    </div>
  </header>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${safeTitle}</title>
  <base href="${baseHref}">
  ${styleTags}
  <style>${buildExportCss(geometry, autoPrint)}</style>
  <script>${buildPrintScript(autoPrint)}</script>
</head>
<body class="export-document">
  ${toolbarHtml}
  <main class="export-pages">
${pagesHtml}
  </main>
</body>
</html>`;

  return {
    html,
    title,
    pageCount: selected.length,
    totalPages: allSheets.length,
    geometry
  };
}

/** Opens a print window synchronously during the user's click so popups are allowed. */
export function preopenPrintWindow(features = 'width=960,height=1100'): Window | null {
  if (typeof window === 'undefined') return null;
  try {
    const printWindow = window.open('', '_blank', features);
    if (printWindow) {
      try {
        printWindow.document.open();
        printWindow.document.write(
          '<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Preparing print preview...</title></head>' +
            '<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#f3f2ed;font:14px system-ui,sans-serif;color:#444;">Preparing print preview...</body></html>'
        );
        printWindow.document.close();
      } catch {
        // The caller can still write the final document later.
      }
    }
    return printWindow;
  } catch {
    return null;
  }
}

export interface PrintableWindowOptions {
  containerId?: string;
  pageRange?: string;
  watermarkText?: string;
  includeToolbar?: boolean;
  autoPrint?: boolean;
  /** Window opened synchronously in the click handler. */
  window?: Window | null;
}

/**
 * Writes the clean export layer into a standalone window and starts printing.
 * Returns the print window, or null when a popup is blocked or nothing can be
 * exported. Callers can then fall back to the direct PDF writer.
 */
export function openPrintableVectorWindow(
  chapterTitle?: string,
  pageFormat: string = 'A4',
  pageOrientation: 'portrait' | 'landscape' = 'portrait',
  options?: PrintableWindowOptions
): Window | null {
  const customContainer = options?.containerId
    ? document.getElementById(options.containerId)
    : null;
  const container =
    customContainer ||
    document.getElementById('staging-textbook-sheet') ||
    document.getElementById('manual-textbook-sheet') ||
    document.getElementById('textbook-print-container') ||
    document.querySelector<HTMLElement>('.textbook-page-sheet');
  if (!container) return null;

  const printWindow = options?.window ?? preopenPrintWindow();
  if (!printWindow) return null;

  let documentHtml = '';
  try {
    documentHtml = buildExportDocument({
      container,
      title: chapterTitle || 'Textbook Chapter',
      pageFormat,
      pageOrientation,
      pageRange: options?.pageRange,
      includeToolbar: options?.includeToolbar !== false,
      watermarkText: options?.watermarkText,
      autoPrint: options?.autoPrint
    }).html;
  } catch (error) {
    try {
      if (!printWindow.closed) printWindow.close();
    } catch {
      // ignore
    }
    throw error;
  }

  try {
    printWindow.document.open();
    printWindow.document.write(documentHtml);
    printWindow.document.close();
    return printWindow;
  } catch {
    try {
      if (!printWindow.closed) printWindow.close();
    } catch {
      // ignore
    }
    return null;
  }
}
