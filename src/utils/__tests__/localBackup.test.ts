// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildLocalBackupRecord,
  loadLocalBackupInfo,
  readLocalBackup,
  restoreLocalBackupRecord,
  saveLocalBackup
} from '../localBackup';
import {
  activeChapterOf,
  createChapter,
  parseBookBackup,
  type BookState
} from '../bookStorage';
import { createDefaultConfig, createEmptyDoc } from '../chapterStorage';

function sampleBook(text: string): BookState {
  const chapter = createChapter('Intro', { ...createEmptyDoc(), rawText: text }, createDefaultConfig());
  return { name: 'Safety Book', chapters: [chapter], activeChapterId: chapter.id };
}

describe('automatic local backup copy', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('builds a backup record in the same format as a backup file', () => {
    const book = sampleBook('Keep this text safe.');
    const record = buildLocalBackupRecord(book, new Date('2027-01-01T10:00:00.000Z'));
    expect(record.savedAt).toBe('2027-01-01T10:00:00.000Z');
    expect(record.name).toBe('Safety Book');
    expect(record.chapters).toBe(1);
    expect(record.bytes).toBe(record.text.length);
    expect(parseBookBackup(record.text)).not.toBeNull();

    const restored = restoreLocalBackupRecord(record.text);
    expect(restored).not.toBeNull();
    expect(activeChapterOf(restored!).doc.rawText).toBe('Keep this text safe.');
  });

  it('returns null for broken backup text', () => {
    expect(restoreLocalBackupRecord('not json')).toBeNull();
    expect(restoreLocalBackupRecord('{"app":"pixelhint-book","version":1,"book":{"chapters":[]}}')).toBeNull();
  });

  it('reports no backup when nothing was saved', () => {
    expect(loadLocalBackupInfo()).toBeNull();
  });

  it('reads the saved backup details from the browser save', () => {
    const info = {
      savedAt: '2027-01-01T10:00:00.000Z',
      name: 'Safety Book',
      chapters: 2,
      bytes: 1200
    };
    window.localStorage.setItem('pixelhint:local-backup-info:v1', JSON.stringify(info));
    expect(loadLocalBackupInfo()).toEqual(info);
  });

  it('fails safely when the browser has no backup store', async () => {
    // jsdom has no IndexedDB, like a browser in private mode.
    const book = sampleBook('Text');
    expect(await saveLocalBackup(book)).toBeNull();
    expect(await readLocalBackup()).toBeNull();
  });
});
