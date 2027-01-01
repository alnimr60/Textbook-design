import { bookToBackup, parseBookBackup, type BookState } from './bookStorage';

/**
 * Automatic backup copy kept on this device, in IndexedDB (made for large
 * files, so a full book with images fits). A copy is saved right before a
 * big change that replaces or deletes text. The user can restore it from
 * the Book panel.
 */
const DB_NAME = 'pixelhint-local-backup';
const DB_VERSION = 1;
const STORE_NAME = 'backups';
const BACKUP_KEY = 'latest';
const INFO_STORAGE_KEY = 'pixelhint:local-backup-info:v1';

export interface LocalBackupInfo {
  savedAt: string;
  name: string;
  chapters: number;
  /** Size of the backup text in characters. */
  bytes: number;
}

export interface LocalBackupRecord extends LocalBackupInfo {
  /** Full backup text, same format as a backup file. */
  text: string;
}

/** Builds the backup record without touching the browser stores. */
export function buildLocalBackupRecord(book: BookState, now: Date = new Date()): LocalBackupRecord {
  const text = bookToBackup(book);
  return {
    savedAt: now.toISOString(),
    name: book.name,
    chapters: book.chapters.length,
    bytes: text.length,
    text
  };
}

/** Reads a stored backup record back into a book. Returns null for broken data. */
export function restoreLocalBackupRecord(text: string): BookState | null {
  return parseBookBackup(text);
}

/** Last saved backup details from the small browser save, or null. */
export function loadLocalBackupInfo(): LocalBackupInfo | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(INFO_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const value = parsed as Partial<LocalBackupInfo>;
    if (typeof value.savedAt !== 'string') return null;
    return {
      savedAt: value.savedAt,
      name: typeof value.name === 'string' ? value.name : '',
      chapters: typeof value.chapters === 'number' ? value.chapters : 0,
      bytes: typeof value.bytes === 'number' ? value.bytes : 0
    };
  } catch {
    return null;
  }
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB is not available.'));
  }
  if (!dbPromise) {
    dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Could not open the backup store.'));
      request.onblocked = () => reject(new Error('The backup store is blocked.'));
    });
    dbPromise.catch(() => {
      dbPromise = null;
    });
  }
  return dbPromise;
}

/** Saves one automatic backup copy of the book. Returns its details, or null when it failed. */
export async function saveLocalBackup(book: BookState): Promise<LocalBackupInfo | null> {
  let record: LocalBackupRecord;
  try {
    record = buildLocalBackupRecord(book);
  } catch {
    return null;
  }
  const info: LocalBackupInfo = {
    savedAt: record.savedAt,
    name: record.name,
    chapters: record.chapters,
    bytes: record.bytes
  };
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record.text, BACKUP_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Could not save the backup copy.'));
      tx.onabort = () => reject(tx.error || new Error('Saving the backup copy stopped.'));
    });
  } catch {
    return null;
  }
  try {
    window.localStorage.setItem(INFO_STORAGE_KEY, JSON.stringify(info));
  } catch {
    // The details line is optional; the backup copy itself is saved.
  }
  return info;
}

/** Reads the automatic backup copy from this device. */
export async function readLocalBackup(): Promise<{ info: LocalBackupInfo; book: BookState } | null> {
  try {
    const db = await openDb();
    const text = await new Promise<string | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const request = tx.objectStore(STORE_NAME).get(BACKUP_KEY);
      request.onsuccess = () => resolve(typeof request.result === 'string' ? request.result : null);
      request.onerror = () => reject(request.error || new Error('Could not read the backup copy.'));
    });
    if (!text) return null;
    const book = restoreLocalBackupRecord(text);
    if (!book) return null;
    const info = loadLocalBackupInfo() || {
      savedAt: new Date(0).toISOString(),
      name: book.name,
      chapters: book.chapters.length,
      bytes: text.length
    };
    return { info, book };
  } catch {
    return null;
  }
}
