import {
  CHAPTER_STORAGE_KEY,
  createDefaultConfig,
  createEmptyDoc,
  loadSavedChapter,
  sanitizeConfig,
  sanitizeDoc,
  type ChapterDocState
} from './chapterStorage';
import { TextbookConfig } from '../types';
import {
  collectImageRefs,
  extractBookImages,
  getCachedImage,
  resolveBookImages,
  storeBookImages
} from './imageStore';

/** One chapter of the book: its text edits plus its design. */
export interface BookChapter {
  id: string;
  name: string;
  doc: ChapterDocState;
  config: TextbookConfig;
}

/** A book: a name, an ordered list of chapters and the active chapter. */
export interface BookState {
  name: string;
  chapters: BookChapter[];
  activeChapterId: string;
}

export const BOOK_STORAGE_KEY = 'pixelhint:book:v1';
export const BOOK_BACKUP_APP = 'pixelhint-book';
export const BOOK_BACKUP_VERSION = 1;
export const DEFAULT_BOOK_NAME = 'My Book';

/** What the last browser save did, for the save meter and the full-save warning. */
export interface SaveBookInfo {
  /** Size of the saved book text, in characters (the browser save holds about 5 million). */
  textBytes: number;
  /** Total size of the image data the book refers to, in characters. */
  imageBytes: number;
  /** Number of images in the book. */
  imageCount: number;
  /** True when the browser refused the save because the save is full. */
  quotaExceeded: boolean;
  /** True when the book text was written to the browser save. */
  ok: boolean;
}

function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; code?: number };
  return (
    e.name === 'QuotaExceededError' ||
    e.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    e.code === 22 ||
    e.code === 1014
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function newChapterId(): string {
  return `ch-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function createChapter(
  name: string,
  doc: ChapterDocState = createEmptyDoc(),
  config: TextbookConfig = createDefaultConfig()
): BookChapter {
  return { id: newChapterId(), name: name.trim() || 'Untitled chapter', doc, config };
}

export function createEmptyBook(): BookState {
  const chapter = createChapter('Chapter 1');
  return { name: DEFAULT_BOOK_NAME, chapters: [chapter], activeChapterId: chapter.id };
}

/** Keeps the active chapter valid and every chapter's fields clean. */
export function sanitizeBook(input: unknown): BookState | null {
  if (!isRecord(input)) return null;
  const rawChapters = Array.isArray(input.chapters) ? input.chapters : [];
  const seen = new Set<string>();
  const chapters: BookChapter[] = [];
  for (const raw of rawChapters) {
    if (!isRecord(raw)) continue;
    const rawId = typeof raw.id === 'string' && raw.id ? raw.id : newChapterId();
    const id = seen.has(rawId) ? newChapterId() : rawId;
    seen.add(id);
    chapters.push({
      id,
      name:
        typeof raw.name === 'string' && raw.name.trim()
          ? raw.name.trim()
          : `Chapter ${chapters.length + 1}`,
      doc: sanitizeDoc(raw.doc),
      config: sanitizeConfig(raw.config)
    });
  }
  if (chapters.length === 0) return null;
  const wantedActive = typeof input.activeChapterId === 'string' ? input.activeChapterId : '';
  const activeChapterId = chapters.some((c) => c.id === wantedActive) ? wantedActive : chapters[0].id;
  const name = typeof input.name === 'string' && input.name.trim() ? input.name.trim() : DEFAULT_BOOK_NAME;
  return { name, chapters, activeChapterId };
}

/**
 * Loads the saved book. On first run after the book feature, the old
 * single-chapter save becomes a one-chapter book.
 */
export function loadSavedBook(): BookState {
  if (typeof window === 'undefined') return createEmptyBook();
  try {
    const raw = window.localStorage.getItem(BOOK_STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      const book = sanitizeBook(parsed);
      if (book) return resolveBookImages(book);
    }
    const legacy = loadSavedChapter();
    if (legacy) {
      const chapter = createChapter('Chapter 1', legacy.doc, legacy.config);
      const book: BookState = {
        name: DEFAULT_BOOK_NAME,
        chapters: [chapter],
        activeChapterId: chapter.id
      };
      saveBook(book);
      return book;
    }
  } catch {
    // Broken storage falls back to a fresh book; the app still works in memory.
  }
  return createEmptyBook();
}

/**
 * Saves the book text in the browser save and the image data in IndexedDB.
 * Returns what happened, so the page can show the save meter and a warning.
 */
export function saveBook(book: BookState): SaveBookInfo {
  const { book: stripped, assets, imageIds } = extractBookImages(book);
  let json = '';
  try {
    json = JSON.stringify(stripped);
  } catch {
    json = '';
  }
  const imageBytes = imageIds.reduce((total, id) => total + (getCachedImage(id)?.length || 0), 0);
  const info: SaveBookInfo = {
    textBytes: json.length,
    imageBytes,
    imageCount: imageIds.length,
    quotaExceeded: false,
    ok: false
  };
  if (typeof window === 'undefined') return info;
  try {
    window.localStorage.setItem(BOOK_STORAGE_KEY, json);
    info.ok = true;
  } catch (err) {
    // Storage can be unavailable (private mode) or full; the app still works in memory.
    info.quotaExceeded = isQuotaError(err);
  }
  const hasAssets = Object.keys(assets).length > 0;
  const hasRefs = collectImageRefs(stripped).length > 0;
  if (hasAssets || hasRefs) storeBookImages(assets, imageIds);
  return info;
}

/** Writes the current chapter edits back into the book copy. */
export function withActiveChapter(
  book: BookState,
  doc: ChapterDocState,
  config: TextbookConfig
): BookState {
  return {
    ...book,
    chapters: book.chapters.map((chapter) =>
      chapter.id === book.activeChapterId ? { ...chapter, doc, config } : chapter
    )
  };
}

export function activeChapterOf(book: BookState): BookChapter {
  return book.chapters.find((c) => c.id === book.activeChapterId) || book.chapters[0];
}

/** Full backup file content: book name, chapters and designs. */
export function bookToBackup(book: BookState): string {
  return JSON.stringify(
    {
      app: BOOK_BACKUP_APP,
      version: BOOK_BACKUP_VERSION,
      savedAt: new Date().toISOString(),
      // The backup file keeps the real image data, so it works on any computer.
      book: resolveBookImages(book)
    },
    null,
    2
  );
}

/** Reads a backup file. Returns null for files that are not PixelHint backups. */
export function parseBookBackup(text: string): BookState | null {
  try {
    const parsed: unknown = JSON.parse(text);
    if (!isRecord(parsed)) return null;
    if (parsed.app !== BOOK_BACKUP_APP) return null;
    return sanitizeBook(parsed.book);
  } catch {
    return null;
  }
}

/** True when the old single-chapter save exists (used by tests). */
export function hasLegacyChapterSave(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(window.localStorage.getItem(CHAPTER_STORAGE_KEY));
  } catch {
    return false;
  }
}
