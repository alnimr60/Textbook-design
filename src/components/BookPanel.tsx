import React, { useState } from 'react';
import {
  BookOpen,
  Download,
  FileDown,
  FolderOpen,
  Pencil,
  Plus,
  Trash2,
  Check,
  X
} from 'lucide-react';

export interface BookPanelChapter {
  id: string;
  name: string;
  isActive: boolean;
}

interface BookPanelProps {
  bookName: string;
  chapters: BookPanelChapter[];
  isExporting: boolean;
  onRenameBook: (name: string) => void;
  onSelectChapter: (id: string) => void;
  onAddChapter: () => void;
  onRenameChapter: (id: string, name: string) => void;
  onDeleteChapter: (id: string) => void;
  onSaveBackup: () => void;
  onOpenBackup: () => void;
  onExportBookPdf: () => void;
}

/**
 * Sidebar block: book name, chapter list and whole-book actions.
 * Shown above the outline on desktop and at the top of the phone drawer.
 */
export const BookPanel: React.FC<BookPanelProps> = ({
  bookName,
  chapters,
  isExporting,
  onRenameBook,
  onSelectChapter,
  onAddChapter,
  onRenameChapter,
  onDeleteChapter,
  onSaveBackup,
  onOpenBackup,
  onExportBookPdf
}) => {
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [chapterDraft, setChapterDraft] = useState('');

  const commitBookName = () => {
    if (nameDraft === null) return;
    const clean = nameDraft.trim();
    if (clean && clean !== bookName) onRenameBook(clean);
    setNameDraft(null);
  };

  const startChapterRename = (id: string, name: string) => {
    setEditingId(id);
    setChapterDraft(name);
  };

  const commitChapterRename = (id: string) => {
    const clean = chapterDraft.trim();
    if (clean) onRenameChapter(id, clean);
    setEditingId(null);
  };

  return (
    <section
      className="border-b border-neutral-100 px-3 py-3 space-y-2"
      aria-label="Book chapters"
      data-testid="book-panel"
    >
      <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-neutral-400">
        <BookOpen className="w-3.5 h-3.5" />
        <span>Book</span>
      </div>

      {/* Book name */}
      {nameDraft !== null ? (
        <div className="flex items-center gap-1">
          <input
            autoFocus
            value={nameDraft}
            onChange={(e) => setNameDraft(e.target.value)}
            onBlur={commitBookName}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitBookName();
              if (e.key === 'Escape') setNameDraft(null);
            }}
            aria-label="Book name"
            className="min-w-0 flex-1 h-8 px-2 rounded-lg border border-neutral-300 text-xs font-semibold text-neutral-900 outline-none focus:border-neutral-500"
          />
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setNameDraft(bookName)}
          title="Change the book name"
          className="group w-full flex items-center justify-between gap-1 text-left rounded-lg px-2 py-1 hover:bg-neutral-50 cursor-pointer"
        >
          <span className="min-w-0 truncate text-xs font-bold text-neutral-900">{bookName}</span>
          <Pencil className="w-3 h-3 text-neutral-400 group-hover:text-neutral-700 shrink-0" />
        </button>
      )}

      {/* Chapter list */}
      <ul className="space-y-0.5 max-h-44 overflow-y-auto overscroll-contain" aria-label="Chapters">
        {chapters.map((chapter, index) => {
          const editing = editingId === chapter.id;
          return (
            <li key={chapter.id}>
              {editing ? (
                <div className="flex items-center gap-1">
                  <input
                    autoFocus
                    value={chapterDraft}
                    onChange={(e) => setChapterDraft(e.target.value)}
                    onBlur={() => commitChapterRename(chapter.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitChapterRename(chapter.id);
                      if (e.key === 'Escape') setEditingId(null);
                    }}
                    aria-label="Chapter name"
                    className="min-w-0 flex-1 h-8 px-2 rounded-lg border border-neutral-300 text-xs text-neutral-900 outline-none focus:border-neutral-500"
                  />
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => commitChapterRename(chapter.id)}
                    aria-label="Save chapter name"
                    className="w-7 h-7 inline-flex items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setEditingId(null)}
                    aria-label="Cancel chapter rename"
                    className="w-7 h-7 inline-flex items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <div
                  className={`flex items-center gap-1 rounded-lg pr-1 ${
                    chapter.isActive ? 'bg-neutral-100' : 'hover:bg-neutral-50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectChapter(chapter.id)}
                    aria-current={chapter.isActive ? 'true' : undefined}
                    title={chapter.name}
                    className={`min-w-0 flex-1 flex items-center gap-1.5 text-left px-2 py-1.5 rounded-lg cursor-pointer ${
                      chapter.isActive
                        ? 'text-neutral-950 font-bold'
                        : 'text-neutral-600 hover:text-neutral-950'
                    }`}
                  >
                    <span className="w-4 shrink-0 text-[10px] tabular-nums text-neutral-400">
                      {index + 1}
                    </span>
                    <span className="min-w-0 truncate text-xs">{chapter.name}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => startChapterRename(chapter.id, chapter.name)}
                    aria-label={`Rename ${chapter.name}`}
                    title="Rename chapter"
                    className="w-6 h-6 inline-flex items-center justify-center rounded text-neutral-400 hover:text-neutral-800 hover:bg-neutral-200/60 cursor-pointer shrink-0"
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteChapter(chapter.id)}
                    disabled={chapters.length <= 1}
                    aria-label={`Delete ${chapter.name}`}
                    title={
                      chapters.length <= 1 ? 'A book needs at least one chapter' : 'Delete chapter'
                    }
                    className="w-6 h-6 inline-flex items-center justify-center rounded text-neutral-400 hover:text-red-700 hover:bg-red-50 disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-neutral-400 disabled:cursor-not-allowed cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <button
        type="button"
        onClick={onAddChapter}
        data-testid="add-chapter"
        className="w-full h-8 inline-flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-neutral-300 text-xs font-semibold text-neutral-600 hover:text-neutral-950 hover:border-neutral-500 cursor-pointer transition-colors"
      >
        <Plus className="w-3.5 h-3.5" />
        <span>Add chapter</span>
      </button>

      <div className="grid grid-cols-1 gap-1.5 pt-0.5">
        <button
          type="button"
          onClick={onExportBookPdf}
          disabled={isExporting}
          data-testid="export-book-pdf"
          title="Export all chapters as one PDF, in order"
          className="h-8 inline-flex items-center justify-center gap-1.5 rounded-lg bg-neutral-900 text-white text-xs font-bold hover:bg-neutral-800 disabled:opacity-60 disabled:cursor-wait cursor-pointer transition-colors"
        >
          <FileDown className="w-3.5 h-3.5" />
          <span>{isExporting ? 'Exporting…' : 'Export book PDF'}</span>
        </button>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onSaveBackup}
            data-testid="save-book-backup"
            title="Save the whole book to a backup file"
            className="h-8 inline-flex items-center justify-center gap-1 rounded-lg border border-neutral-200 bg-white text-[11px] font-semibold text-neutral-700 hover:text-neutral-950 hover:border-neutral-400 cursor-pointer transition-colors"
          >
            <Download className="w-3 h-3" />
            <span>Save backup</span>
          </button>
          <button
            type="button"
            onClick={onOpenBackup}
            data-testid="open-book-backup"
            title="Open a saved book backup file"
            className="h-8 inline-flex items-center justify-center gap-1 rounded-lg border border-neutral-200 bg-white text-[11px] font-semibold text-neutral-700 hover:text-neutral-950 hover:border-neutral-400 cursor-pointer transition-colors"
          >
            <FolderOpen className="w-3 h-3" />
            <span>Open backup</span>
          </button>
        </div>
      </div>
    </section>
  );
};
