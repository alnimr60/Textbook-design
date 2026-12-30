import { ParsedBlock } from '../types';

/**
 * Images are kept out of the small browser save (localStorage) and stored in
 * IndexedDB, which is made for larger files. The saved book holds only a short
 * reference per image, such as `idb:img-abc-123`. The page code always works
 * with the real data URL from the in-memory cache.
 */
export const IMAGE_REF_PREFIX = 'idb:';
/** The browser save holds about 5 MB of text. Warn when it gets close. */
export const LOCAL_STORAGE_LIMIT_BYTES = 5 * 1024 * 1024;
export const LOCAL_STORAGE_WARN_RATIO = 0.8;

const DB_NAME = 'pixelhint-book-files';
const DB_VERSION = 1;
const STORE_NAME = 'images';

/** A data URL anywhere in a longer string (for example a Markdown image line). */
const DATA_URL_IN_TEXT =
  /data:image\/[a-zA-Z0-9.+-]+(?:;[a-zA-Z0-9=._+-]+)*,[^\s)"'<>]+/g;
const REF_IN_TEXT = /idb:([a-z0-9-]+)/g;

/** Runtime cache: asset id -> data URL. Filled at insert and at page load. */
const assetCache = new Map<string, string>();
/** True after the first load attempt from IndexedDB finishes. */
let imageStoreSettled = false;
/** Reverse cache: data URL -> asset id, so a repeated save does no work. */
const urlToId = new Map<string, string>();

type ErrorListener = (message: string) => void;
const errorListeners = new Set<ErrorListener>();

function notifyImageStoreError(message: string) {
  for (const listener of errorListeners) {
    try {
      listener(message);
    } catch {
      // A broken listener must not stop the save.
    }
  }
}

/** Calls the listener when the browser cannot store an image file. */
export function onImageStoreError(listener: ErrorListener): () => void {
  errorListeners.add(listener);
  return () => errorListeners.delete(listener);
}

function hashText(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

/** Stable id for an image data URL. Same picture gives the same id. */
export function assetIdForDataUrl(dataUrl: string): string {
  const known = urlToId.get(dataUrl);
  if (known) return known;
  const id = `img-${hashText(dataUrl)}-${dataUrl.length.toString(36)}`;
  urlToId.set(dataUrl, id);
  return id;
}

export function isImageRef(src?: string | null): boolean {
  return typeof src === 'string' && src.startsWith(IMAGE_REF_PREFIX);
}

export function refId(src?: string | null): string | null {
  return isImageRef(src) ? (src as string).slice(IMAGE_REF_PREFIX.length) : null;
}

/** Returns the real image data URL for a stored reference, or the value unchanged. */
export function resolveImageSrc(src?: string): string | undefined {
  if (src === undefined || src === null) return undefined;
  if (!isImageRef(src)) return src;
  return assetCache.get(refId(src) as string) || src;
}

/** Returns the cached data URL for an asset id, if it is loaded. */
export function getCachedImage(id: string): string | undefined {
  return assetCache.get(id);
}

/** Puts an image in the runtime cache under its asset id. */
export function cacheImage(dataUrl: string): string {
  const id = assetIdForDataUrl(dataUrl);
  if (!assetCache.has(id)) assetCache.set(id, dataUrl);
  return id;
}

/** True after the image store load attempt is done. */
export function isImageStoreSettled(): boolean {
  return imageStoreSettled;
}

/** Swaps the image URL of one block for its cached data URL, when it holds a reference. */
export function resolveBlockImages(block: ParsedBlock): ParsedBlock {
  if (!block.imageSrc || !isImageRef(block.imageSrc)) return block;
  const real = resolveImageSrc(block.imageSrc);
  if (real && real !== block.imageSrc) return { ...block, imageSrc: real };
  // A missing image after loading shows the note; before loading it shows nothing.
  return imageStoreSettled ? block : { ...block, imageSrc: '' };
}

function walkStrings<T>(value: T, change: (text: string) => string): T {
  if (typeof value === 'string') return change(value) as unknown as T;
  if (Array.isArray(value)) return value.map((item) => walkStrings(item, change)) as unknown as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      out[key] = walkStrings(item, change);
    }
    return out as T;
  }
  return value;
}

export interface ExtractedImages<T> {
  /** Same content as the input, with every image replaced by a short reference. */
  book: T;
  /** New image data to write to IndexedDB, keyed by asset id. */
  assets: Record<string, string>;
  /** All image asset ids the book refers to, in order. */
  imageIds: string[];
}

/** Removes all image data from a book (or any value) and returns it as references. */
export function extractBookImages<T>(book: T): ExtractedImages<T> {
  const assets: Record<string, string> = {};
  const ids: string[] = [];
  const idSet = new Set<string>();

  const note = (dataUrl: string): string => {
    const id = assetIdForDataUrl(dataUrl);
    if (!assetCache.has(id)) {
      assetCache.set(id, dataUrl);
      assets[id] = dataUrl;
    }
    if (!idSet.has(id)) {
      idSet.add(id);
      ids.push(id);
    }
    return `${IMAGE_REF_PREFIX}${id}`;
  };

  const change = (text: string): string => {
    if (text.startsWith('data:image/')) return note(text);
    if (!text.includes('data:image/')) {
      for (const match of text.matchAll(REF_IN_TEXT)) {
        const id = match[1];
        if (!idSet.has(id)) {
          idSet.add(id);
          ids.push(id);
        }
      }
      return text;
    }
    return text.replace(DATA_URL_IN_TEXT, (match) => note(match));
  };

  const stripped = walkStrings(book, change);
  return { book: stripped, assets, imageIds: ids };
}

/** Puts the real image data URLs back into a value that holds references. */
export function resolveBookImages<T>(value: T): T {
  return walkStrings(value, (text) => {
    if (isImageRef(text)) {
      const real = assetCache.get(refId(text) as string);
      return real || text;
    }
    if (!text.includes(IMAGE_REF_PREFIX)) return text;
    return text.replace(REF_IN_TEXT, (match, id: string) => assetCache.get(id) || match);
  });
}

/** All image asset ids a value refers to. */
export function collectImageRefs(value: unknown): string[] {
  const ids = new Set<string>();
  walkStrings(value, (text) => {
    if (!text.includes(IMAGE_REF_PREFIX)) return text;
    for (const match of text.matchAll(REF_IN_TEXT)) ids.add(match[1]);
    return text;
  });
  return [...ids];
}

/* ------------------------------------------------------------------ */
/* IndexedDB storage                                                   */
/* ------------------------------------------------------------------ */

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
      request.onerror = () => reject(request.error || new Error('Could not open the image store.'));
      request.onblocked = () => reject(new Error('The image store is blocked.'));
    });
    dbPromise.catch(() => {
      dbPromise = null;
    });
  }
  return dbPromise;
}

/** Writes image data to IndexedDB. Returns false when the browser refuses. */
export async function persistImages(assets: Record<string, string>): Promise<boolean> {
  const entries = Object.entries(assets);
  if (entries.length === 0) return true;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const [id, dataUrl] of entries) store.put(dataUrl, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Could not save the images.'));
      tx.onabort = () => reject(tx.error || new Error('Saving the images stopped.'));
    });
    return true;
  } catch {
    return false;
  }
}

/** Reads image data URLs by asset id. Missing ids are left out. */
export async function readImages(ids: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  if (ids.length === 0) return out;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      for (const id of ids) {
        const request = store.get(id);
        request.onsuccess = () => {
          if (typeof request.result === 'string') out[id] = request.result;
        };
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Could not read the images.'));
      tx.onabort = () => reject(tx.error || new Error('Reading the images stopped.'));
    });
  } catch {
    return out;
  }
  return out;
}

/** Deletes stored images that the book no longer uses. */
export async function pruneImages(keepIds: string[]): Promise<void> {
  try {
    const db = await openDb();
    const keep = new Set(keepIds);
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const request = store.openKeyCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        if (typeof cursor.key === 'string' && !keep.has(cursor.key)) store.delete(cursor.key);
        cursor.continue();
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Could not clean the image store.'));
      tx.onabort = () => reject(tx.error || new Error('Cleaning the image store stopped.'));
    });
  } catch {
    // Cleaning is optional; the book still works.
  }
}

/**
 * Loads the images a saved book refers to from IndexedDB into the cache.
 * Returns true when at least one image became available.
 */
export async function hydrateImagesFromBook(value: unknown): Promise<boolean> {
  const ids = collectImageRefs(value);
  const missing = ids.filter((id) => !assetCache.has(id));
  if (missing.length === 0) {
    imageStoreSettled = true;
    return false;
  }
  const found = await readImages(missing);
  imageStoreSettled = true;
  let changed = false;
  for (const [id, dataUrl] of Object.entries(found)) {
    if (!assetCache.has(id)) {
      assetCache.set(id, dataUrl);
      changed = true;
    }
  }
  return changed;
}

/** Saves new images and removes images the book no longer uses. Reports failures. */
export function storeBookImages(assets: Record<string, string>, imageIds: string[]): void {
  const run = async () => {
    if (Object.keys(assets).length > 0) {
      const ok = await persistImages(assets);
      if (!ok) {
        notifyImageStoreError('Images could not be saved in this browser.');
        return;
      }
    }
    await pruneImages(imageIds);
  };
  void run().catch(() => {
    notifyImageStoreError('Images could not be saved in this browser.');
  });
}

/** Text size (in saved characters) of a JSON string. */
export function savedTextBytes(json: string): number {
  return json.length;
}

/** Clears the runtime caches. Used by tests. */
export function resetImageCacheForTests(): void {
  assetCache.clear();
  urlToId.clear();
  errorListeners.clear();
  imageStoreSettled = false;
  dbPromise = null;
}
