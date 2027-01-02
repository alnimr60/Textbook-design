import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Camera, ImagePlus, ListTree, Plus, SlidersHorizontal, X } from 'lucide-react';
import {
  BlockTypeChoice,
  ChapterMetadata,
  ParsedBlock,
  PasteHint,
  TextbookConfig
} from './types';
import { SAMPLE_CHAPTERS } from './utils/sampleChapters';
import { DOCUMENT_TEMPLATES } from './utils/documentTemplates';
import { parseTextbookChapter } from './utils/textbookParser';
import { analyzeStructure } from './utils/structureAnalyzer';
import { applyBlockOverrides, applyBlockTypeChoice } from './utils/blockKeys';
import { applyBlockEdits, mergeBlockEdit } from './utils/blockEdits';
import { buildBoxMenu, resolveCalloutConfig } from './utils/calloutRules';
import { applyQuickSet, markActiveQuickSet } from './utils/quickSets';
import { resolveDocumentStyle } from './utils/styleTokens';
import { prepareMarkdownForImport } from './utils/markdownImport';
import { buildImportReport, type ImportReport, type ImportReviewItem } from './utils/importReport';
import { ImportReportModal } from './components/ImportReportModal';
import { FindReplaceBar } from './components/FindReplaceBar';
import type { FindMatch } from './utils/findReplace';
import { imageAltFromFileName, imageFileToDataUrl, isImageFile } from './utils/imageInsert';
import { clampZoom, ZOOM_MAX, ZOOM_MIN } from './utils/zoom';
import {
  hydrateImagesFromBook,
  LOCAL_STORAGE_LIMIT_BYTES,
  LOCAL_STORAGE_WARN_RATIO,
  onImageStoreError,
  resolveBlockImages
} from './utils/imageStore';
import { applyBlockOrder, moveBlockOrder, moveBlockStep } from './utils/blockOrder';
import { getPageDimensionsMm } from './utils/pageSizes';
import { loadFontsForElement } from './utils/fonts';
import { openPrintableVectorWindow, preopenPrintWindow } from './utils/exportLayer';
import { buildOutline, type OutlineEntry } from './utils/outline';
import type {
  PdfExportProgress,
  PdfExportResult,
  PdfExportImageFormat
} from './utils/pdfExport';
import { applySmartTypographyToDoc } from './utils/smartTypography';
import {
  countBlocksWords,
  dayKey,
  loadHabitState,
  recordDayCount,
  saveHabitState,
  writingSummary,
  type WritingHabitState
} from './utils/writingStats';
import {
  createDefaultConfig,
  createEmptyDoc,
  importManualMetadata,
  sanitizeConfig,
  type ChapterDocState
} from './utils/chapterStorage';
import {
  activeChapterOf,
  bookToBackup,
  createChapter,
  loadSavedBook,
  parseBookBackup,
  saveBook,
  withActiveChapter,
  type BookChapter,
  type BookState,
  type SaveBookInfo
} from './utils/bookStorage';
import { useHistory } from './hooks/useHistory';
import { useMediaQuery } from './hooks/useMediaQuery';
import { setExportProgress } from './utils/exportProgressStore';
import {
  loadLocalBackupInfo,
  readLocalBackup,
  saveLocalBackup,
  type LocalBackupInfo
} from './utils/localBackup';
import { shouldBlockEdgeTouch, type ScrollState } from './utils/edgeGuard';
import { TopBar } from './components/TopBar';
import { ExportProgressBar } from './components/ExportProgressBar';
import { OutlinePanel } from './components/OutlinePanel';
import { BookPanel, type BookStorageStatus } from './components/BookPanel';
import { WorkspaceCanvas } from './components/WorkspaceCanvas';
import { DesignPanel, type DesignTab } from './components/DesignPanel';
import { PdfReadyModal } from './components/PdfReadyModal';
import { PdfExportOptionsModal, DEFAULT_EXPORT_SETTINGS, type ExportSettings } from './components/PdfExportOptionsModal';
import { WritingGoalBar } from './components/WritingGoalBar';
import { TourCard } from './components/TourCard';
import { TextbookRenderer, type RendererEditingHooks } from './components/TextbookRenderer';
import { ChapterPageProbe } from './components/ChapterPageProbe';

/** Theme + font each example chapter opens with. */
const SAMPLE_THEMES: Record<string, Partial<TextbookConfig>> = {
  'hernia-scrotal': { theme: 'editorial-aesthetic', columnLayout: 'single-column', fontFamily: 'newsreader' },
  pediatrics: { theme: 'medical-clinical', columnLayout: 'single-column', fontFamily: 'baskerville' },
  neuroscience: { theme: 'oxford-classic', columnLayout: 'single-column', fontFamily: 'garamond' },
  history: { theme: 'editorial-aesthetic', columnLayout: 'single-column', fontFamily: 'newsreader' },
  economics: { theme: 'cambridge-crimson', columnLayout: 'single-column', fontFamily: 'crimson' }
};

function isTypingTarget(el: Element | null): boolean {
  if (!el) return false;
  const html = el as HTMLElement;
  if (html.isContentEditable) return true;
  const editable = html.closest(
    'input, textarea, select, [contenteditable="true"], [contenteditable="plaintext-only"], [contenteditable=""]'
  );
  if (!editable) return false;
  if (editable instanceof HTMLInputElement) {
    const type = (editable.type || 'text').toLowerCase();
    return !['checkbox', 'radio', 'color', 'range', 'button', 'submit', 'file'].includes(type);
  }
  return true;
}

/** A synthetic "Add block" row counts as empty (and is dropped on commit) when it holds no words. */
function isEmptyExtraBlock(block: ParsedBlock): boolean {
  if (block.type === 'list-unordered' || block.type === 'list-ordered') {
    const items = block.nestedListItems ? block.nestedListItems.map((i) => i.text || '') : block.items || [];
    return items.every((item) => !item.trim());
  }
  if (block.type === 'table') {
    const rows = block.tableData?.rows || [];
    if (rows.length === 0) return true;
    return rows.every((row) => row.every((cell) => !String(cell || '').trim()));
  }
  if (block.type === 'question-mcq' || block.type === 'question-open' || block.type === 'question-matching') {
    return !(block.questionText || '').trim() && !(block.rawText || '').trim();
  }
  if (block.type === 'stat-callout') {
    return !(block.statValue || '').trim() && !(block.statLabel || '').trim();
  }
  return !(block.rawText || '').trim();
}

function isSameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

/**
 * Waits for the next paint. A hidden tab pauses animation frames, so a short
 * timeout also lets the wait finish when frames do not run.
 */
function nextPaint(timeoutMs = 120): Promise<void> {
  return new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    const timer = window.setTimeout(finish, timeoutMs);
    requestAnimationFrame(() => {
      window.clearTimeout(timer);
      finish();
    });
  });
}

/** Waits until the hidden staging page list has rebuilt and stopped changing. */
async function waitForStagingReady(timeoutMs = 6000): Promise<void> {
  await nextPaint();
  // Load the fonts actually used by the staging sheets before measuring page counts.
  await loadFontsForElement(document.getElementById('staging-textbook-sheet'));
  await nextPaint();
  await nextPaint();
  const start = performance.now();
  let lastCount = -1;
  let stableSince = performance.now();
  while (performance.now() - start < timeoutMs) {
    const count = document.querySelectorAll('#staging-textbook-sheet .textbook-page-sheet').length;
    if (count > 0 && count === lastCount) {
      if (performance.now() - stableSince >= 250) return;
    } else {
      lastCount = count;
      stableSince = performance.now();
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

const TOUR_STORAGE_KEY = 'pixelhint:tour:v1';

/** The quick tour shows once, until the user closes it. */
function shouldShowTour(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(TOUR_STORAGE_KEY) !== 'done';
  } catch {
    return false;
  }
}

function chapterHasContent(chapter: BookChapter): boolean {
  return Boolean(chapter.doc.rawText.trim()) || chapter.doc.extraBlocks.some((b) => !isEmptyExtraBlock(b));
}

interface AppHistoryState {
  doc: ChapterDocState;
  config: TextbookConfig;
}

export default function App() {
  /* ------------------------------------------------------------------ */
  /* Saved state: working document (undoable) + design config            */
  /* ------------------------------------------------------------------ */

  const [boot] = useState(() => loadSavedBook());
  const bootChapter = activeChapterOf(boot);
  const history = useHistory<AppHistoryState>({
    doc: bootChapter.doc,
    config: bootChapter.config
  });
  const doc = history.present.doc;
  const config = history.present.config;
  const { update, undo, redo, canUndo, canRedo, reset } = history;
  /** The book: name, ordered chapters and the active chapter id. */
  const [book, setBook] = useState<BookState>(boot);
  const activeChapterId = book.activeChapterId;

  /** Chapter edits: same Ctrl+Z / Ctrl+Y history as design changes. */
  const updateDoc = (
    updater: ChapterDocState | ((prev: ChapterDocState) => ChapterDocState),
    recordHistory = true
  ) => {
    update((prev) => {
      const nextDoc = typeof updater === 'function' ? updater(prev.doc) : updater;
      if (Object.is(nextDoc, prev.doc)) return prev;
      return { ...prev, doc: nextDoc };
    }, recordHistory);
  };

  /** Design changes: recorded in the same history as chapter edits. */
  const setConfig = (updater: TextbookConfig | ((prev: TextbookConfig) => TextbookConfig)) => {
    update((prev) => {
      const nextConfig = typeof updater === 'function' ? updater(prev.config) : updater;
      if (Object.is(nextConfig, prev.config)) return prev;
      return { ...prev, config: nextConfig };
    }, true);
  };

  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const isPhone = !isDesktop;

  /* ------------------------------------------------------------------ */
  /* Transient UI state                                                  */
  /* ------------------------------------------------------------------ */

  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [editingBlockId, setEditingBlockId] = useState<string | null>(null);
  const [editingMeta, setEditingMeta] = useState<'chapterTitle' | 'chapterNumber' | 'chapterSubtitle' | null>(null);
  const [designTab, setDesignTab] = useState<DesignTab>('theme');
  const [outlineVisible, setOutlineVisible] = useState(true);
  const [designPanelVisible, setDesignPanelVisible] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerLibraryOpen, setDrawerLibraryOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [emptyTyping, setEmptyTyping] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const [habit, setHabit] = useState<WritingHabitState>(() => loadHabitState());
  const [previewDevice, setPreviewDevice] = useState<'pages' | 'tablet' | 'phone'>('pages');

  const [fitMode, setFitMode] = useState(true);
  const [manualZoom, setManualZoom] = useState(100);
  const [fitZoom, setFitZoom] = useState(78);
  const [previewPageCount, setPreviewPageCount] = useState(1);
  const [stagingPageCount, setStagingPageCount] = useState(1);

  const [isImporting, setIsImporting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [pdfReadyResult, setPdfReadyResult] = useState<PdfExportResult | null>(null);
  const [localBackup, setLocalBackup] = useState<LocalBackupInfo | null>(() => loadLocalBackupInfo());
  const [exportOptionsOpen, setExportOptionsOpen] = useState(false);
  const [exportSettings, setExportSettings] = useState<ExportSettings>(() => {
    try {
      const raw = localStorage.getItem('exportSettings');
      return raw ? { ...DEFAULT_EXPORT_SETTINGS, ...JSON.parse(raw) } : DEFAULT_EXPORT_SETTINGS;
    } catch {
      return DEFAULT_EXPORT_SETTINGS;
    }
  });
  const [importReport, setImportReport] = useState<ImportReport | null>(null);
  const [findOpen, setFindOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(shouldShowTour);
  const [notice, setNotice] = useState<string | null>(null);
  /** Bumped when stored images finish loading, so the page shows them. */
  const [assetsVersion, setAssetsVersion] = useState(0);
  const [saveInfo, setSaveInfo] = useState<SaveBookInfo | null>(null);
  const [imageStoreFailed, setImageStoreFailed] = useState(false);
  /** Phone picture chooser: take a photo or pick from the library. */
  const [imageSourceOpen, setImageSourceOpen] = useState(false);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const replaceImageInputRef = useRef<HTMLInputElement | null>(null);
  const replaceTargetRef = useRef<string | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  /** Stops a running PDF export when the user taps Cancel. */
  const exportAbortRef = useRef<AbortController | null>(null);
  /** Last automatic backup write, so a restore waits for it. */
  const backupWriteRef = useRef<Promise<unknown>>(Promise.resolve());

  /* ------------------------------------------------------------------ */
  /* Parse pipeline: raw text → analysis → blocks → overrides → edits    */
  /* ------------------------------------------------------------------ */

  const calloutConfig = useMemo(() => resolveCalloutConfig(config.boxes), [config.boxes]);

  const analysis = useMemo(
    () =>
      analyzeStructure({
        rawText: doc.rawText,
        autoDetect: doc.autoDetect,
        pasteHints: doc.pasteHints,
        callouts: calloutConfig
      }),
    [doc.rawText, doc.autoDetect, doc.pasteHints, calloutConfig]
  );

  const parseResult = useMemo(
    () => parseTextbookChapter(analysis.markedText, { callouts: calloutConfig }),
    [analysis.markedText, calloutConfig]
  );

  const blocks = useMemo(() => {
    const overridden = applyBlockOverrides(parseResult.blocks, doc.blockOverrides, calloutConfig);
    const edited = applyBlockEdits(overridden, doc.blockEdits);
    const extras = doc.extraBlocks.map((block) => {
      const patch = doc.blockEdits[block.id];
      return patch ? { ...block, ...patch } : block;
    });
    const merged = extras.length > 0 ? [...edited, ...extras] : edited;
    const ordered = applyBlockOrder(merged, doc.blockOrder);
    // Images saved as short references get their real data URL from the image store.
    return ordered.map(resolveBlockImages);
    // assetsVersion is a dependency so loading images at start shows them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parseResult.blocks, doc.blockOverrides, doc.blockEdits, doc.extraBlocks, doc.blockOrder, calloutConfig, assetsVersion]);

  const activeMetadata: ChapterMetadata = useMemo(
    () => ({
      chapterNumber: doc.manualMetadata.chapterNumber ?? parseResult.metadata.chapterNumber,
      chapterTitle: doc.manualMetadata.chapterTitle ?? parseResult.metadata.chapterTitle,
      chapterSubtitle: doc.manualMetadata.chapterSubtitle ?? parseResult.metadata.chapterSubtitle
    }),
    [doc.manualMetadata, parseResult.metadata]
  );

  const docStyle = useMemo(() => resolveDocumentStyle(config), [config]);
  const boxMenu = useMemo(() => buildBoxMenu(config.boxes), [config.boxes]);
  const outline = useMemo(
    () => buildOutline(activeMetadata.chapterTitle, blocks),
    [activeMetadata.chapterTitle, blocks]
  );

  // Book rule: the preview shows a blank page when this chapter starts on a left-hand page.
  const [chapterPageCounts, setChapterPageCounts] = useState<Record<string, number>>({});
  const activeChapterIndex = book.chapters.findIndex((c) => c.id === activeChapterId);
  const previousChapters = useMemo(
    () => (activeChapterIndex > 0 ? book.chapters.slice(0, activeChapterIndex).filter(chapterHasContent) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [book.chapters, activeChapterIndex]
  );
  const probeCountsReady = previousChapters.every((c) => chapterPageCounts[c.id] !== undefined);
  const previousPageTotal = previousChapters.reduce((sum, c) => sum + (chapterPageCounts[c.id] || 0), 0);
  const previewBlankRecto =
    config.chapterStartsRecto && probeCountsReady && previousPageTotal % 2 === 1;
  const handleChapterPageCount = useCallback((id: string, count: number) => {
    setChapterPageCounts((prev) => (prev[id] === count ? prev : { ...prev, [id]: count }));
  }, []);

  const isEmptyDoc = !doc.rawText.trim() && doc.extraBlocks.length === 0;
  const selectedBlock = useMemo(
    () => (selectedBlockId ? blocks.find((b) => b.id === selectedBlockId) || null : null),
    [blocks, selectedBlockId]
  );

  /* ------------------------------------------------------------------ */
  /* Writing stats: word count, reading time, daily goal and streak      */
  /* ------------------------------------------------------------------ */

  const blockWords = useMemo(
    () => countBlocksWords(blocks.filter((block) => block.type !== 'toc')),
    [blocks]
  );
  const todayKey = dayKey(new Date());
  const writingInfo = writingSummary(habit, todayKey, blockWords);

  // Keep the highest word count of each day, so daily progress and streak work.
  useEffect(() => {
    if (blockWords <= 0) return;
    setHabit((prev) => {
      const next = recordDayCount(prev, todayKey, blockWords);
      if (next === prev) return prev;
      saveHabitState(next);
      return next;
    });
  }, [blockWords, todayKey]);

  const handleGoalChange = (goal: number) => {
    const safe = Math.min(10000, Math.max(1, Math.round(goal || 1)));
    setHabit((prev) => {
      const next = { ...prev, dailyGoal: safe };
      saveHabitState(next);
      return next;
    });
  };

  /* ------------------------------------------------------------------ */
  /* Refs mirrored each render for event handlers                        */
  /* ------------------------------------------------------------------ */

  const docRef = useRef(doc);
  docRef.current = doc;
  const configRef = useRef(config);
  configRef.current = config;
  const bookRef = useRef(book);
  bookRef.current = book;
  const blocksRef = useRef(blocks);
  blocksRef.current = blocks;
  const editingBlockIdRef = useRef(editingBlockId);
  editingBlockIdRef.current = editingBlockId;
  const calloutConfigRef = useRef(calloutConfig);
  calloutConfigRef.current = calloutConfig;

  /* ------------------------------------------------------------------ */
  /* Notices                                                             */
  /* ------------------------------------------------------------------ */

  const showNotice = useCallback((message: string) => {
    setNotice(message);
    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => {
      setNotice(null);
      noticeTimerRef.current = null;
    }, 4200);
  }, []);

  useEffect(
    () => () => {
      if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    },
    []
  );

  /* ------------------------------------------------------------------ */
  /* Auto-save (debounced) + flush on page hide / unmount                */
  /* ------------------------------------------------------------------ */

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const info = saveBook(withActiveChapter(bookRef.current, doc, config));
      setSaveInfo(info);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [doc, config]);

  // Images live in IndexedDB. Load the ones the saved book refers to as the page opens.
  useEffect(() => {
    let alive = true;
    hydrateImagesFromBook(bookRef.current)
      .then(() => {
        // Always re-render: another effect run may have loaded the images already.
        if (alive) setAssetsVersion((v) => v + 1);
      })
      .catch(() => {
        // No image store: the page still works, and missing images show a note.
      });
    return () => {
      alive = false;
    };
  }, []);

  // A failed image write shows a warning in the book panel.
  useEffect(() => onImageStoreError(() => setImageStoreFailed(true)), []);

  // Phone keyboard: keep layout above the on-screen keyboard (visualViewport).
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const inset = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
        root.style.setProperty('--app-keyboard-inset', `${Math.round(inset)}px`);
        root.style.setProperty('--app-vvh', `${Math.round(vv.height)}px`);
      });
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    window.addEventListener('orientationchange', update);
    return () => {
      cancelAnimationFrame(raf);
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      window.removeEventListener('orientationchange', update);
      root.style.removeProperty('--app-keyboard-inset');
      root.style.removeProperty('--app-vvh');
    };
  }, []);

  useEffect(() => {
    const flush = () =>
      saveBook(withActiveChapter(bookRef.current, docRef.current, configRef.current));
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
      document.removeEventListener('visibilitychange', onVisibility);
      flush();
    };
  }, []);

  // A reload or tab restore with storage events from another tab is out of scope: this tool is single-tab.

  /* ------------------------------------------------------------------ */
  /* Editing                                                             */
  /* ------------------------------------------------------------------ */

  const closeEditors = () => {
    setEditingBlockId(null);
    setEditingMeta(null);
  };

  const commitBlockEdit = (id: string, patch: Partial<ParsedBlock>) => {
    setEditingBlockId((prev) => (prev === id ? null : prev));

    const currentDoc = docRef.current;
    const extra = currentDoc.extraBlocks.find((b) => b.id === id);
    if (extra) {
      const merged: ParsedBlock = { ...extra, ...patch };
      if (isEmptyExtraBlock(merged)) {
        // The synthetic block was left blank: drop it again.
        setSelectedBlockId((prev) => (prev === id ? null : prev));
        updateDoc((prev) => {
          if (!prev.extraBlocks.some((b) => b.id === id)) return prev;
          return { ...prev, extraBlocks: prev.extraBlocks.filter((b) => b.id !== id) };
        }, true);
        return;
      }
      const changed = (Object.keys(patch) as Array<keyof ParsedBlock>).some(
        (key) => !isSameValue(extra[key], merged[key])
      );
      if (!changed) return;
      updateDoc(
        (prev) => ({
          ...prev,
          extraBlocks: prev.extraBlocks.map((b) =>
            b.id === id ? { ...b, ...merged, keepEmpty: false } : b
          )
        }),
        true
      );
      return;
    }

    const current = blocksRef.current.find((b) => b.id === id);
    const changes: Partial<ParsedBlock> = {};
    (Object.keys(patch) as Array<keyof ParsedBlock>).forEach((key) => {
      const nextValue = patch[key];
      if (nextValue === undefined) return;
      const curValue = current ? current[key] : undefined;
      if (curValue === undefined && nextValue === '') return;
      if (isSameValue(curValue, nextValue)) return;
      (changes as Record<string, unknown>)[key] = nextValue;
    });
    if (Object.keys(changes).length === 0) return;
    updateDoc((prev) => ({ ...prev, blockEdits: mergeBlockEdit(prev.blockEdits, id, changes) }), true);
  };

  /**
   * Closes the open editor without committing (Cancel, Esc, or click-away on a
   * single-field editor). Runs its emptiness check inside the state updater so
   * it sees any edit that was committed earlier in the same event.
   */
  const handleEndEditBlock = () => {
    const id = editingBlockIdRef.current;
    setEditingBlockId(null);
    if (!id) return;
    const wasExtra = docRef.current.extraBlocks.some((b) => b.id === id);
    updateDoc((prev) => {
      const extra = prev.extraBlocks.find((b) => b.id === id);
      if (!extra || !isEmptyExtraBlock(extra)) return prev;
      return { ...prev, extraBlocks: prev.extraBlocks.filter((b) => b.id !== id) };
    }, true);
    if (!wasExtra) return; // A normal block stays selected; only a dropped blank extra clears selection.
    window.setTimeout(() => {
      if (!docRef.current.extraBlocks.some((b) => b.id === id)) {
        setSelectedBlockId((prev) => (prev === id ? null : prev));
      }
    }, 0);
  };

  const handleBlockTypeChoice = (overrideKey: string, choice: BlockTypeChoice) => {
    if (overrideKey.startsWith('extra:')) {
      const id = overrideKey.slice('extra:'.length);
      updateDoc((prev) => {
        const existing = prev.extraBlocks.find((b) => b.id === id);
        if (existing) {
          const next = applyBlockTypeChoice(existing, choice, calloutConfigRef.current);
          return {
            ...prev,
            extraBlocks: prev.extraBlocks.map((b) =>
              b.id === id ? { ...next, overrideKey, keepEmpty: true } : b
            )
          };
        }
        // A blank synthetic block is removed when its editor commits on blur,
        // just before this type choice arrives: bring it back with the new type.
        const fresh = applyBlockTypeChoice(
          { id, overrideKey, keepEmpty: true, type: 'paragraph', rawText: '' },
          choice,
          calloutConfigRef.current
        );
        return { ...prev, extraBlocks: [...prev.extraBlocks, { ...fresh, keepEmpty: true }] };
      }, true);
      setSelectedBlockId(id);
      setEditingBlockId(id);
      setEditingMeta(null);
      return;
    }
    updateDoc(
      (prev) => ({ ...prev, blockOverrides: { ...prev.blockOverrides, [overrideKey]: choice } }),
      true
    );
  };

  const commitMeta = (patch: Partial<ChapterMetadata>) => {
    updateDoc(
      (prev) => ({ ...prev, manualMetadata: { ...prev.manualMetadata, ...patch } }),
      true
    );
    setEditingMeta(null);
  };

  const editingHooks: RendererEditingHooks = {
    selectedBlockId,
    editingBlockId,
    sourceBlocks: blocks,
    onSelectBlock: (id) => {
      if (id !== null && editingMeta) setEditingMeta(null);
      setSelectedBlockId(id);
    },
    onStartEditBlock: (id) => {
      setSelectedBlockId(id);
      setEditingMeta(null);
      setEditingBlockId(id);
    },
    onCommitBlock: commitBlockEdit,
    onEndEditBlock: handleEndEditBlock,
    editingMeta,
    onStartEditMeta: (field) => {
      setEditingBlockId(null);
      setEditingMeta(field);
    },
    onCommitMeta: commitMeta,
    onEndEditMeta: () => setEditingMeta(null),
    onMoveBlock: (id, targetId, position) => {
      const next = moveBlockOrder(blocksRef.current, docRef.current.blockOrder, id, targetId, position);
      if (!next) return;
      updateDoc((prev) => ({ ...prev, blockOrder: next }), true);
    },
    onMoveBlockStep: (id, direction) => {
      const next = moveBlockStep(blocksRef.current, docRef.current.blockOrder, id, direction);
      if (!next) return;
      updateDoc((prev) => ({ ...prev, blockOrder: next }), true);
    },
    onApplyQuickSet: (set) => {
      setConfig((prev) => applyQuickSet(prev, set));
      markActiveQuickSet(set.id);
    },
    onOpenStyle: (id) => {
      const block = blocksRef.current.find((b) => b.id === id);
      if (!block) return;
      setSelectedBlockId(id);
      if (block.type === 'callout') setDesignTab('boxes');
      else if (
        block.type === 'heading-1' ||
        block.type === 'heading-2' ||
        block.type === 'heading-3'
      ) {
        setDesignTab('headings');
      } else {
        setDesignTab('text');
      }
      if (!isDesktop) setSheetOpen(true);
    }
  };

  /* ------------------------------------------------------------------ */
  /* Whole-document operations                                           */
  /* ------------------------------------------------------------------ */

  const resetTransient = () => {
    setSelectedBlockId(null);
    setEditingBlockId(null);
    setEditingMeta(null);
    setDrawerOpen(false);
    setSheetOpen(false);
  };

  /* ------------------------------------------------------------------ */
  /* Book: chapters, book name and backups                               */
  /* ------------------------------------------------------------------ */

  /** Saves the live chapter into the book object and returns the new state. */
  const snapshotBook = (): BookState =>
    withActiveChapter(bookRef.current, docRef.current, configRef.current);

  const applyBook = (next: BookState, persist = true) => {
    bookRef.current = next;
    setBook(next);
    if (persist) setSaveInfo(saveBook(next));
  };

  /** Saves a copy of the current book on this device before a big change. */
  const keepLocalBackup = () => {
    const snapshot = snapshotBook();
    backupWriteRef.current = saveLocalBackup(snapshot)
      .then((info) => {
        if (info) setLocalBackup(info);
      })
      .catch(() => undefined);
  };

  const selectChapter = (id: string, options?: { save?: boolean }) => {
    const current = bookRef.current;
    if (id === current.activeChapterId) return;
    const target = current.chapters.find((c) => c.id === id);
    if (!target) return;
    const next = options?.save === false || id === current.activeChapterId
      ? current
      : withActiveChapter(current, docRef.current, configRef.current);
    applyBook({ ...next, activeChapterId: id });
    reset({ doc: target.doc, config: target.config });
    resetTransient();
    setResetKey((k) => k + 1);
  };

  const handleRenameBook = (name: string) => {
    const clean = name.trim();
    if (!clean) return;
    applyBook({ ...snapshotBook(), name: clean });
  };

  const handleAddChapter = () => {
    const current = snapshotBook();
    const used = new Set(current.chapters.map((c) => c.name));
    let n = current.chapters.length + 1;
    while (used.has(`Chapter ${n}`)) n += 1;
    const freshConfig = sanitizeConfig(JSON.parse(JSON.stringify(configRef.current)));
    const chapter = createChapter(`Chapter ${n}`, createEmptyDoc(), freshConfig);
    const next: BookState = {
      ...current,
      chapters: [...current.chapters, chapter],
      activeChapterId: chapter.id
    };
    applyBook(next);
    reset({ doc: chapter.doc, config: chapter.config });
    resetTransient();
    setResetKey((k) => k + 1);
    showNotice(`Added ${chapter.name}`);
  };

  const handleRenameChapter = (id: string, name: string) => {
    const clean = name.trim();
    if (!clean) return;
    const current = snapshotBook();
    applyBook({
      ...current,
      chapters: current.chapters.map((c) => (c.id === id ? { ...c, name: clean } : c))
    });
  };

  const handleDeleteChapter = (id: string) => {
    const saved = snapshotBook();
    if (saved.chapters.length <= 1) return;
    const index = saved.chapters.findIndex((c) => c.id === id);
    if (index < 0) return;
    const target = saved.chapters[index];
    if (typeof window !== 'undefined') {
      const ok = window.confirm(`Delete "${target.name}"? This cannot be undone.`);
      if (!ok) return;
    }
    keepLocalBackup();
    const chapters = saved.chapters.filter((c) => c.id !== id);
    if (id === saved.activeChapterId) {
      const nextActive = chapters[Math.min(index, chapters.length - 1)];
      applyBook({ ...saved, chapters, activeChapterId: nextActive.id });
      reset({ doc: nextActive.doc, config: nextActive.config });
      resetTransient();
      setResetKey((k) => k + 1);
    } else {
      applyBook({ ...saved, chapters });
    }
    showNotice(`Deleted ${target.name}`);
  };

  const handleSaveBackup = () => {
    const snapshot = snapshotBook();
    saveBook(snapshot);
    const blob = new Blob([bookToBackup(snapshot)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const safe =
      snapshot.name.replace(/[\\/:*?"<>|]+/g, ' ').trim().replace(/\s+/g, '_') || 'book';
    const link = document.createElement('a');
    link.href = url;
    link.download = `${safe}.pixelhint.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    showNotice('Book backup saved');
  };

  const handleOpenBackupClick = () => {
    setDrawerOpen(false);
    backupInputRef.current?.click();
  };

  const handleBackupPicked = async (file: File | null | undefined) => {
    if (!file) return;
    try {
      const loaded = parseBookBackup(await file.text());
      if (!loaded) {
        showNotice('That file is not a PixelHint book backup.');
        return;
      }
      keepLocalBackup();
      applyBook(loaded);
      const chapter = activeChapterOf(loaded);
      reset({ doc: chapter.doc, config: chapter.config });
      resetTransient();
      setResetKey((k) => k + 1);
      showNotice(`Opened ${loaded.name}`);
    } catch {
      showNotice('Could not read that backup file.');
    } finally {
      if (backupInputRef.current) backupInputRef.current.value = '';
    }
  };

  /** Restores the automatic copy saved on this device before the last big change. */
  const handleRestoreLocalBackup = async () => {
    if (!localBackup) return;
    const when = new Date(localBackup.savedAt).toLocaleString();
    if (typeof window !== 'undefined') {
      const ok = window.confirm(
        `Restore the copy saved on this device at ${when}? The current book is kept as the backup copy.`
      );
      if (!ok) return;
    }
    try {
      await backupWriteRef.current.catch(() => undefined);
      const saved = await readLocalBackup();
      if (!saved) {
        showNotice('There is no backup copy on this device to restore.');
        return;
      }
      keepLocalBackup();
      applyBook(saved.book);
      const chapter = activeChapterOf(saved.book);
      reset({ doc: chapter.doc, config: chapter.config });
      resetTransient();
      setResetKey((k) => k + 1);
      showNotice(`Restored the copy from ${new Date(saved.info.savedAt).toLocaleTimeString()}.`);
    } catch {
      showNotice('Could not restore the backup copy.');
    }
  };

  /** Chapter title for a chapter that is not active (used by the book export). */
  const chapterTitleFor = (chapter: BookChapter): string => {
    try {
      const callouts = resolveCalloutConfig(chapter.config.boxes);
      const chapterAnalysis = analyzeStructure({
        rawText: chapter.doc.rawText,
        autoDetect: chapter.doc.autoDetect,
        pasteHints: chapter.doc.pasteHints,
        callouts
      });
      const parsed = parseTextbookChapter(chapterAnalysis.markedText, { callouts });
      const title =
        chapter.doc.manualMetadata.chapterTitle ?? parsed.metadata.chapterTitle ?? chapter.name;
      return (title || '').trim() || chapter.name;
    } catch {
      return chapter.name;
    }
  };

  /** Exports every chapter, in order, as one merged PDF with a bookmark per chapter. */
  const handleExportBookPdf = async () => {
    if (isExporting) return;
    const active = document.activeElement as HTMLElement | null;
    if (active && typeof active.blur === 'function') active.blur();
    await nextPaint();
    await nextPaint();

    const snapshot = snapshotBook();
    const chapters = snapshot.chapters.filter(chapterHasContent);
    if (chapters.length === 0) {
      showNotice('The book is empty — write or paste text before exporting.');
      return;
    }

    const previousId = snapshot.activeChapterId;
    setIsExporting(true);
    const controller = new AbortController();
    exportAbortRef.current = controller;
    setExportProgress({ current: 0, total: 1, message: 'Exporting book…' });
    try {
      const [{ downloadDirectPdf }, { mergeChapterPdfs, downloadPdfResult }] = await Promise.all([
        import('./utils/pdfExport'),
        import('./utils/bookPdf')
      ]);
      const parts: Array<{ title: string; blob: Blob; warnings: string[] }> = [];
      let donePages = 0;
      for (let i = 0; i < chapters.length; i++) {
        const chapter = chapters[i];
        selectChapter(chapter.id);
        await waitForStagingReady();
        const title = chapterTitleFor(chapter);
        const result = await downloadDirectPdf(
          title,
          chapter.config.pageFormat,
          (progress: PdfExportProgress) => {
            setExportProgress({
              current: donePages + progress.currentPage,
              total: donePages + progress.totalPages,
              message: `Chapter ${i + 1} of ${chapters.length}: ${progress.message || ''}`
            });
          },
          chapter.config.pageOrientation || 'portrait',
          {
            download: false,
            signal: controller.signal,
            quality: exportSettings.quality,
            bookmarks: exportSettings.bookmarks,
            password: exportSettings.password || undefined,
            watermarkText: exportSettings.watermarkText || undefined,
            metadata: {
              author: exportSettings.author || chapter.config.titlePageName || undefined,
              subject: exportSettings.subject || undefined,
              keywords: exportSettings.keywords || undefined
            },
            printHouse: chapter.config.printCropMarks
              ? { cropMarks: true, bleedMm: chapter.config.printBleedMm ?? 3 }
              : undefined
          }
        );
        parts.push({ title, blob: result.blob, warnings: result.warnings || [] });
        URL.revokeObjectURL(result.blobUrl);
        donePages += result.totalPages;
      }
      const merged = await mergeChapterPdfs(
        parts,
        snapshot.name,
        (progress) => {
          setExportProgress({
            current: progress.currentPage,
            total: progress.totalPages,
            message: progress.message
          });
        },
        { chapterStartsRecto: Boolean(chapters[0]?.config.chapterStartsRecto), signal: controller.signal }
      );
      const bookWarnings = Array.from(new Set(parts.flatMap((part) => part.warnings)));
      merged.warnings = bookWarnings;
      downloadPdfResult(merged);
      setPdfReadyResult(merged);
      showNotice(`Book PDF exported: ${merged.filename}`);
    } catch (err) {
      if (err instanceof Error && err.name === 'PdfExportCancelledError') {
        showNotice('Export cancelled.');
      } else {
        console.error('Book PDF export failed:', err);
        showNotice('Book PDF export failed. Please try again.');
      }
    } finally {
      exportAbortRef.current = null;
      selectChapter(previousId, { save: false });
      setIsExporting(false);
      setExportProgress(null);
    }
  };

  const applyNewDocument = (
    rawText: string,
    pasteHints: PasteHint[],
    manualMetadata?: Partial<ChapterMetadata>
  ) => {
    keepLocalBackup();
    setResetKey((k) => k + 1);
    resetTransient();
    updateDoc(
      () => ({
        ...createEmptyDoc(),
        manualMetadata: manualMetadata ? { ...manualMetadata } : {},
        rawText,
        pasteHints
      }),
      true
    );
  };

  const handleLoadSample = (sampleId: string) => {
    const sample = SAMPLE_CHAPTERS.find((s) => s.id === sampleId);
    if (!sample) return;
    setDrawerOpen(false);
    applyNewDocument(sample.text, []);
    const preset = SAMPLE_THEMES[sampleId];
    if (preset) setConfig((prev) => ({ ...prev, ...preset }));
  };

  const handleLoadTemplate = (templateId: string) => {
    const template = DOCUMENT_TEMPLATES.find((t) => t.id === templateId);
    if (!template) return;
    keepLocalBackup();
    setDrawerOpen(false);
    setResetKey((k) => k + 1);
    resetTransient();
    const templateConfig = sanitizeConfig({ ...createDefaultConfig(), ...template.config });
    update(
      () => ({
        doc: {
          ...createEmptyDoc(),
          rawText: template.text,
          manualMetadata: {
            chapterTitle: template.title,
            chapterSubtitle: template.subtitle,
            chapterNumber: ''
          }
        },
        config: templateConfig
      }),
      true
    );
    showNotice(`Loaded the ${template.name} template. Undo brings your old text back.`);
  };

  const handleNewDocument = () => {
    setDrawerOpen(false);
    applyNewDocument('', []);
  };

  const handlePasteDocument = (plainText: string, hints: PasteHint[]) => {
    applyNewDocument(plainText, hints, importManualMetadata(docRef.current.manualMetadata));
  };

  const handleEmptyDraftCommit = (text: string) => {
    applyNewDocument(text, []);
  };

  const handleImportClick = () => {
    setDrawerOpen(false);
    fileInputRef.current?.click();
  };

  const handleFilePicked = async (file: File | null | undefined) => {
    if (!file || isImporting) return;
    const lower = file.name.toLowerCase();
    setIsImporting(true);
    try {
      let importedText = '';
      let importedHints: PasteHint[] = [];
      if (lower.endsWith('.docx')) {
        const { convertDocxFileToRichText } = await import('./utils/richTextImport');
        const imported = await convertDocxFileToRichText(file);
        if (!imported.plainText.trim()) {
          showNotice('That Word file looks empty — nothing to import.');
          return;
        }
        importedText = imported.plainText;
        importedHints = imported.hints;
      } else {
        const text = await file.text();
        if (!text.trim()) {
          showNotice('That file looks empty — nothing to import.');
          return;
        }
        importedText =
          lower.endsWith('.md') || lower.endsWith('.markdown')
            ? prepareMarkdownForImport(text).text
            : text;
      }
      applyNewDocument(importedText, importedHints, importManualMetadata(docRef.current.manualMetadata));

      // Build a short report so the user can see what was detected.
      try {
        const reportAnalysis = analyzeStructure({
          rawText: importedText,
          autoDetect: true,
          pasteHints: importedHints,
          callouts: calloutConfig
        });
        const reportParsed = parseTextbookChapter(reportAnalysis.markedText, { callouts: calloutConfig });
        setImportReport(
          buildImportReport(file.name, importedText, reportParsed.blocks, reportAnalysis.detections)
        );
      } catch {
        setImportReport(null);
      }
      showNotice(`Imported ${file.name}`);
    } catch (err) {
      console.error('Import failed:', err);
      showNotice(
        lower.endsWith('.docx')
          ? 'Could not read that .docx file. Please make sure it is a valid Word document (.docx).'
          : 'Could not read that file.'
      );
    } finally {
      setIsImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  /* ------------------------------------------------------------------ */
  /* Import review: jump to a block or change its type                  */
  /* ------------------------------------------------------------------ */

  const handleReviewJump = (blockId: string) => {
    setImportReport(null);
    scrollToBlock(blockId);
  };

  const handleReviewType = (item: ImportReviewItem, choice: BlockTypeChoice) => {
    if (item.overrideKey) handleBlockTypeChoice(item.overrideKey, choice);
    setImportReport((prev) =>
      prev ? { ...prev, review: prev.review.filter((r) => r.id !== item.id) } : prev
    );
  };

  /* ------------------------------------------------------------------ */
  /* Local image insert                                                  */
  /* ------------------------------------------------------------------ */

  const handleAddImageClick = () => {
    const active = document.activeElement as HTMLElement | null;
    if (active && typeof active.blur === 'function' && isTypingTarget(active)) active.blur();
    setDrawerOpen(false);
    setSheetOpen(false);
    if (isPhone) {
      setImageSourceOpen(true);
      return;
    }
    imageInputRef.current?.click();
  };

  /** Opens the camera or the photo library, for adding or replacing a picture. */
  const pickImageSource = (source: 'camera' | 'library', targetId: string | null) => {
    replaceTargetRef.current = targetId;
    setImageSourceOpen(false);
    const input =
      source === 'camera'
        ? cameraInputRef.current
        : targetId
        ? replaceImageInputRef.current
        : imageInputRef.current;
    input?.click();
  };

  const handleImagePicked = async (file: File | null | undefined) => {
    if (!file) return;
    if (!isImageFile(file)) {
      showNotice('That file is not an image.');
      return;
    }
    try {
      const { dataUrl } = await imageFileToDataUrl(file);
      if (!dataUrl) {
        showNotice('Could not open that image.');
        return;
      }
      const used = new Set(blocksRef.current.map((b) => b.id));
      let n = 1;
      for (const b of docRef.current.extraBlocks) {
        const match = /^img-(\d+)$/.exec(b.id);
        if (match) n = Math.max(n, Number(match[1]) + 1);
      }
      while (used.has(`img-${n}`)) n += 1;
      const id = `img-${n}`;
      const alt = imageAltFromFileName(file.name);
      const block: ParsedBlock = {
        id,
        overrideKey: `extra:${id}`,
        keepEmpty: true,
        type: 'image',
        rawText: alt,
        imageSrc: dataUrl,
        imageAlt: alt,
        imageCaption: ''
      };
      updateDoc((prev) => ({ ...prev, extraBlocks: [...prev.extraBlocks, block] }), true);
      setEditingBlockId(null);
      setEditingMeta(null);
      setSelectedBlockId(id);
      if (!isDesktop) setSheetOpen(true);
      showNotice('Image added. Set the alt text and caption in Design.');
    } catch (err) {
      console.error('Image insert failed:', err);
      showNotice('Could not add that image. Please try another file.');
    } finally {
      if (imageInputRef.current) imageInputRef.current.value = '';
      if (cameraInputRef.current) cameraInputRef.current.value = '';
    }
  };

  /** Opens the image picker for an image block. The new picture takes its place. */
  const handleReplaceImageClick = (blockId: string) => {
    const active = document.activeElement as HTMLElement | null;
    if (active && typeof active.blur === 'function' && isTypingTarget(active)) active.blur();
    setDrawerOpen(false);
    setSheetOpen(false);
    replaceTargetRef.current = blockId;
    if (isPhone) {
      setImageSourceOpen(true);
      return;
    }
    replaceImageInputRef.current?.click();
  };

  const handleReplaceImagePicked = async (file: File | null | undefined, targetId: string | null) => {
    if (!file || !targetId) return;
    if (!isImageFile(file)) {
      showNotice('That file is not an image.');
      return;
    }
    try {
      const { dataUrl } = await imageFileToDataUrl(file);
      if (!dataUrl) {
        showNotice('Could not open that image.');
        return;
      }
      const exists = blocksRef.current.some((b) => b.id === targetId);
      if (!exists) {
        showNotice('That image block is no longer in the chapter.');
        return;
      }
      updateBlockById(targetId, { imageSrc: dataUrl });
      showNotice('Image replaced. Undo brings the old image back.');
    } catch (err) {
      console.error('Image replace failed:', err);
      showNotice('Could not replace that image. Please try another file.');
    } finally {
      replaceTargetRef.current = null;
      if (replaceImageInputRef.current) replaceImageInputRef.current.value = '';
      if (cameraInputRef.current) cameraInputRef.current.value = '';
    }
  };

  /* ------------------------------------------------------------------ */
  /* Find and replace                                                    */
  /* ------------------------------------------------------------------ */

  const closeTour = () => {
    setTourOpen(false);
    try {
      window.localStorage.setItem(TOUR_STORAGE_KEY, 'done');
    } catch {
      // Private mode: the tour shows again next time.
    }
  };

  const handleFindReplace = (nextText: string) => {
    updateDoc(
      (prev) => (prev.rawText === nextText ? prev : { ...prev, rawText: nextText }),
      true
    );
  };

  const handleFindJump = (match: FindMatch) => {
    const matched = match.text;
    const target = blocksRef.current.find((b) => (b.rawText || '').includes(matched));
    if (target) {
      scrollToBlock(target.id, false);
    } else {
      showNotice('This match is in a block that is not on the page yet.');
    }
  };

  /* ------------------------------------------------------------------ */
  /* Undo / redo                                                         */
  /* ------------------------------------------------------------------ */

  const prepareHistoryStep = () => {
    const active = document.activeElement as HTMLElement | null;
    if (active && typeof active.blur === 'function' && isTypingTarget(active)) active.blur();
    setSelectedBlockId(null);
    setEditingBlockId(null);
    setEditingMeta(null);
  };

  const handleUndo = useCallback(() => {
    prepareHistoryStep();
    undo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [undo]);

  const handleRedo = useCallback(() => {
    prepareHistoryStep();
    redo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [redo]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDrawerOpen(false);
        setSheetOpen(false);
        return;
      }
      const mod = event.ctrlKey || event.metaKey;
      if (!mod || event.altKey) return;
      const key = event.key.toLowerCase();
      if (isTypingTarget(event.target as Element | null) || isTypingTarget(document.activeElement)) {
        return; // let the browser undo inside text fields and editors
      }
      if (key === 'z') {
        event.preventDefault();
        if (event.shiftKey) handleRedo();
        else handleUndo();
      } else if (key === 'y') {
        event.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  /* ------------------------------------------------------------------ */
  /* Add block                                                           */
  /* ------------------------------------------------------------------ */

  const addBlock = () => {
    const active = document.activeElement as HTMLElement | null;
    if (active && typeof active.blur === 'function' && isTypingTarget(active)) active.blur();
    setDrawerOpen(false);
    setSheetOpen(false);
    const used = new Set(blocksRef.current.map((b) => b.id));
    let n = 1;
    for (const b of docRef.current.extraBlocks) {
      const match = /^new-(\d+)$/.exec(b.id);
      if (match) n = Math.max(n, Number(match[1]) + 1);
    }
    while (used.has(`new-${n}`)) n += 1;
    const id = `new-${n}`;
    const block: ParsedBlock = {
      id,
      overrideKey: `extra:${id}`,
      keepEmpty: true,
      type: 'paragraph',
      rawText: ''
    };
    updateDoc((prev) => ({ ...prev, extraBlocks: [...prev.extraBlocks, block] }), true);
    setSelectedBlockId(id);
    setEditingMeta(null);
    setEditingBlockId(id);
  };

  /* ------------------------------------------------------------------ */
  /* Design panel + layout controls                                      */
  /* ------------------------------------------------------------------ */

  const typingActive = Boolean(editingBlockId || editingMeta || emptyTyping);
  const effectiveZoom = fitMode ? (isPhone && typingActive ? 100 : fitZoom) : manualZoom;

  const zoomBy = (delta: number) => {
    const base = fitMode ? fitZoom : manualZoom;
    setFitMode(false);
    setManualZoom(clampZoom(base + delta));
  };

  /** Pinch-to-zoom sets the zoom directly and leaves fit-width mode. */
  const handlePinchZoom = useCallback((zoom: number) => {
    setFitMode(false);
    setManualZoom(clampZoom(zoom));
  }, []);

  const handleApplySelectedType = (choice: BlockTypeChoice) => {
    if (!selectedBlock) return;
    if (selectedBlock.overrideKey) {
      handleBlockTypeChoice(selectedBlock.overrideKey, choice);
    }
  };

  const handleClearSelection = () => {
    setSelectedBlockId(null);
  };

  /** Changes one block by id. Saved with the document, so undo works. */
  const updateBlockById = (id: string, patch: Partial<ParsedBlock>) => {
    if (docRef.current.extraBlocks.some((b) => b.id === id)) {
      updateDoc(
        (prev) => ({
          ...prev,
          extraBlocks: prev.extraBlocks.map((b) => (b.id === id ? { ...b, ...patch } : b))
        }),
        true
      );
      return;
    }
    updateDoc((prev) => ({ ...prev, blockEdits: mergeBlockEdit(prev.blockEdits, id, patch) }), true);
  };

  /** Page-break flags and image fields for the selected block. */
  const updateSelectedBlock = (patch: Partial<ParsedBlock>) => {
    if (!selectedBlockId) return;
    updateBlockById(selectedBlockId, patch);
  };

  const openDrawer = () => {
    const active = document.activeElement as HTMLElement | null;
    if (active && typeof active.blur === 'function' && isTypingTarget(active)) active.blur();
    setSheetOpen(false);
    setEditingBlockId(null);
    setEditingMeta(null);
    setDrawerOpen(true);
  };

  const openSheet = () => {
    const active = document.activeElement as HTMLElement | null;
    if (active && typeof active.blur === 'function' && isTypingTarget(active)) active.blur();
    setDrawerOpen(false);
    setEditingBlockId(null);
    setEditingMeta(null);
    setSheetOpen(true);
  };

  const closeDrawer = () => {
    setDrawerOpen(false);
    setDrawerLibraryOpen(false);
  };
  const closeSheet = () => setSheetOpen(false);

  useEffect(() => {
    if (isDesktop) {
      setDrawerOpen(false);
      setSheetOpen(false);
    } else {
      setFitMode(true);
      setPreviewDevice('pages');
    }
  }, [isDesktop]);

  // Phone menu or design sheet open: keep the page behind it still.
  // iPhone Safari can still scroll an overflow-hidden element by touch, and a
  // swipe inside the menu can pull the page behind it. So lock the page
  // scroller, hold its scroll place, and block touch drags that are not inside
  // a scrollable menu or sheet area.
  useLayoutEffect(() => {
    if (isDesktop || (!drawerOpen && !sheetOpen)) return;
    const scroller = scrollRef.current;
    if (!scroller) return;

    const savedTop = scroller.scrollTop;
    const savedLeft = scroller.scrollLeft;
    const previousOverflow = scroller.style.overflow;
    const previousTouchAction = scroller.style.touchAction;

    const holdPlace = () => {
      if (scroller.scrollTop !== savedTop) scroller.scrollTop = savedTop;
      if (scroller.scrollLeft !== savedLeft) scroller.scrollLeft = savedLeft;
    };

    /** Scrollable menu boxes around the touched element, innermost first. */
    const scrollableChain = (start: Element | null): ScrollState[] => {
      const chain: ScrollState[] = [];
      let node: HTMLElement | null = start as HTMLElement | null;
      while (node && node !== document.body && node !== document.documentElement) {
        if (node.scrollHeight > node.clientHeight + 1) {
          const oy = window.getComputedStyle(node).overflowY;
          if (oy === 'auto' || oy === 'scroll') {
            chain.push({
              scrollTop: node.scrollTop,
              scrollHeight: node.scrollHeight,
              clientHeight: node.clientHeight
            });
          }
        }
        node = node.parentElement;
      }
      return chain;
    };

    let touchStartY: number | null = null;
    const onTouchStart = (e: TouchEvent) => {
      touchStartY = e.touches.length === 1 ? e.touches[0].clientY : null;
    };
    const onTouchMove = (e: TouchEvent) => {
      // Pinch zoom: leave the gesture to the browser.
      if (e.touches.length !== 1) return;
      const chain = scrollableChain(e.target as Element | null);
      if (chain.length === 0) {
        e.preventDefault();
        return;
      }
      // Older iOS Safari ignores overscroll-behavior. Block a drag that pulls a
      // scroll box past its top or bottom edge, so the page behind stays still.
      const startY = touchStartY ?? e.touches[0].clientY;
      if (shouldBlockEdgeTouch(e.touches[0].clientY, startY, chain)) e.preventDefault();
    };

    scroller.style.overflow = 'hidden';
    scroller.style.touchAction = 'none';
    scroller.addEventListener('scroll', holdPlace, { passive: true });
    document.addEventListener('touchstart', onTouchStart, { passive: true });
    document.addEventListener('touchmove', onTouchMove, { passive: false });

    return () => {
      document.removeEventListener('touchstart', onTouchStart);
      document.removeEventListener('touchmove', onTouchMove);
      scroller.removeEventListener('scroll', holdPlace);
      scroller.style.overflow = previousOverflow;
      scroller.style.touchAction = previousTouchAction;
      scroller.scrollTop = savedTop;
      scroller.scrollLeft = savedLeft;
    };
  }, [isDesktop, drawerOpen, sheetOpen]);

  const handleBackgroundClick = () => {
    setSelectedBlockId(null);
    setEditingBlockId(null);
    setEditingMeta(null);
  };

  /** Scrolls the page to a block (or the top) and selects it. */
  const scrollToBlock = (blockId: string | null, closeDrawerAfter = true) => {
    const active = document.activeElement as HTMLElement | null;
    if (active && typeof active.blur === 'function' && isTypingTarget(active)) active.blur();
    if (closeDrawerAfter) setDrawerOpen(false);
    const scroller = scrollRef.current;
    if (!scroller) return;
    // The drawer locks page scrolling while it is open; unlock before jumping.
    if (!isDesktop) scroller.style.overflow = '';

    const run = () => {
      if (!blockId) {
        scroller.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      const target = scroller.querySelector(`[data-block-id="${blockId}"]`) as HTMLElement | null;
      if (!target) return;
      const sRect = scroller.getBoundingClientRect();
      const r = target.getBoundingClientRect();
      const top = scroller.scrollTop + (r.top - sRect.top) - (isPhone ? 12 : 20);
      scroller.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
      setSelectedBlockId(blockId);
    };
    // A hidden tab pauses animation frames, so a short timeout also runs the jump.
    let ran = false;
    const once = () => {
      if (ran) return;
      ran = true;
      run();
    };
    requestAnimationFrame(() => requestAnimationFrame(once));
    window.setTimeout(once, 120);
  };

  const jumpToEntry = (entry: OutlineEntry) => scrollToBlock(entry.blockId || null);

  /* ------------------------------------------------------------------ */
  /* PDF export                                                          */
  /* ------------------------------------------------------------------ */

  /** Stops the running PDF export, or the export book job, at its next step. */
  const handleCancelExport = () => {
    exportAbortRef.current?.abort();
    setExportProgress({ current: 0, total: 0, message: 'Cancelling export…' });
  };

  const handleExportPdf = async (settings: ExportSettings = exportSettings) => {
    if (isExporting) return;
    // Open the print window now, inside the click gesture, so popups are allowed.
    const wantsExactBrowser = settings.exportAs === 'pdf' && settings.exportMode === 'browser';
    const preopenedPrintWindow = wantsExactBrowser ? preopenPrintWindow() : null;
    let handedOffPrintWindow = false;
    const discardPreopenedPrintWindow = () => {
      if (handedOffPrintWindow || !preopenedPrintWindow) return;
      try {
        if (!preopenedPrintWindow.closed) preopenedPrintWindow.close();
      } catch {
        // ignore
      }
    };

    setExportSettings(settings);
    try {
      localStorage.setItem('exportSettings', JSON.stringify(settings));
    } catch {
      // Ignore storage errors.
    }

    // 1. Commit any open in-place editor (blur fires the editor's save).
    const active = document.activeElement as HTMLElement | null;
    const editingNow = Boolean(editingBlockIdRef.current) || Boolean(editingMeta);
    if (active && typeof active.blur === 'function' && (isTypingTarget(active) || editingNow)) {
      active.blur();
    }

    setIsExporting(true);
    const controller = new AbortController();
    exportAbortRef.current = controller;
    setExportProgress({ current: 0, total: 1, message: 'Preparing pages for export…' });

    try {
      // 2. Let the committed edit flow through pagination, fonts and measurement.
      await waitForStagingReady();

      // 3. Refuse to export a document with no words.
      const nowDoc = docRef.current;
      if (!nowDoc.rawText.trim() && nowDoc.extraBlocks.every(isEmptyExtraBlock)) {
        discardPreopenedPrintWindow();
        showNotice('Your chapter is empty — type or paste some text before exporting.');
        return;
      }

      // Exact preview match: print the same staging sheets from a clean window.
      if (wantsExactBrowser) {
        if (preopenedPrintWindow) {
          const opened = openPrintableVectorWindow(
            activeMetadata.chapterTitle || 'Textbook_Chapter',
            config.pageFormat,
            config.pageOrientation || 'portrait',
            {
              containerId: 'staging-textbook-sheet',
              pageRange: settings.pageRange,
              watermarkText: settings.watermarkText || undefined,
              includeToolbar: true,
              autoPrint: true,
              window: preopenedPrintWindow
            }
          );
          if (opened) {
            handedOffPrintWindow = true;
            showNotice('Print window opened. Choose Save as PDF.');
            return;
          }
        }
        discardPreopenedPrintWindow();
        showNotice('Popup blocked; exporting a direct PDF instead.');
      }

      const { downloadDirectPdf, downloadDirectImages } = await import('./utils/pdfExport');
      const usePrintHouse = settings.preset === 'print' || config.printCropMarks;
      const printHouse = usePrintHouse
        ? { cropMarks: true, bleedMm: config.printBleedMm ?? 3 }
        : undefined;
      const options = {
        printHouse,
        signal: controller.signal,
        quality: settings.quality,
        pageRange: settings.pageRange,
        bookmarks: settings.bookmarks,
        password: settings.password || undefined,
        watermarkText: settings.watermarkText || undefined,
        metadata: {
          author: settings.author || config.titlePageName || undefined,
          subject: settings.subject || undefined,
          keywords: settings.keywords || undefined
        }
      };

      if (settings.exportAs !== 'pdf') {
        const imageResult = await downloadDirectImages(
          activeMetadata.chapterTitle || 'Textbook_Chapter',
          settings.exportAs as PdfExportImageFormat,
          (progress: PdfExportProgress) => {
            setExportProgress({
              current: progress.currentPage,
              total: progress.totalPages,
              message: progress.message
            });
          },
          { ...options, download: true }
        );
        showNotice(`Exported ${imageResult.filenames.length} image${imageResult.filenames.length === 1 ? '' : 's'}.`);
        return;
      }

      const result = await downloadDirectPdf(
        activeMetadata.chapterTitle || 'Textbook_Chapter',
        config.pageFormat,
        (progress: PdfExportProgress) => {
          setExportProgress({
            current: progress.currentPage,
            total: progress.totalPages,
            message: progress.message
          });
        },
        config.pageOrientation || 'portrait',
        options
      );
      setPdfReadyResult(result);
    } catch (err) {
      if (err instanceof Error && err.name === 'PdfExportCancelledError') {
        showNotice('Export cancelled.');
      } else {
        console.error('PDF export failed:', err);
        showNotice('PDF export failed. Please try again.');
      }
    } finally {
      discardPreopenedPrintWindow();
      exportAbortRef.current = null;
      setIsExporting(false);
      setExportProgress(null);
    }
  };

  /** Smart quotes and dashes for the whole working document (undoable). */
  const handleSmartQuotes = () => {
    const active = document.activeElement as HTMLElement | null;
    if (active && typeof active.blur === 'function' && isTypingTarget(active)) active.blur();
    const current = docRef.current;
    const next = applySmartTypographyToDoc(current);
    if (next === current) {
      showNotice('No straight quotes to change in this chapter.');
      return;
    }
    updateDoc(next, true);
    showNotice('Smart quotes applied. Undo brings the old text back.');
  };

  /** Reflowable EPUB for e-readers: same chapter words, simple styles. */
  const handleExportEpub = async () => {
    if (isExporting) return;
    const active = document.activeElement as HTMLElement | null;
    const editingNow = Boolean(editingBlockIdRef.current) || Boolean(editingMeta);
    if (active && typeof active.blur === 'function' && (isTypingTarget(active) || editingNow)) {
      active.blur();
    }
    await nextPaint();
    await nextPaint();
    const nowDoc = docRef.current;
    if (!nowDoc.rawText.trim() && nowDoc.extraBlocks.every(isEmptyExtraBlock)) {
      showNotice('Your chapter is empty — type or paste some text before exporting.');
      return;
    }
    try {
      const epubConfig = configRef.current;
      const backText = (epubConfig.backPageText || '').trim();
      const { downloadEpub } = await import('./utils/epubExport');
      const filename = downloadEpub({
        title: activeMetadata.chapterTitle || 'Untitled chapter',
        chapterNumber: activeMetadata.chapterNumber,
        chapterSubtitle: activeMetadata.chapterSubtitle,
        blocks: blocksRef.current,
        author: (epubConfig.titlePageName || '').trim() || undefined,
        dividerStyle: epubConfig.dividerStyle,
        titlePage: epubConfig.showTitlePage
          ? {
              title: activeMetadata.chapterTitle || '',
              subtitle: activeMetadata.chapterSubtitle || '',
              name: (epubConfig.titlePageName || '').trim()
            }
          : undefined,
        backPage:
          epubConfig.backPageEnabled && backText
            ? {
                title: (epubConfig.backPageTitle || '').trim() || 'About the Author',
                text: backText
              }
            : undefined
      });
      showNotice(`EPUB downloaded: ${filename}`);
    } catch (err) {
      console.error('EPUB export failed:', err);
      showNotice('EPUB export failed. Please try again.');
    }
  };

  /* ------------------------------------------------------------------ */
  /* Derived display values                                              */
  /* ------------------------------------------------------------------ */

  const activeFormatMm = getPageDimensionsMm(config.pageFormat, config.pageOrientation || 'portrait');
  const pagePaddingCss = `${docStyle.marginsPx.top}px ${docStyle.marginsPx.right}px ${docStyle.marginsPx.bottom}px ${docStyle.marginsPx.left}px`;
  const activeOutlineKey = useMemo(() => {
    if (selectedBlockId && outline.some((e) => e.key === selectedBlockId)) return selectedBlockId;
    return 'chapter';
  }, [outline, selectedBlockId]);

  const displayTitle = activeMetadata.chapterTitle || 'Untitled chapter';
  const shownPageCount = isEmptyDoc
    ? 1
    : Math.max(1, previewPageCount || stagingPageCount || 1);

  const sharedPanelProps = {
    config,
    onChangeConfig: setConfig,
    activeTab: designTab,
    onActiveTabChange: setDesignTab,
    selectedBlock,
    onApplySelectedType: handleApplySelectedType,
    onClearSelection: handleClearSelection,
    onUpdateSelectedBlock: updateSelectedBlock,
    onReplaceImage: handleReplaceImageClick
  };

  const storageStatus: BookStorageStatus | undefined = saveInfo
    ? (() => {
        const ratio = saveInfo.textBytes / LOCAL_STORAGE_LIMIT_BYTES;
        const level: BookStorageStatus['level'] =
          saveInfo.quotaExceeded || ratio >= 1 ? 'full' : ratio >= LOCAL_STORAGE_WARN_RATIO ? 'near' : 'ok';
        return {
          textBytes: saveInfo.textBytes,
          imageBytes: saveInfo.imageBytes,
          imageCount: saveInfo.imageCount,
          level,
          imageStoreFailed
        };
      })()
    : undefined;

  const bookPanel = (
    <BookPanel
      bookName={book.name}
      chapters={book.chapters.map((chapter) => ({
        id: chapter.id,
        name: chapter.name,
        isActive: chapter.id === activeChapterId
      }))}
      isExporting={isExporting}
      storage={storageStatus}
      onRenameBook={handleRenameBook}
      onSelectChapter={(id) => selectChapter(id)}
      onAddChapter={handleAddChapter}
      onRenameChapter={handleRenameChapter}
      onDeleteChapter={handleDeleteChapter}
      onSaveBackup={handleSaveBackup}
      onOpenBackup={handleOpenBackupClick}
      localBackup={localBackup}
      onRestoreLocalBackup={() => void handleRestoreLocalBackup()}
      onExportBookPdf={() => void handleExportBookPdf()}
    />
  );

  const drawerFooter = (
    <div
      className="p-3 space-y-3"
      style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom))' }}
    >
      <div className="flex justify-center text-[11px] text-neutral-500">
        <WritingGoalBar summary={writingInfo} onGoalChange={handleGoalChange} />
      </div>

      <section
        className="rounded-xl border border-neutral-200 bg-neutral-50/60 p-3 space-y-2.5"
        aria-label="Document and file actions"
        data-drawer-file-actions
      >
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
          Files and tools
        </h3>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleImportClick}
            disabled={isImporting}
            className="min-h-[44px] px-2 rounded-lg border border-neutral-200 bg-white text-[13px] font-semibold text-neutral-700 hover:text-neutral-950 hover:border-neutral-400 disabled:opacity-50 cursor-pointer"
          >
            {isImporting ? 'Importing…' : 'Import file'}
          </button>
          <button
            type="button"
            onClick={handleNewDocument}
            className="min-h-[44px] px-2 rounded-lg border border-neutral-200 bg-white text-[13px] font-semibold text-neutral-700 hover:text-neutral-950 hover:border-neutral-400 cursor-pointer"
          >
            New document
          </button>
          <button
            type="button"
            onClick={() => void handleExportEpub()}
            disabled={isExporting}
            className="min-h-[44px] px-2 rounded-lg border border-neutral-200 bg-white text-[13px] font-semibold text-neutral-700 hover:text-neutral-950 hover:border-neutral-400 disabled:opacity-50 cursor-pointer"
          >
            Export EPUB
          </button>
          <button
            type="button"
            onClick={handleSmartQuotes}
            className="min-h-[44px] px-2 rounded-lg border border-neutral-200 bg-white text-[13px] font-semibold text-neutral-700 hover:text-neutral-950 hover:border-neutral-400 cursor-pointer"
          >
            Smart quotes
          </button>
          <button
            type="button"
            onClick={handleAddImageClick}
            className="min-h-[44px] px-2 rounded-lg border border-neutral-200 bg-white text-[13px] font-semibold text-neutral-700 hover:text-neutral-950 hover:border-neutral-400 cursor-pointer col-span-2"
          >
            Add image
          </button>
        </div>

        <div className="pt-2.5 border-t border-neutral-200">
          <button
            type="button"
            onClick={() => setDrawerLibraryOpen((prev) => !prev)}
            aria-expanded={drawerLibraryOpen}
            className="w-full flex items-center justify-between gap-2 min-h-[44px] px-1 text-[13px] font-semibold text-neutral-700 hover:text-neutral-950 cursor-pointer"
          >
            <span>Start from a template or example</span>
            <span className="text-[11px] font-medium text-neutral-500">
              {drawerLibraryOpen ? 'Hide' : 'Show'}
            </span>
          </button>
          {drawerLibraryOpen && (
            <div className="pt-1.5 space-y-3">
              <div>
                <div className="px-1 pb-1.5 text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                  Templates
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {DOCUMENT_TEMPLATES.map((template) => (
                    <button
                      key={template.id}
                      type="button"
                      onClick={() => handleLoadTemplate(template.id)}
                      title={template.description}
                      className="min-h-[44px] px-3 py-2 rounded-lg border border-neutral-200 bg-white text-[12px] font-semibold text-neutral-700 hover:text-neutral-950 hover:border-neutral-400 cursor-pointer"
                    >
                      {template.name}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="px-1 pb-1.5 text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                  Examples
                </div>
                <div className="space-y-0.5">
                  {SAMPLE_CHAPTERS.map((sample) => (
                    <button
                      key={sample.id}
                      type="button"
                      onClick={() => handleLoadSample(sample.id)}
                      className="w-full text-left px-3 py-2.5 min-h-[48px] rounded-lg hover:bg-neutral-50 active:bg-neutral-100 cursor-pointer block"
                    >
                      <span className="block text-xs font-semibold text-neutral-800 truncate">
                        {sample.name}
                      </span>
                      <span className="block text-[11px] text-neutral-400 truncate">{sample.field}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );

  /* ------------------------------------------------------------------ */
  /* Render                                                              */
  /* ------------------------------------------------------------------ */

  return (
    <div
      className="flex flex-col h-screen h-[100dvh] w-full bg-white text-neutral-900 overflow-hidden font-sans app-viewport"
      style={
        {
          '--print-page-width': `${activeFormatMm.width}mm`,
          '--print-page-height': `${activeFormatMm.height}mm`,
          '--tb-page-bg': docStyle.pageBg,
          '--tb-page-padding': pagePaddingCss
        } as React.CSSProperties
      }
    >
      <style>{`@media print { @page { size: ${activeFormatMm.width}mm ${activeFormatMm.height}mm; margin: 0; } }`}</style>

      <TopBar
        title={displayTitle}
        outlineVisible={outlineVisible}
        onToggleOutline={() => setOutlineVisible((prev) => !prev)}
        designVisible={designPanelVisible}
        onToggleDesign={() => setDesignPanelVisible((prev) => !prev)}
        onOpenDrawer={openDrawer}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onLoadSample={handleLoadSample}
        onLoadTemplate={handleLoadTemplate}
        onImportClick={handleImportClick}
        onNewDocument={handleNewDocument}
        onExportPdf={() => setExportOptionsOpen(true)}
        onExportEpub={() => void handleExportEpub()}
        onSmartQuotes={handleSmartQuotes}
        isExporting={isExporting}
        isImporting={isImporting}
        searchOpen={findOpen}
        onToggleSearch={() => setFindOpen((prev) => !prev)}
        searchBar={
          findOpen ? (
            <FindReplaceBar
              text={doc.rawText}
              onReplaceText={handleFindReplace}
              onJumpToMatch={handleFindJump}
              onClose={() => setFindOpen(false)}
            />
          ) : null
        }
      />

      <main className="flex-1 flex overflow-hidden min-h-0 relative">
        {/* Desktop left: outline */}
        {isDesktop && outlineVisible && (
          <aside className="w-60 shrink-0 border-r border-neutral-200/80 bg-white no-print min-h-0">
            <OutlinePanel
              entries={outline}
              activeKey={activeOutlineKey}
              onJump={jumpToEntry}
              onCollapse={() => setOutlineVisible(false)}
              top={bookPanel}
            />
          </aside>
        )}

        {/* Centre: the page is the working document */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0">
          <WorkspaceCanvas
            metadata={activeMetadata}
            blocks={blocks}
            config={config}
            docStyle={docStyle}
            boxMenu={boxMenu}
            scrollRef={scrollRef}
            zoomPercent={effectiveZoom}
            isPhone={isPhone}
            fitMode={fitMode}
            onFitZoomChange={setFitZoom}
            onPinchZoom={handlePinchZoom}
            onPageCountChange={setPreviewPageCount}
            onBlockTypeChoice={handleBlockTypeChoice}
            editing={editingHooks}
            previewDevice={previewDevice}
            blankRectoPage={previewBlankRecto}
            isEmptyDoc={isEmptyDoc}
            resetKey={resetKey}
            onEmptyDraftCommit={handleEmptyDraftCommit}
            onEmptyTypingChange={setEmptyTyping}
            onPasteDocument={handlePasteDocument}
            onLoadSample={handleLoadSample}
            onLoadTemplate={handleLoadTemplate}
            onBackgroundClick={handleBackgroundClick}
          />

          {/* Desktop status bar: page count + zoom */}
          {isDesktop && (
            <footer className="shrink-0 min-h-9 px-4 py-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 whitespace-nowrap bg-white border-t border-neutral-200/80 text-[11px] text-neutral-500 no-print">
              {/* Left: writing stats */}
              <div className="flex items-center gap-3">
                <WritingGoalBar summary={writingInfo} onGoalChange={handleGoalChange} />
                <span className="w-px h-4 bg-neutral-200" aria-hidden="true" />
                <span data-testid="page-count" data-preview-pages={previewPageCount} data-staging-pages={stagingPageCount}>
                  {shownPageCount} page{shownPageCount === 1 ? '' : 's'}
                </span>
              </div>

              {/* Centre: view and zoom */}
              <div className="flex items-center gap-2 rounded-lg bg-neutral-50 border border-neutral-200/70 px-1.5 py-0.5">
                <div className="flex items-center gap-0.5" role="group" aria-label="Preview device">
                  {(
                    [
                      { id: 'pages', label: 'Pages', title: 'Print pages' },
                      { id: 'tablet', label: 'Tablet', title: 'Tablet preview' },
                      { id: 'phone', label: 'Phone', title: 'Phone preview' }
                    ] as const
                  ).map((device) => (
                    <button
                      key={device.id}
                      type="button"
                      onClick={() => setPreviewDevice(device.id)}
                      aria-pressed={previewDevice === device.id}
                      title={device.title}
                      className={`px-1.5 py-0.5 rounded cursor-pointer transition-colors ${
                        previewDevice === device.id
                          ? 'font-bold text-neutral-900 bg-white shadow-xs'
                          : 'hover:text-neutral-900 hover:bg-white/70'
                      }`}
                    >
                      {device.label}
                    </button>
                  ))}
                </div>
                <span className="w-px h-4 bg-neutral-200" aria-hidden="true" />
                <button
                  type="button"
                  onClick={() => setFitMode(true)}
                  aria-pressed={fitMode}
                  className={`px-1.5 py-0.5 rounded cursor-pointer transition-colors ${
                    fitMode
                      ? 'font-bold text-neutral-900 bg-white shadow-xs'
                      : 'hover:text-neutral-900 hover:bg-white/70'
                  }`}
                >
                  Fit width
                </button>
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => zoomBy(-10)}
                    title="Zoom out"
                    aria-label="Zoom out"
                    disabled={!fitMode && manualZoom <= ZOOM_MIN}
                    className="w-6 h-6 inline-flex items-center justify-center rounded hover:bg-white hover:text-neutral-900 disabled:opacity-35 disabled:hover:bg-transparent cursor-pointer"
                  >
                    −
                  </button>
                  <span className="w-9 text-center tabular-nums font-semibold text-neutral-700" data-testid="zoom-value">
                    {effectiveZoom}%
                  </span>
                  <button
                    type="button"
                    onClick={() => zoomBy(10)}
                    title="Zoom in"
                    aria-label="Zoom in"
                    disabled={!fitMode && manualZoom >= ZOOM_MAX}
                    className="w-6 h-6 inline-flex items-center justify-center rounded hover:bg-white hover:text-neutral-900 disabled:opacity-35 disabled:hover:bg-transparent cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Right: add to the page */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={addBlock}
                  title="Add a new paragraph block"
                  aria-label="Add block"
                  data-testid="desktop-add-block"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md font-semibold text-neutral-600 hover:text-neutral-950 hover:bg-neutral-100 cursor-pointer transition-colors"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add block</span>
                </button>
                <button
                  type="button"
                  onClick={handleAddImageClick}
                  title="Add a local image"
                  aria-label="Add image"
                  data-testid="add-image"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md font-semibold text-neutral-600 hover:text-neutral-950 hover:bg-neutral-100 cursor-pointer transition-colors"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add image</span>
                </button>
              </div>
            </footer>
          )}
        </div>

        {/* Desktop right: permanent design panel */}
        {isDesktop && designPanelVisible && (
          <aside
            className="w-[340px] xl:w-[360px] shrink-0 border-l border-neutral-200/80 bg-white no-print h-full min-h-0 overflow-hidden"
            aria-label="Design"
            data-design-panel
          >
            <DesignPanel {...sharedPanelProps} />
          </aside>
        )}
      </main>

      {/* Phone zoom bar: only when zoomed in/out (pinch or buttons) */}
      {isPhone && !fitMode && (
        <div
          className="shrink-0 flex items-center justify-center gap-2 h-12 px-3 bg-white border-t border-neutral-200/90 text-xs text-neutral-600 no-print"
          aria-label="Zoom"
          data-phone-zoom-bar
        >
          <button
            type="button"
            onClick={() => zoomBy(-10)}
            disabled={manualZoom <= ZOOM_MIN}
            aria-label="Zoom out"
            className="w-11 h-11 inline-flex items-center justify-center rounded-lg hover:bg-neutral-100 disabled:opacity-35 cursor-pointer touch-manipulation"
          >
            <span className="text-lg font-semibold leading-none">−</span>
          </button>
          <span className="w-12 text-center tabular-nums font-semibold text-neutral-900" data-testid="zoom-value">
            {effectiveZoom}%
          </span>
          <button
            type="button"
            onClick={() => zoomBy(10)}
            disabled={manualZoom >= ZOOM_MAX}
            aria-label="Zoom in"
            className="w-11 h-11 inline-flex items-center justify-center rounded-lg hover:bg-neutral-100 disabled:opacity-35 cursor-pointer touch-manipulation"
          >
            <Plus className="w-4 h-4" />
          </button>
          <span aria-hidden="true" className="text-neutral-300">·</span>
          <button
            type="button"
            onClick={() => setFitMode(true)}
            className="min-h-[44px] px-2 rounded-lg text-xs font-semibold text-neutral-700 hover:bg-neutral-100 cursor-pointer touch-manipulation"
          >
            Fit width
          </button>
        </div>
      )}

      {/* Phone bottom bar */}
      {isPhone && (
        <nav
          className="shrink-0 bg-white border-t border-neutral-200/90 grid grid-cols-3 z-30 no-print"
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
          aria-label="Workspace"
        >
          <button
            type="button"
            onClick={openDrawer}
            className="min-h-[56px] flex flex-col items-center justify-center gap-0.5 py-2 text-neutral-600 active:bg-neutral-100 cursor-pointer touch-manipulation"
            aria-label="Outline and document menu"
          >
            <ListTree className="w-5 h-5" />
            <span className="text-[11px] font-semibold">Outline</span>
          </button>
          <button
            type="button"
            onClick={openSheet}
            className={`min-h-[56px] flex flex-col items-center justify-center gap-0.5 py-2 active:bg-neutral-100 cursor-pointer touch-manipulation ${
              sheetOpen ? 'text-neutral-950 font-bold' : 'text-neutral-600'
            }`}
            aria-label="Design"
          >
            <SlidersHorizontal className="w-5 h-5" />
            <span className="text-[11px] font-semibold">Design</span>
          </button>
          <button
            type="button"
            onClick={addBlock}
            className="min-h-[56px] flex flex-col items-center justify-center gap-0.5 py-2 text-neutral-600 active:bg-neutral-100 cursor-pointer touch-manipulation"
            aria-label="Add block"
            title="Add a new paragraph block"
          >
            <Plus className="w-5 h-5" />
            <span className="text-[11px] font-semibold">Add</span>
          </button>
        </nav>
      )}

      {/* Off-screen page probes: count pages of earlier chapters for the recto rule */}
      {config.chapterStartsRecto && previousChapters.length > 0 && (
        <div id="textbook-book-probe" aria-hidden="true">
          {previousChapters.map((chapter) => (
            <ChapterPageProbe key={chapter.id} chapter={chapter} onCount={handleChapterPageCount} />
          ))}
        </div>
      )}

      {/* Off-screen export staging (no editing chrome, never visible) */}
      <div
        id="textbook-export-staging"
        className="fixed left-0 top-0 pointer-events-none opacity-[0.001] z-[-1] overflow-hidden"
        style={{
          width: `${docStyle.dimensions.width}px`,
          minHeight: `${docStyle.dimensions.height}px`,
          WebkitTextSizeAdjust: 'none',
          textSizeAdjust: 'none'
        }}
        aria-hidden="true"
      >
        <div id="staging-textbook-sheet" key={activeChapterId}>
          <TextbookRenderer
            metadata={activeMetadata}
            blocks={blocks}
            config={config}
            mode="sheets"
            onPageCountChange={setStagingPageCount}
          />
        </div>
      </div>

      {/* Phone: outline drawer */}
      {isPhone && drawerOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Outline and document menu"
        >
          <div className="ph-fade absolute inset-0 bg-black/35" onClick={closeDrawer} />
          <div
            className="ph-drawer-panel absolute inset-y-0 left-0 w-[86%] max-w-[335px] bg-white shadow-2xl flex flex-col overflow-hidden"
            style={{
              paddingTop: 'env(safe-area-inset-top)',
              maxHeight: 'var(--app-vvh, 100dvh)'
            }}
          >
            <div className="flex items-center justify-between gap-2 px-4 h-12 border-b border-neutral-100 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-6 h-6 rounded-md bg-neutral-900 text-white flex items-center justify-center shrink-0">
                  <BookOpen className="w-3.5 h-3.5" />
                </span>
                <span className="font-serif font-bold text-base text-neutral-950">PixelHint</span>
              </div>
              <button
                type="button"
                onClick={closeDrawer}
                aria-label="Close menu"
                className="w-11 h-11 inline-flex items-center justify-center rounded-lg text-neutral-500 hover:text-neutral-950 hover:bg-neutral-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain ph-drawer-scroll">
              <OutlinePanel
                entries={outline}
                activeKey={activeOutlineKey}
                onJump={jumpToEntry}
                top={bookPanel}
                footer={drawerFooter}
                pageScroll
              />
            </div>
          </div>
        </div>
      )}

      {/* Phone: design bottom sheet */}
      {isPhone && sheetOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Design"
        >
          <div className="ph-fade absolute inset-0 bg-black/25" onClick={closeSheet} />
          <div
            className="ph-sheet-panel absolute inset-x-0 bottom-0 bg-white rounded-t-2xl shadow-2xl border-t border-neutral-200 flex flex-col overflow-hidden"
            style={{
              height: 'min(76dvh, calc(var(--app-vvh, 100dvh) - 12px))',
              maxHeight: 'calc(var(--app-vvh, 100dvh) - 12px)',
              paddingBottom: 'calc(env(safe-area-inset-bottom) + var(--app-keyboard-inset, 0px))'
            }}
          >
            <div className="shrink-0 flex flex-col items-center pt-2.5 pb-2 border-b border-neutral-100">
              <div className="h-1 w-10 rounded-full bg-neutral-300 mb-2" aria-hidden="true" />
              <div className="w-full flex items-center justify-between px-4">
                <span className="text-sm font-bold text-neutral-900">Design</span>
                <button
                  type="button"
                  onClick={closeSheet}
                  aria-label="Close design panel"
                  className="w-10 h-10 -my-1.5 inline-flex items-center justify-center rounded-lg text-neutral-500 hover:text-neutral-950 hover:bg-neutral-100 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="flex-1 min-h-0 overflow-hidden">
              <DesignPanel {...sharedPanelProps} />
            </div>
          </div>
        </div>
      )}

      {/* Import report */}
      <ImportReportModal
        report={importReport}
        onClose={() => setImportReport(null)}
        onJumpToBlock={handleReviewJump}
        onChangeBlockType={handleReviewType}
      />

      {/* Export progress and Cancel button */}
      <ExportProgressBar isExporting={isExporting} onCancel={handleCancelExport} />

      {/* PDF ready modal */}
      <PdfExportOptionsModal
        isOpen={exportOptionsOpen}
        initial={exportSettings}
        onClose={() => setExportOptionsOpen(false)}
        onExport={(settings) => {
          setExportOptionsOpen(false);
          handleExportPdf(settings);
        }}
      />

      <PdfReadyModal
        isOpen={Boolean(pdfReadyResult)}
        onClose={() => setPdfReadyResult(null)}
        pdfBlob={pdfReadyResult?.blob || null}
        pdfUrl={pdfReadyResult?.blobUrl || null}
        filename={pdfReadyResult?.filename || 'Textbook_Chapter.pdf'}
        chapterTitle={activeMetadata.chapterTitle}
        totalPages={pdfReadyResult?.totalPages}
        warnings={pdfReadyResult?.warnings}
      />

      {/* Phone: take a photo or choose one from the photo library */}
      {imageSourceOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-end justify-center bg-black/35 no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Add a picture"
          onClick={() => {
            setImageSourceOpen(false);
            replaceTargetRef.current = null;
          }}
        >
          <div
            className="ph-sheet-panel w-full max-w-md rounded-t-2xl bg-white p-4 shadow-2xl"
            style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom))' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-neutral-300" aria-hidden="true" />
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className="text-sm font-bold text-neutral-900">
                {replaceTargetRef.current ? 'Replace picture' : 'Add a picture'}
              </span>
              <button
                type="button"
                onClick={() => {
                  setImageSourceOpen(false);
                  replaceTargetRef.current = null;
                }}
                aria-label="Cancel"
                className="w-10 h-10 -my-1.5 inline-flex items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid gap-2">
              <button
                type="button"
                onClick={() => pickImageSource('camera', replaceTargetRef.current)}
                className="min-h-[52px] px-4 inline-flex items-center gap-3 rounded-xl bg-neutral-900 text-white text-sm font-semibold hover:bg-neutral-800 cursor-pointer touch-manipulation"
              >
                <Camera className="w-5 h-5 shrink-0" />
                <span>Take a photo</span>
              </button>
              <button
                type="button"
                onClick={() => pickImageSource('library', replaceTargetRef.current)}
                className="min-h-[52px] px-4 inline-flex items-center gap-3 rounded-xl border border-neutral-200 bg-white text-sm font-semibold text-neutral-800 hover:bg-neutral-50 cursor-pointer touch-manipulation"
              >
                <ImagePlus className="w-5 h-5 shrink-0 text-neutral-600" />
                <span>Choose from photos</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hidden image input */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        data-testid="image-input"
        onChange={(e) => {
          const file = e.target.files?.[0];
          void handleImagePicked(file);
        }}
      />

      {/* Hidden camera input (capture opens the camera on phones) */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        data-testid="camera-input"
        onChange={(e) => {
          const file = e.target.files?.[0];
          const targetId = replaceTargetRef.current;
          replaceTargetRef.current = null;
          if (targetId) void handleReplaceImagePicked(file, targetId);
          else void handleImagePicked(file);
        }}
      />

      {/* Hidden replace-image input */}
      <input
        ref={replaceImageInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        data-testid="replace-image-input"
        onChange={(e) => {
          const file = e.target.files?.[0];
          const targetId = replaceTargetRef.current;
          replaceTargetRef.current = null;
          void handleReplaceImagePicked(file, targetId);
        }}
      />

      {/* Hidden backup input */}
      <input
        ref={backupInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          void handleBackupPicked(file);
        }}
      />

      {/* Hidden import input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".docx,.md,.markdown,.txt,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          void handleFilePicked(file);
        }}
      />

      {/* Quick tour, first run only */}
      {tourOpen && <TourCard onClose={closeTour} />}

      {/* Quiet notice toast */}
      {notice && (
        <div
          role="status"
          className="fixed left-1/2 -translate-x-1/2 bottom-20 lg:bottom-14 z-[70] max-w-[88vw] rounded-full bg-neutral-900 text-white text-xs font-semibold px-4 py-2 shadow-xl text-center"
        >
          {notice}
        </div>
      )}
    </div>
  );
}
