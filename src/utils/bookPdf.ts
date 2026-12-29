import { PDFDocument } from 'pdf-lib';
import { addPdfOutlines, type PdfExportResult } from './pdfExport';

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
export async function mergeChapterPdfs(
  chapters: BookPdfChapterInput[],
  bookTitle: string,
  onProgress?: (progress: BookPdfProgress) => void
): Promise<PdfExportResult> {
  if (chapters.length === 0) {
    throw new Error('No chapters to merge.');
  }

  const merged = await PDFDocument.create();
  const outlineEntries: Parameters<typeof addPdfOutlines>[1] = [];
  let totalPages = 0;

  for (let i = 0; i < chapters.length; i++) {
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
