import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  Download,
  FilePlus2,
  FileText,
  Loader2,
  Menu,
  Redo2,
  Search,
  Sparkles,
  Undo2,
  Upload
} from 'lucide-react';
import { SAMPLE_CHAPTERS } from '../utils/sampleChapters';
import { DOCUMENT_TEMPLATES } from '../utils/documentTemplates';

export interface ExportProgressInfo {
  current: number;
  total: number;
  message?: string;
}

export interface TopBarProps {
  title: string;
  outlineVisible: boolean;
  onToggleOutline: () => void;
  onOpenDrawer: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onLoadSample: (sampleId: string) => void;
  onLoadTemplate: (templateId: string) => void;
  onImportClick: () => void;
  onNewDocument: () => void;
  onExportPdf: () => void;
  onExportEpub: () => void;
  onSmartQuotes: () => void;
  isExporting: boolean;
  exportProgress: ExportProgressInfo | null;
  isImporting: boolean;
  /** Find and replace button state (desktop). */
  searchOpen?: boolean;
  onToggleSearch?: () => void;
  /** Search bar shown under the top bar. */
  searchBar?: React.ReactNode;
}

const iconButton =
  'inline-flex items-center justify-center w-9 h-9 rounded-lg text-neutral-500 hover:text-neutral-950 hover:bg-neutral-100 disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-neutral-500 disabled:cursor-not-allowed cursor-pointer transition-colors';

export const TopBar: React.FC<TopBarProps> = ({
  title,
  outlineVisible,
  onToggleOutline,
  onOpenDrawer,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onLoadSample,
  onLoadTemplate,
  onImportClick,
  onNewDocument,
  onExportPdf,
  onExportEpub,
  onSmartQuotes,
  isExporting,
  exportProgress,
  isImporting,
  searchOpen = false,
  onToggleSearch,
  searchBar
}) => {
  const [examplesOpen, setExamplesOpen] = useState(false);
  const examplesRef = useRef<HTMLDivElement>(null);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const templatesRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!examplesOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (examplesRef.current && !examplesRef.current.contains(event.target as Node)) {
        setExamplesOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setExamplesOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [examplesOpen]);

  useEffect(() => {
    if (!templatesOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (templatesRef.current && !templatesRef.current.contains(event.target as Node)) {
        setTemplatesOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setTemplatesOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [templatesOpen]);

  const exportLabel = isExporting
    ? exportProgress && exportProgress.total > 1
      ? `Exporting ${Math.min(exportProgress.current + 1, exportProgress.total)}/${exportProgress.total}`
      : 'Exporting…'
    : 'Export PDF';

  return (
    <header
      className="shrink-0 bg-white border-b border-neutral-200/90 no-print z-30"
      style={{ paddingTop: 'env(safe-area-inset-top)' }}
    >
      {/* Desktop top bar */}
      <div className="hidden lg:flex items-center gap-3 h-14 px-4">
        <div className="flex items-center gap-2.5 pr-4 border-r border-neutral-200">
          <span className="w-7 h-7 rounded-lg bg-neutral-900 text-white flex items-center justify-center shadow-xs">
            <BookOpen className="w-4 h-4" />
          </span>
          <span className="font-serif font-bold text-[18px] tracking-tight text-neutral-950">
            PixelHint
          </span>
        </div>

        <button
          type="button"
          onClick={onToggleOutline}
          title={outlineVisible ? 'Hide outline' : 'Show outline'}
          aria-label={outlineVisible ? 'Hide outline' : 'Show outline'}
          aria-pressed={outlineVisible}
          className={`${iconButton} ${outlineVisible ? 'bg-neutral-100 text-neutral-900' : ''}`}
        >
          <Menu className="w-4 h-4" />
        </button>

        <div
          className="min-w-0 flex-1 text-sm font-semibold text-neutral-700 truncate"
          title={title}
          data-testid="topbar-title"
        >
          {title || 'Untitled chapter'}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
            className={iconButton}
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo (Ctrl+Shift+Z)"
            aria-label="Redo"
            className={iconButton}
          >
            <Redo2 className="w-4 h-4" />
          </button>
        </div>

        <div className="w-px h-6 bg-neutral-200 mx-1" />

        {onToggleSearch && (
          <button
            type="button"
            onClick={onToggleSearch}
            title="Find and replace text"
            aria-label="Find and replace"
            aria-pressed={searchOpen}
            className={`${iconButton} ${searchOpen ? 'bg-neutral-100 text-neutral-900' : ''}`}
          >
            <Search className="w-4 h-4" />
          </button>
        )}

        <div className="relative" ref={templatesRef}>
          <button
            type="button"
            onClick={() => setTemplatesOpen((prev) => !prev)}
            aria-expanded={templatesOpen}
            aria-haspopup="menu"
            title="Start from a ready-made document"
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-semibold text-neutral-600 hover:text-neutral-950 hover:bg-neutral-100 cursor-pointer transition-colors"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Templates</span>
            <ChevronDown className="w-3 h-3 opacity-60" />
          </button>
          {templatesOpen && (
            <div
              role="menu"
              aria-label="Document templates"
              className="absolute left-0 top-full mt-1.5 w-80 rounded-xl bg-white border border-neutral-200 shadow-2xl py-1.5 z-50"
            >
              <div className="px-3 pt-1 pb-1.5 text-[9px] font-bold uppercase tracking-wider text-neutral-400">
                Start from a template
              </div>
              {DOCUMENT_TEMPLATES.map((template) => (
                <button
                  key={template.id}
                  type="button"
                  role="menuitem"
                  data-testid={`template-${template.id}`}
                  onClick={() => {
                    onLoadTemplate(template.id);
                    setTemplatesOpen(false);
                  }}
                  className="w-full text-left px-3 py-2 hover:bg-neutral-50 cursor-pointer block"
                >
                  <span className="block text-xs font-semibold text-neutral-900 truncate">
                    {template.name}
                  </span>
                  <span className="block text-[10px] text-neutral-400 truncate mt-0.5">
                    {template.tagline}
                  </span>
                </button>
              ))}
              <div className="border-t border-neutral-100 mt-1.5 pt-1.5 px-3 pb-1">
                <p className="text-[10px] text-neutral-400 leading-snug">
                  Loading a template replaces the current chapter. Undo brings it back.
                </p>
              </div>
            </div>
          )}
        </div>

        <div className="relative" ref={examplesRef}>
          <button
            type="button"
            onClick={() => setExamplesOpen((prev) => !prev)}
            aria-expanded={examplesOpen}
            aria-haspopup="menu"
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-semibold text-neutral-600 hover:text-neutral-950 hover:bg-neutral-100 cursor-pointer transition-colors"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Examples</span>
            <ChevronDown className="w-3 h-3 opacity-60" />
          </button>
          {examplesOpen && (
            <div
              role="menu"
              className="absolute right-0 top-full mt-1.5 w-72 rounded-xl bg-white border border-neutral-200 shadow-2xl py-1.5 z-50"
            >
              <div className="px-3 pt-1 pb-1.5 text-[9px] font-bold uppercase tracking-wider text-neutral-400">
                Load an example chapter
              </div>
              {SAMPLE_CHAPTERS.map((sample) => (
                <button
                  key={sample.id}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onLoadSample(sample.id);
                    setExamplesOpen(false);
                  }}
                  className="w-full text-left px-3 py-2 hover:bg-neutral-50 cursor-pointer block"
                >
                  <span className="block text-xs font-semibold text-neutral-900 truncate">
                    {sample.name}
                  </span>
                  <span className="block text-[10px] text-neutral-400 truncate mt-0.5">
                    {sample.field}
                  </span>
                </button>
              ))}
              <div className="border-t border-neutral-100 mt-1.5 pt-1.5 px-3 pb-1">
                <p className="text-[10px] text-neutral-400 leading-snug">
                  Loading an example replaces the current chapter. Undo brings it back.
                </p>
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onSmartQuotes}
          title="Change straight quotes to curly quotes, ... to …, and -- to dashes"
          className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-semibold text-neutral-600 hover:text-neutral-950 hover:bg-neutral-100 cursor-pointer transition-colors"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Smart quotes</span>
        </button>

        <button
          type="button"
          onClick={onImportClick}
          disabled={isImporting}
          title="Import a .docx, .md or .txt file"
          className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-semibold text-neutral-600 hover:text-neutral-950 hover:bg-neutral-100 disabled:opacity-50 cursor-pointer transition-colors"
        >
          {isImporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
          <span>{isImporting ? 'Importing…' : 'Import'}</span>
        </button>

        <button
          type="button"
          onClick={onNewDocument}
          title="Start a new empty document"
          className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-semibold text-neutral-600 hover:text-neutral-950 hover:bg-neutral-100 cursor-pointer transition-colors"
        >
          <FilePlus2 className="w-3.5 h-3.5" />
          <span>New</span>
        </button>

        <button
          type="button"
          onClick={onExportPdf}
          disabled={isExporting}
          title={exportProgress?.message || 'Export a vector PDF'}
          className="inline-flex items-center gap-1.5 h-9 px-4 ml-1 rounded-lg bg-neutral-900 text-white text-xs font-bold hover:bg-neutral-800 disabled:opacity-60 disabled:cursor-wait cursor-pointer shadow-xs transition-colors"
        >
          {isExporting ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Download className="w-3.5 h-3.5" />
          )}
          <span>{exportLabel}</span>
        </button>

        <button
          type="button"
          onClick={onExportEpub}
          disabled={isExporting}
          title="Export a reflowable EPUB e-book"
          className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-neutral-200 text-xs font-semibold text-neutral-700 hover:text-neutral-950 hover:bg-neutral-50 disabled:opacity-50 cursor-pointer transition-colors"
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>EPUB</span>
        </button>
      </div>

      {/* Phone top bar */}
      <div className="lg:hidden flex items-center gap-1 h-14 px-2">
        <button
          type="button"
          onClick={onOpenDrawer}
          title="Outline and document menu"
          aria-label="Outline and document menu"
          className={`${iconButton} w-11 h-11 shrink-0`}
        >
          <Menu className="w-5 h-5" />
        </button>

        <div
          className="flex-1 min-w-0 px-1 text-sm font-semibold text-neutral-900 truncate"
          title={title}
        >
          {title || 'Untitled chapter'}
        </div>

        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          title="Undo"
          aria-label="Undo"
          className={`${iconButton} w-10 h-11 shrink-0`}
        >
          <Undo2 className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={onRedo}
          disabled={!canRedo}
          title="Redo"
          aria-label="Redo"
          className={`${iconButton} w-10 h-11 shrink-0`}
        >
          <Redo2 className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={onExportPdf}
          disabled={isExporting}
          title={exportProgress?.message || 'Export a vector PDF'}
          className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 ml-0.5 rounded-lg bg-neutral-900 text-white text-xs font-bold hover:bg-neutral-800 disabled:opacity-60 cursor-pointer shrink-0"
        >
          {isExporting ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Download className="w-4 h-4" />
          )}
          <span>PDF</span>
        </button>
      </div>

      {searchBar && <div className="border-t border-neutral-100">{searchBar}</div>}
    </header>
  );
};
