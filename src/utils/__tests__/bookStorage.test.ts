// @vitest-environment jsdom
import { describe, expect, it, beforeEach } from 'vitest';
import {
  BOOK_STORAGE_KEY,
  activeChapterOf,
  bookToBackup,
  createChapter,
  createEmptyBook,
  loadSavedBook,
  parseBookBackup,
  sanitizeBook,
  saveBook,
  withActiveChapter
} from '../bookStorage';
import {
  CHAPTER_STORAGE_KEY,
  createDefaultConfig,
  createEmptyDoc
} from '../chapterStorage';

describe('book storage', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('creates a book with one chapter', () => {
    const book = createEmptyBook();
    expect(book.chapters).toHaveLength(1);
    expect(book.activeChapterId).toBe(book.chapters[0].id);
  });

  it('keeps an edited chapter when it is written back into the book', () => {
    const book = createEmptyBook();
    const doc = { ...createEmptyDoc(), rawText: 'Hello chapter' };
    const config = { ...createDefaultConfig(), theme: 'nordic-minimal' as const };
    const next = withActiveChapter(book, doc, config);
    expect(activeChapterOf(next).doc.rawText).toBe('Hello chapter');
    expect(activeChapterOf(next).config.theme).toBe('nordic-minimal');
    // The original book is not changed.
    expect(activeChapterOf(book).doc.rawText).toBe('');
  });

  it('saves and loads a multi-chapter book', () => {
    const first = createChapter('First');
    const second = createChapter('Second', { ...createEmptyDoc(), rawText: 'Chapter two text' });
    const book = { name: 'My Textbook', chapters: [first, second], activeChapterId: second.id };
    saveBook(book);

    const loaded = loadSavedBook();
    expect(loaded.name).toBe('My Textbook');
    expect(loaded.chapters.map((c) => c.name)).toEqual(['First', 'Second']);
    expect(loaded.activeChapterId).toBe(second.id);
    expect(activeChapterOf(loaded).doc.rawText).toBe('Chapter two text');
  });

  it('migrates the old single-chapter save into a one-chapter book', () => {
    window.localStorage.setItem(
      CHAPTER_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        savedAt: 1,
        doc: { ...createEmptyDoc(), rawText: 'Legacy words' },
        config: { ...createDefaultConfig(), theme: 'mit-stem' }
      })
    );
    const book = loadSavedBook();
    expect(book.chapters).toHaveLength(1);
    expect(activeChapterOf(book).doc.rawText).toBe('Legacy words');
    expect(activeChapterOf(book).config.theme).toBe('mit-stem');
    expect(window.localStorage.getItem(BOOK_STORAGE_KEY)).toBeTruthy();
  });

  it('repairs a broken or empty book', () => {
    expect(sanitizeBook(null)).toBeNull();
    expect(sanitizeBook({ chapters: [] })).toBeNull();
    const fixed = sanitizeBook({
      name: '   ',
      chapters: [
        { id: 'a', name: '', doc: 'bad', config: 'bad' },
        { id: 'a', name: 'Second' }
      ],
      activeChapterId: 'missing'
    });
    expect(fixed).not.toBeNull();
    expect(fixed!.name).toBe('My Book');
    expect(fixed!.chapters).toHaveLength(2);
    expect(new Set(fixed!.chapters.map((c) => c.id)).size).toBe(2);
    expect(fixed!.chapters[0].name).toBe('Chapter 1');
    expect(fixed!.activeChapterId).toBe(fixed!.chapters[0].id);
  });

  it('round-trips a backup file and rejects other files', () => {
    const chapter = createChapter('Intro', { ...createEmptyDoc(), rawText: 'Backup text' });
    const book = { name: 'Backup Book', chapters: [chapter], activeChapterId: chapter.id };
    const text = bookToBackup(book);
    const opened = parseBookBackup(text);
    expect(opened).not.toBeNull();
    expect(opened!.name).toBe('Backup Book');
    expect(opened!.chapters[0].name).toBe('Intro');
    expect(opened!.chapters[0].doc.rawText).toBe('Backup text');
    expect(parseBookBackup('{"hello":1}')).toBeNull();
    expect(parseBookBackup('not json')).toBeNull();
    expect(parseBookBackup('{"app":"pixelhint-book","version":1,"book":{"chapters":[]}}')).toBeNull();
  });
});
