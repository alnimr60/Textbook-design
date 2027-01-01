import { PDFDocument } from 'pdf-lib';
import { addPdfOutlines, isPdfExportCancelled, type PdfExportResult } from './pdfExport';

export interface BookPdfChapterInput {
  title: string;
  blob: Blob;
}

export interface BookPdfProgress {
  currentPage: number;
  totalPages: number;
  message: string;
}

/**
 * Joins chapter PDFs into one book PDF, in order, and adds one bookmark
 * per chapter at its first page.
 */
export interface MergeBookOptions {
  /** Add a blank page when a chapter would start on a left-hand (even) page. */
  chapterStartsRecto?: boolean;
  /** Stops the merge between chapters when the user cancels. */
  signal?: AbortSignal;
}

function throwIfCancelled(signal?: AbortSignal): void {
  if (signal?.aborted) {
    const error = new Error('PDF export cancelled.');
    error.name = 'PdfExportCancelledError';
    throw error;
  }
}

export async function mergeChapterPdfs(
  chapters: BookPdfChapterInput[],
  bookTitle: string,
  onProgress?: (progress: BookPdfProgress) => void,
  options?: MergeBookOptions
): Promise<PdfExportResult> {
  if (chapters.length === 0) {
    throw new Error('No chapters to merge.');
  }

  const merged = await PDFDocument.create();
  const outlineEntries: Parameters<typeof addPdfOutlines>[1] = [];
  let totalPages = 0;

  for (let i = 0; i < chapters.length; i++) {
    throwIfCancelled(options?.signal);
    const part = chapters[i];
    onProgress?.({
      currentPage: totalPages,
      totalPages: Math.max(totalPages, 1),
      message: `Joining chapter ${i + 1} of ${chapters.length}…`
    });

    const bytes = new Uint8Array(await part.blob.arrayBuffer());
    const source = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const pages = await merged.copyPages(source, source.getPageIndices());
    if (pages.length === 0) continue;

    const firstPage = pages[0];
    // Recto rule: page 1 is on the right. When the book stops on a right-hand
    // page, add one blank page so the next chapter starts on a right-hand page too.
    if (options?.chapterStartsRecto && i > 0 && totalPages % 2 === 1) {
      const { width, height } = firstPage.getSize();
      merged.addPage([width, height]);
      totalPages += 1;
    }
    for (const page of pages) merged.addPage(page);
    totalPages += pages.length;

    outlineEntries.push({
      title: part.title.trim() || `Chapter ${i + 1}`,
      level: 0,
      page: firstPage,
      topPt: firstPage.getHeight()
    });
  }

  if (totalPages === 0) {
    throw new Error('The chapters have no pages.');
  }

  const cleanTitle = (bookTitle || 'Book').trim() || 'Book';
  merged.setTitle(cleanTitle);
  merged.setCreator('PixelHint');
  merged.setProducer('pdf-lib + fontkit');
  merged.setCreationDate(new Date());
  merged.setModificationDate(new Date());

  try {
    addPdfOutlines(merged, outlineEntries);
  } catch {
    // Bookmarks are optional; the book PDF still exports without them.
  }

  onProgress?.({ currentPage: totalPages, totalPages, message: 'Saving book PDF…' });
  throwIfCancelled(options?.signal);

  const pdfBytes = await merged.save();
  const blob = new Blob([pdfBytes as unknown as BlobPart], { type: 'application/pdf' });
  const filename = `${cleanTitle.replace(/[\\/:*?"<>|]+/g, ' ').trim().replace(/\s+/g, '_') || 'Book'}.pdf`;
  return { blob, blobUrl: URL.createObjectURL(blob), filename, totalPages };
}

/** Starts a browser download for a ready book PDF. */
export function downloadPdfResult(result: PdfExportResult): void {
  const link = document.createElement('a');
  link.href = result.blobUrl;
  link.download = result.filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
