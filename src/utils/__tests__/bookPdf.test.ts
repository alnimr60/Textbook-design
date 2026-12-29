import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { mergeChapterPdfs } from '../bookPdf';

async function makePdf(pageCount: number, width = 595, height = 842): Promise<Blob> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i++) doc.addPage([width, height]);
  const bytes = await doc.save();
  return new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' });
}

describe('book PDF merge', () => {
  it('joins chapters in order and keeps every page', async () => {
    const merged = await mergeChapterPdfs(
      [
        { title: 'Chapter 1', blob: await makePdf(2) },
        { title: 'Chapter 2', blob: await makePdf(3, 842, 595) }
      ],
      'My Book'
    );
    expect(merged.filename).toBe('My_Book.pdf');
    expect(merged.totalPages).toBe(5);

    const bytes = new Uint8Array(await merged.blob.arrayBuffer());
    const result = await PDFDocument.load(bytes);
    expect(result.getPageCount()).toBe(5);
    expect(result.getTitle()).toBe('My Book');
    // Second chapter keeps its landscape size.
    expect(result.getPage(2).getWidth()).toBeGreaterThan(result.getPage(2).getHeight());
  });

  it('fails when there are no chapters', async () => {
    await expect(mergeChapterPdfs([], 'Empty')).rejects.toThrow();
  });
});
