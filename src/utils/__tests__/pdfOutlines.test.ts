import { describe, expect, it } from 'vitest';
import { PDFDict, PDFDocument, PDFName, PDFNumber } from 'pdf-lib';
import { addPdfOutlines } from '../pdfExport';

describe('addPdfOutlines', () => {
  it('embeds hierarchical /Outlines bookmarks into a PDFDocument', async () => {
    const pdfDoc = await PDFDocument.create();
    const p1 = pdfDoc.addPage([595, 842]);
    const p2 = pdfDoc.addPage([595, 842]);

    addPdfOutlines(pdfDoc, [
      { title: 'Chapter 1: Growth', level: 0, page: p1, topPt: 842 },
      { title: 'Introduction', level: 1, page: p1, topPt: 700 },
      { title: 'Clinical Features', level: 2, page: p2, topPt: 780 },
      { title: 'Red Flags', level: 3, page: p2, topPt: 600 }
    ]);

    const bytes = await pdfDoc.save();
    const reloaded = await PDFDocument.load(bytes);
    const outlinesRef = reloaded.catalog.get(PDFName.of('Outlines'));
    expect(outlinesRef).toBeDefined();

    const outlinesDict = reloaded.context.lookup(outlinesRef) as PDFDict;
    expect(outlinesDict.get(PDFName.of('Type'))).toEqual(PDFName.of('Outlines'));
    const count = outlinesDict.get(PDFName.of('Count')) as PDFNumber;
    expect(count.asNumber()).toBe(4);
  });

  it('does nothing when entries are empty', async () => {
    const pdfDoc = await PDFDocument.create();
    pdfDoc.addPage([595, 842]);
    addPdfOutlines(pdfDoc, []);
    expect(pdfDoc.catalog.get(PDFName.of('Outlines'))).toBeUndefined();
  });
});
