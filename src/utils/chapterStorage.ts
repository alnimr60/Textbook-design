import {
  BlockEditMap,
  BlockOverrideMap,
  BoxSettings,
  ChapterMetadata,
  ParsedBlock,
  PasteHint,
  StyleOverrides,
  TextbookConfig
} from '../types';
import { FONT_PAIRS, PAGE_SPECS, PAPER_TONES, TABLE_STYLES, THEMES } from './themeData';
import { DEFAULT_LAYOUT_SETTINGS, sanitizeLayoutSettings } from './layoutRules';

/** Everything that belongs to the working document and takes part in undo/redo. */
export interface ChapterDocState {
  rawText: string;
  manualMetadata: Partial<ChapterMetadata>;
  blockOverrides: BlockOverrideMap;
  blockEdits: BlockEditMap;
  /** Blocks added by the user ("Add block"); appended after the parsed blocks. */
  extraBlocks: ParsedBlock[];
  pasteHints: PasteHint[];
  autoDetect: boolean;
  /** User block order, as stable block keys. Missing means the natural order. */
  blockOrder?: string[];
}

/** Keeps a hidden chapter badge (for example a CV template) when new text is imported. */
export function importManualMetadata(
  previous: Partial<ChapterMetadata>
): Partial<ChapterMetadata> | undefined {
  return previous.chapterNumber === '' ? { chapterNumber: '' } : undefined;
}

export function createEmptyDoc(): ChapterDocState {
  return {
    rawText: '',
    manualMetadata: {},
    blockOverrides: {},
    blockEdits: {},
    extraBlocks: [],
    pasteHints: [],
    autoDetect: true
  };
}

export function createDefaultConfig(): TextbookConfig {
  return {
    theme: 'oxford-classic',
    pageFormat: 'A4',
    pageOrientation: 'portrait',
    columnLayout: 'single-column',
    fontFamily: 'garamond',
    fontSize: 'base',
    enableDropCap: true,
    enableRunningHeader: true,
    enableRunningFooter: true,
    enableSectionNumbers: true,
    textAlignment: 'justify',
    showDecorators: true,
    showTableOfContents: false,
    hideChapterHeading: false,
    showTitlePage: false,
    titlePageName: '',
    backPageEnabled: false,
    backPageTitle: '',
    backPageText: '',
    dividerStyle: 'ornament',
    mirrorMargins: false,
    boxes: {},
    layout: { ...DEFAULT_LAYOUT_SETTINGS }
  };
}

export const CHAPTER_STORAGE_KEY = 'pixelhint:chapter-doc:v1';

interface SavedChapter {
  version: 1;
  savedAt: number;
  doc: ChapterDocState;
  config: TextbookConfig;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function oneOf<T extends string>(value: unknown, allowed: readonly string[], fallback: T): T {
  return typeof value === 'string' && allowed.includes(value) ? (value as T) : fallback;
}

export function sanitizeDoc(input: unknown): ChapterDocState {
  const empty = createEmptyDoc();
  if (!isRecord(input)) return empty;

  const manualMetadata: Partial<ChapterMetadata> = {};
  if (isRecord(input.manualMetadata)) {
    for (const key of ['chapterNumber', 'chapterTitle', 'chapterSubtitle'] as const) {
      if (typeof input.manualMetadata[key] === 'string') {
        manualMetadata[key] = input.manualMetadata[key] as string;
      }
    }
  }

  const blockOverrides: BlockOverrideMap = {};
  if (isRecord(input.blockOverrides)) {
    for (const [key, value] of Object.entries(input.blockOverrides)) {
      if (typeof value === 'string') blockOverrides[key] = value as BlockOverrideMap[string];
    }
  }

  const blockEdits: BlockEditMap = {};
  if (isRecord(input.blockEdits)) {
    for (const [key, value] of Object.entries(input.blockEdits)) {
      if (isRecord(value)) blockEdits[key] = value as Partial<ParsedBlock>;
    }
  }

  const extraBlocks = Array.isArray(input.extraBlocks)
    ? (input.extraBlocks.filter(
        (b) => isRecord(b) && typeof b.id === 'string' && typeof b.type === 'string'
      ) as unknown as ParsedBlock[])
    : [];

  const pasteHints = Array.isArray(input.pasteHints)
    ? (input.pasteHints.filter(
        (h) => isRecord(h) && typeof h.plainText === 'string' && typeof h.formattedText === 'string'
      ) as unknown as PasteHint[])
    : [];

  const blockOrder = Array.isArray(input.blockOrder)
    ? input.blockOrder.filter((key): key is string => typeof key === 'string' && key.length > 0)
    : undefined;

  return {
    rawText: typeof input.rawText === 'string' ? input.rawText : '',
    manualMetadata,
    blockOverrides,
    blockEdits,
    extraBlocks,
    pasteHints,
    autoDetect: input.autoDetect !== false,
    ...(blockOrder && blockOrder.length > 0 ? { blockOrder } : {})
  };
}

export function sanitizeConfig(input: unknown): TextbookConfig {
  const fallback = createDefaultConfig();
  if (!isRecord(input)) return fallback;

  const theme = oneOf(
    input.theme,
    Object.keys(THEMES),
    fallback.theme
  );
  const boxes: BoxSettings = isRecord(input.boxes) ? (input.boxes as unknown as BoxSettings) : {};
  const styleOverrides: StyleOverrides = isRecord(input.styleOverrides)
    ? (input.styleOverrides as StyleOverrides)
    : {};

  return {
    theme: theme as TextbookConfig['theme'],
    pageFormat: oneOf(input.pageFormat, Object.keys(PAGE_SPECS), fallback.pageFormat) as TextbookConfig['pageFormat'],
    pageOrientation: oneOf(input.pageOrientation, ['portrait', 'landscape'], fallback.pageOrientation || 'portrait') as TextbookConfig['pageOrientation'],
    columnLayout: oneOf(
      input.columnLayout,
      ['single-column', 'two-column', 'margin-layout'],
      fallback.columnLayout
    ) as TextbookConfig['columnLayout'],
    fontFamily: oneOf(input.fontFamily, FONT_PAIRS.map((f) => f.id), fallback.fontFamily) as TextbookConfig['fontFamily'],
    fontSize: oneOf(input.fontSize, ['sm', 'base', 'lg'], fallback.fontSize) as TextbookConfig['fontSize'],
    enableDropCap: input.enableDropCap !== false,
    enableRunningHeader: input.enableRunningHeader !== false,
    enableRunningFooter: input.enableRunningFooter !== false,
    enableSectionNumbers: input.enableSectionNumbers !== false,
    textAlignment: oneOf(
      input.textAlignment,
      ['left', 'justify'],
      fallback.textAlignment
    ) as TextbookConfig['textAlignment'],
    showDecorators: input.showDecorators !== false,
    paperTone: oneOf(input.paperTone, PAPER_TONES.map((p) => p.id), 'warm-ivory') as TextbookConfig['paperTone'],
    tableStyle: oneOf(input.tableStyle, TABLE_STYLES.map((t) => t.id), 'booktabs') as TextbookConfig['tableStyle'],
    citationStyle: oneOf(
      input.citationStyle,
      ['superscript', 'pill', 'bracket', 'hidden'],
      'superscript'
    ) as TextbookConfig['citationStyle'],
    accentColor: typeof input.accentColor === 'string' ? input.accentColor : undefined,
    showTableOfContents: input.showTableOfContents === true,
    hideChapterHeading: input.hideChapterHeading === true,
    showTitlePage: input.showTitlePage === true,
    titlePageName: typeof input.titlePageName === 'string' ? input.titlePageName : '',
    backPageEnabled: input.backPageEnabled === true,
    backPageTitle: typeof input.backPageTitle === 'string' ? input.backPageTitle : '',
    backPageText: typeof input.backPageText === 'string' ? input.backPageText : '',
    dividerStyle: oneOf(
      input.dividerStyle,
      ['ornament', 'stars', 'dots', 'rule', 'blank'],
      'ornament'
    ) as TextbookConfig['dividerStyle'],
    mirrorMargins: input.mirrorMargins === true,
    chapterStartsRecto: input.chapterStartsRecto === true,
    frontMatterRoman: input.frontMatterRoman === true,
    printCropMarks: input.printCropMarks === true,
    printBleedMm:
      typeof input.printBleedMm === 'number' && Number.isFinite(input.printBleedMm)
        ? Math.min(10, Math.max(0, input.printBleedMm))
        : undefined,
    styleOverrides,
    boxes,
    layout: sanitizeLayoutSettings(input.layout)
  };
}

/** Synthetic "Add block" rows that were never typed into are not worth saving. */
function dropEmptySyntheticBlocks(blocks: ParsedBlock[]): ParsedBlock[] {
  return blocks.filter(
    (b) => !b.keepEmpty || Boolean((b.rawText || '').trim()) || Boolean((b.title || '').trim())
  );
}

export function loadSavedChapter(): { doc: ChapterDocState; config: TextbookConfig } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CHAPTER_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return null;
    const doc = sanitizeDoc(parsed.doc);
    doc.extraBlocks = dropEmptySyntheticBlocks(doc.extraBlocks);
    const config = sanitizeConfig(parsed.config);
    return { doc, config };
  } catch {
    return null;
  }
}

export function saveChapter(doc: ChapterDocState, config: TextbookConfig): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: SavedChapter = {
      version: 1,
      savedAt: Date.now(),
      doc: { ...doc, extraBlocks: dropEmptySyntheticBlocks(doc.extraBlocks) },
      config
    };
    window.localStorage.setItem(CHAPTER_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Storage can be unavailable (private mode) or full; the app still works in memory.
  }
}
