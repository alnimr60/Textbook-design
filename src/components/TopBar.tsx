import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  Download,
  FilePlus2,
  FileText,
  Loader2,
  Menu,
  MoreHorizontal,
  Palette,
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
  designVisible: boolean;
  onToggleDesign: () => void;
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

const menuItem =
  'w-full flex items-center gap-2.5 px-3 py-2 text-left text-xs font-semibold text-neutral-700 hover:bg-neutral-50 hover:text-neutral-950 cursor-pointer';

const menuLabel =
  'px-3 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-neutral-400';

export const TopBar: React.FC<TopBarProps> = ({
  title,
  outlineVisible,
  onToggleOutline,
  designVisible,
  onToggleDesign,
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
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!moreOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(event.target as Node)) {
        setMoreOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMoreOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [moreOpen]);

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

        <button
          type="button"
          onClick={onToggleDesign}
          title={designVisible ? 'Hide design panel' : 'Show design panel'}
          aria-label={designVisible ? 'Hide design panel' : 'Show design panel'}
          aria-pressed={designVisible}
          data-testid="toggle-design-panel"
          className={`${iconButton} ${designVisible ? 'bg-neutral-100 text-neutral-900' : ''}`}
        >
          <Palette className="w-4 h-4" />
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

        <div className="relative" ref={moreRef}>
          <button
            type="button"
            onClick={() => setMoreOpen((prev) => !prev)}
            aria-expanded={moreOpen}
            aria-haspopup="menu"
            aria-label="More actions"
            title="More actions"
            data-testid="more-menu-button"
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-semibold text-neutral-600 hover:text-neutral-950 hover:bg-neutral-100 cursor-pointer transition-colors"
          >
            <MoreHorizontal className="w-4 h-4" />
            <span>More</span>
            <ChevronDown className="w-3 h-3 opacity-60" />
          </button>
          {moreOpen && (
            <div
              role="menu"
              aria-label="More actions"
              data-testid="more-menu"
              className="absolute right-0 top-full mt-1.5 w-80 max-h-[min(70vh,540px)] overflow-y-auto overscroll-contain rounded-xl bg-white border border-neutral-200 shadow-2xl py-1.5 z-50"
            >
              <div className={menuLabel}>Start from a template</div>
              {DOCUMENT_TEMPLATES.map((template) => (
                <button
                  key={template.id}
                  type="button"
                  role="menuitem"
                  data-testid={`template-${template.id}`}
                  onClick={() => {
                    onLoadTemplate(template.id);
                    setMoreOpen(false);
                  }}
                  className="w-full text-left px-3 py-2 hover:bg-neutral-50 cursor-pointer block"
                >
                  <span className="flex items-center gap-2 text-xs font-semibold text-neutral-900">
                    <FileText className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                    <span className="truncate">{template.name}</span>
                  </span>
                  <span className="block text-[11px] text-neutral-400 truncate mt-0.5 pl-5">
                    {template.tagline}
                  </span>
                </button>
              ))}

              <div className="border-t border-neutral-100 mt-1.5 pt-1" />
              <div className={menuLabel}>Load an example chapter</div>
              {SAMPLE_CHAPTERS.map((sample) => (
                <button
                  key={sample.id}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onLoadSample(sample.id);
                    setMoreOpen(false);
                  }}
                  className="w-full text-left px-3 py-2 hover:bg-neutral-50 cursor-pointer block"
                >
                  <span className="flex items-center gap-2 text-xs font-semibold text-neutral-900">
                    <BookOpen className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                    <span className="truncate">{sample.name}</span>
                  </span>
                  <span className="block text-[11px] text-neutral-400 truncate mt-0.5 pl-5">
                    {sample.field}
                  </span>
                </button>
              ))}
              <p className="px-3 pt-1 pb-1 text-[11px] text-neutral-400 leading-snug">
                Loading a template or example replaces the current chapter. Undo brings it back.
              </p>

              <div className="border-t border-neutral-100 mt-1.5 pt-1" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMoreOpen(false);
                  onSmartQuotes();
                }}
                className={menuItem}
              >
                <Sparkles className="w-3.5 h-3.5 text-neutral-400" />
                <span>Smart quotes</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMoreOpen(false);
                  onImportClick();
                }}
                disabled={isImporting}
                className={`${menuItem} disabled:opacity-50 disabled:cursor-not-allowed`}
              >
                {isImporting ? (
                  <Loader2 className="w-3.5 h-3.5 text-neutral-400 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5 text-neutral-400" />
                )}
                <span>{isImporting ? 'Importing…' : 'Import file'}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMoreOpen(false);
                  onNewDocument();
                }}
                className={menuItem}
              >
                <FilePlus2 className="w-3.5 h-3.5 text-neutral-400" />
                <span>New document</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMoreOpen(false);
                  onExportEpub();
                }}
                disabled={isExporting}
                className={`${menuItem} disabled:opacity-50 disabled:cursor-not-allowed`}
              >
                <BookOpen className="w-3.5 h-3.5 text-neutral-400" />
                <span>Export EPUB</span>
              </button>
            </div>
          )}
        </div>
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
