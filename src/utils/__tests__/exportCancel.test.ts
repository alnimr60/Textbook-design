// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  downloadDirectPdf,
  isPdfExportCancelled,
  PdfExportCancelledError
} from '../pdfExport';

function makeSheetContainer(): HTMLElement {
  const container = document.createElement('div');
  container.id = 'cancel-test-sheets';
  const sheet = document.createElement('div');
  sheet.className = 'textbook-page-sheet';
  container.appendChild(sheet);
  document.body.appendChild(container);
  return container;
}

describe('PDF export cancel', () => {
  it('marks a cancel as its own error, not a failed export', () => {
    const error = new PdfExportCancelledError();
    expect(error.name).toBe('PdfExportCancelledError');
    expect(isPdfExportCancelled(error)).toBe(true);
    expect(isPdfExportCancelled(new Error('boom'))).toBe(false);
  });

  it('stops before page work starts when the signal is already aborted', async () => {
    const container = makeSheetContainer();
    const controller = new AbortController();
    controller.abort();
    const progress: number[] = [];
    let caught: unknown = null;
    try {
      await downloadDirectPdf(
        'Cancel test',
        'A4',
        (p) => progress.push(p.currentPage),
        'portrait',
        { containerId: container.id, download: false, signal: controller.signal }
      );
    } catch (error) {
      caught = error;
    }
    expect(isPdfExportCancelled(caught)).toBe(true);
    expect(progress).toEqual([]);
    container.remove();
  });

  it('stops during the raster path too, without reporting a failure', async () => {
    const container = makeSheetContainer();
    const controller = new AbortController();
    controller.abort();
    let caught: unknown = null;
    try {
      await downloadDirectPdf(
        'Cancel test',
        'A4',
        undefined,
        'portrait',
        { containerId: container.id, download: false, quality: 'small', signal: controller.signal }
      );
    } catch (error) {
      caught = error;
    }
    expect(isPdfExportCancelled(caught)).toBe(true);
    container.remove();
  });
});
