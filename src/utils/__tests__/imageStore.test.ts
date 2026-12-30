// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  activeChapterOf,
  bookToBackup,
  BOOK_STORAGE_KEY,
  createChapter,
  loadSavedBook,
  parseBookBackup,
  saveBook
} from '../bookStorage';
import { createDefaultConfig, createEmptyDoc, type ChapterDocState } from '../chapterStorage';
import {
  extractBookImages,
  refId,
  resetImageCacheForTests,
  resolveBookImages
} from '../imageStore';
import { ParsedBlock } from '../../types';

const PNG = `data:image/png;base64,${'A'.repeat(2400)}`;

function docWithImage(): ChapterDocState {
  const image: ParsedBlock = {
    id: 'img-1',
    overrideKey: 'extra:img-1',
    type: 'image',
    rawText: 'growth chart',
    imageSrc: PNG,
    imageAlt: 'growth chart',
    imageCaption: 'Figure 1'
  };
  return { ...createEmptyDoc(), extraBlocks: [image] };
}

describe('image store', () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetImageCacheForTests();
  });

  it('takes image data out of a value and puts it back from the cache', () => {
    const value = { doc: docWithImage(), text: 'Hello' };
    const { book, assets, imageIds } = extractBookImages(value);
    expect(book.doc.extraBlocks[0].imageSrc?.startsWith('idb:')).toBe(true);
    expect(refId(book.doc.extraBlocks[0].imageSrc)).toBe(imageIds[0]);
    expect(Object.values(assets)).toEqual([PNG]);
    expect(book.text).toBe('Hello');

    const restored = resolveBookImages(book);
    expect(restored.doc.extraBlocks[0].imageSrc).toBe(PNG);
  });

  it('replaces image data inside Markdown text lines', () => {
    const rawText = 'Title\n\n![chart](' + PNG + ' "Figure 1")';
    const { book, imageIds } = extractBookImages({ rawText });
    expect(book.rawText.includes('data:image')).toBe(false);
    expect(book.rawText).toContain(`![chart](idb:${imageIds[0]} "Figure 1")`);
    expect(resolveBookImages(book).rawText).toBe(rawText);
  });

  it('keeps images out of the browser save and still loads them in the same session', () => {
    const chapter = createChapter('One', docWithImage(), createDefaultConfig());
    const book = { name: 'Image Book', chapters: [chapter], activeChapterId: chapter.id };

    const info = saveBook(book);
    expect(info.ok).toBe(true);
    expect(info.imageCount).toBe(1);
    expect(info.imageBytes).toBe(PNG.length);
    expect(info.quotaExceeded).toBe(false);

    const saved = window.localStorage.getItem(BOOK_STORAGE_KEY) || '';
    expect(saved.includes('data:image')).toBe(false);
    expect(saved).toContain('idb:');

    const loaded = loadSavedBook();
    expect(activeChapterOf(loaded).doc.extraBlocks[0].imageSrc).toBe(PNG);
  });

  it('writes the real image data into a backup file', () => {
    const chapter = createChapter('One', docWithImage(), createDefaultConfig());
    const book = { name: 'Backup Book', chapters: [chapter], activeChapterId: chapter.id };
    // Save first so the book in memory holds a reference; the backup must still have the picture.
    saveBook(book);
    const text = bookToBackup(book);
    expect(text).toContain('data:image/png;base64');
    const opened = parseBookBackup(text);
    expect(opened).not.toBeNull();
    expect(activeChapterOf(opened!).doc.extraBlocks[0].imageSrc).toBe(PNG);
  });

  it('reports a full browser save instead of hiding it', () => {
    const chapter = createChapter('One', docWithImage(), createDefaultConfig());
    const book = { name: 'Full Book', chapters: [chapter], activeChapterId: chapter.id };
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      const err = new Error('full');
      err.name = 'QuotaExceededError';
      throw err;
    };
    try {
      const info = saveBook(book);
      expect(info.ok).toBe(false);
      expect(info.quotaExceeded).toBe(true);
    } finally {
      Storage.prototype.setItem = original;
    }
  });
});
