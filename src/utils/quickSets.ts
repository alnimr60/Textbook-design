import { StyleOverrides, TextbookConfig } from '../types';
import { FONT_PAIRS, PAPER_TONES, TABLE_STYLES, THEMES } from './themeData';
import { DEFAULT_LAYOUT_SETTINGS, resolveLayoutSettings } from './layoutRules';
import { createDefaultConfig, sanitizeConfig } from './chapterStorage';

export const QUICK_SETS_STORAGE_KEY = 'pixelhint:quick-sets:v1';
/** Fired on window after every save so open panels can reload the list. */
export const QUICK_SETS_EVENT = 'pixelhint:quick-sets';

/**
 * What part of the design a set controls.
 * 'all' is a full look (applied as a replace). Every other scope is a part
 * (applied as a merge: only that part changes on the page).
 */
export type QuickSetScope =
  | 'all'
  | 'theme'
  | 'page'
  | 'text'
  | 'heading1'
  | 'heading2'
  | 'heading3'
  | 'boxes'
  | 'layout'
  | 'headerFooter'
  | 'tables'
  | 'citations';

export const QUICK_SET_SCOPES: QuickSetScope[] = [
  'all',
  'theme',
  'page',
  'text',
  'heading1',
  'heading2',
  'heading3',
  'boxes',
  'layout',
  'headerFooter',
  'tables',
  'citations'
];

export const QUICK_SET_SCOPE_LABELS: Record<QuickSetScope, string> = {
  all: 'Whole look',
  theme: 'Theme & colours',
  page: 'Page & layout',
  text: 'Body text',
  heading1: 'Heading 1',
  heading2: 'Heading 2',
  heading3: 'Heading 3',
  boxes: 'Boxes',
  layout: 'Page breaks & fit',
  headerFooter: 'Header & footer',
  tables: 'Table style',
  citations: 'Citation style'
};

/** A saved look (scope 'all') or a saved part of the design (other scopes). */
export interface QuickSet {
  id: string;
  name: string;
  savedAt: number;
  scope: QuickSetScope;
  /** Whole config for scope 'all'; the saved part only for the other scopes. */
  config: Partial<TextbookConfig>;
}

export interface QuickSetState {
  sets: QuickSet[];
  /** Id of the set applied last, or null for the Default look. */
  activeId: string | null;
}

const EMPTY_STATE: QuickSetState = { sets: [], activeId: null };

const FONT_SIZE_LABELS: Record<TextbookConfig['fontSize'], string> = {
  sm: 'Small text',
  base: 'Base text',
  lg: 'Large text'
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function cloneValue<T>(value: T): T {
  if (value === undefined) return value;
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Key-order independent JSON so two equal configs always compare equal. */
function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (isRecord(value)) {
    const entries = Object.keys(value)
      .filter((key) => value[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`);
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(value);
}

/** True when two designs (or two parts of a design) are the same. */
export function isSameLook(a: unknown, b: unknown): boolean {
  return stableStringify(a) === stableStringify(b);
}

function pickDefined<T extends object>(obj: T | undefined): Partial<T> {
  const out: Partial<T> = {};
  if (!obj) return out;
  for (const key of Object.keys(obj) as Array<keyof T>) {
    if (obj[key] !== undefined) out[key] = cloneValue(obj[key]);
  }
  return out;
}

/** Takes the part of the config that a scope controls. */
export function sliceConfig(config: TextbookConfig, scope: QuickSetScope): Partial<TextbookConfig> {
  const so: StyleOverrides = config.styleOverrides || {};
  switch (scope) {
    case 'text': {
      const body = pickDefined<StyleOverrides>({
        bodyFont: so.bodyFont,
        bodyFontSize: so.bodyFontSize,
        bodyLineHeight: so.bodyLineHeight,
        bodyTextColor: so.bodyTextColor
      });
      const patch: Partial<TextbookConfig> = {
        fontFamily: config.fontFamily,
        fontSize: config.fontSize,
        textAlignment: config.textAlignment,
        enableDropCap: config.enableDropCap
      };
      if (Object.keys(body).length > 0) patch.styleOverrides = body;
      return patch;
    }
    case 'heading1':
    case 'heading2':
    case 'heading3': {
      const heading = so[scope];
      if (!heading) return {};
      const styleOverrides: StyleOverrides = {};
      styleOverrides[scope] = cloneValue(heading);
      return { styleOverrides };
    }
    case 'boxes': {
      const patch: Partial<TextbookConfig> = { boxes: cloneValue(config.boxes || {}) };
      if (so.callouts && Object.keys(so.callouts).length > 0) {
        patch.styleOverrides = { callouts: cloneValue(so.callouts) };
      }
      return patch;
    }
    case 'page': {
      const patch: Partial<TextbookConfig> = {
        pageFormat: config.pageFormat,
        pageOrientation: config.pageOrientation || 'portrait',
        columnLayout: config.columnLayout
      };
      if (so.pageMargin && Object.keys(so.pageMargin).length > 0) {
        patch.styleOverrides = { pageMargin: cloneValue(so.pageMargin) };
      }
      return patch;
    }
    case 'layout': {
      return { layout: cloneValue(resolveLayoutSettings(config)) };
    }
    case 'headerFooter': {
      const patch: Partial<TextbookConfig> = {
        enableRunningHeader: config.enableRunningHeader,
        enableRunningFooter: config.enableRunningFooter
      };
      const bars: StyleOverrides = {};
      if (so.header) bars.header = cloneValue(so.header);
      if (so.footer) bars.footer = cloneValue(so.footer);
      if (Object.keys(bars).length > 0) patch.styleOverrides = bars;
      return patch;
    }
    case 'tables': {
      return { tableStyle: config.tableStyle || 'booktabs' };
    }
    case 'citations': {
      return { citationStyle: config.citationStyle || 'superscript' };
    }
    case 'theme': {
      const patch: Partial<TextbookConfig> = {
        theme: config.theme,
        paperTone: config.paperTone || 'warm-ivory'
      };
      if (config.accentColor !== undefined) patch.accentColor = config.accentColor;
      const cols = pickDefined(so.colors);
      if (Object.keys(cols).length > 0) patch.styleOverrides = { colors: cols };
      return patch;
    }
    default:
      return cloneValue(config);
  }
}

/** Merges objects deeply; arrays and plain values are replaced. */
function deepMerge(base: unknown, patch: unknown): unknown {
  if (!isRecord(patch)) return cloneValue(patch);
  const out: Record<string, unknown> = isRecord(base) ? { ...base } : {};
  for (const key of Object.keys(patch)) {
    const patchValue = patch[key];
    if (patchValue === undefined) continue;
    const baseValue = out[key];
    out[key] = isRecord(patchValue) && isRecord(baseValue)
      ? deepMerge(baseValue, patchValue)
      : cloneValue(patchValue);
  }
  return out;
}

/** Removes the values that one scope controls so they can be replaced cleanly. */
function withoutScope(current: TextbookConfig, scope: QuickSetScope): TextbookConfig {
  const next: TextbookConfig = cloneValue(current);
  const so: StyleOverrides = next.styleOverrides ? { ...next.styleOverrides } : {};
  switch (scope) {
    case 'text':
      delete so.bodyFont;
      delete so.bodyFontSize;
      delete so.bodyLineHeight;
      delete so.bodyTextColor;
      break;
    case 'heading1':
    case 'heading2':
    case 'heading3':
      delete so[scope];
      break;
    case 'boxes':
      next.boxes = {};
      delete so.callouts;
      break;
    case 'page':
      delete so.pageMargin;
      break;
    case 'layout':
      next.layout = undefined;
      break;
    case 'headerFooter':
      next.enableRunningHeader = true;
      next.enableRunningFooter = true;
      delete so.header;
      delete so.footer;
      break;
    case 'tables':
      delete next.tableStyle;
      break;
    case 'citations':
      delete next.citationStyle;
      break;
    case 'theme':
      delete next.accentColor;
      delete so.colors;
      break;
    default:
      return next;
  }
  if (Object.keys(so).length > 0) next.styleOverrides = so;
  else delete next.styleOverrides;
  return next;
}

/**
 * Whole look: replace the config with the saved one.
 * Part: replace only that part; everything else stays as it is now.
 * The old values of the part are removed first, so a saved "no override"
 * value also clears an old override.
 */
export function applyQuickSet(current: TextbookConfig, set: QuickSet): TextbookConfig {
  if (set.scope === 'all') return cloneValue(set.config) as TextbookConfig;
  return deepMerge(withoutScope(current, set.scope), set.config) as TextbookConfig;
}

/** True when the current design matches the part this set controls. */
export function doesSetMatchLook(config: TextbookConfig, set: QuickSet): boolean {
  return isSameLook(sliceConfig(config, set.scope), set.config);
}

/** Short line that tells the user what a set contains. */
export function summarizeQuickSet(set: QuickSet): string {
  const c = set.config;
  switch (set.scope) {
    case 'text': {
      const font =
        FONT_PAIRS.find((f) => f.id === c.fontFamily)?.name.split(' & ')[0] || c.fontFamily || 'Body text';
      return `${font} · ${FONT_SIZE_LABELS[c.fontSize || 'base']}`;
    }
    case 'heading1':
    case 'heading2':
    case 'heading3': {
      const heading = c.styleOverrides?.[set.scope];
      const count = heading
        ? Object.keys(heading).filter((key) => (heading as Record<string, unknown>)[key] !== undefined).length
        : 0;
      return `${QUICK_SET_SCOPE_LABELS[set.scope]} style${count > 0 ? ` · ${count} setting${count === 1 ? '' : 's'}` : ''}`;
    }
    case 'boxes': {
      const count = Object.keys(c.boxes || {}).length;
      return count > 0 ? `${count} box setting${count === 1 ? '' : 's'}` : 'Box colours and settings';
    }
    case 'page': {
      const parts = [
        c.pageFormat || 'A4',
        c.pageOrientation === 'landscape' ? 'Landscape' : 'Portrait'
      ];
      if (c.columnLayout === 'two-column') parts.push('Two columns');
      if (c.columnLayout === 'margin-layout') parts.push('Margin notes');
      return parts.join(' · ');
    }
    case 'layout': {
      const layout = { ...DEFAULT_LAYOUT_SETTINGS, ...(c.layout || {}) };
      const splitCount = [
        layout.splitParagraphs,
        layout.splitLists,
        layout.splitTrees,
        layout.splitBoxes,
        layout.splitTables,
        layout.splitQuestions,
        layout.splitCards
      ].filter(Boolean).length;
      return `${layout.pageFillPercent}% fill · ${splitCount} split rule${splitCount === 1 ? '' : 's'}`;
    }
    case 'headerFooter': {
      const parts: string[] = [];
      if (c.enableRunningHeader !== false) parts.push('Header');
      if (c.enableRunningFooter !== false) parts.push('Footer');
      return parts.length > 0 ? parts.join(' · ') : 'No running bars';
    }
    case 'tables': {
      return TABLE_STYLES.find((t) => t.id === c.tableStyle)?.name || c.tableStyle || 'Booktabs';
    }
    case 'citations': {
      const labels: Record<string, string> = {
        superscript: 'Superscript',
        pill: 'Pill',
        bracket: 'Bracket',
        hidden: 'Hidden'
      };
      return labels[c.citationStyle || 'superscript'] || 'Superscript';
    }
    case 'theme': {
      const tone = PAPER_TONES.find((p) => p.id === c.paperTone)?.name || c.paperTone;
      const themeName = THEMES[c.theme || 'oxford-classic']?.name || c.theme;
      return `${themeName}${tone ? ` · ${tone}` : ''}`;
    }
    default: {
      const full = c as TextbookConfig;
      const parts = [
        THEMES[full.theme]?.name || full.theme,
        full.pageFormat,
        FONT_SIZE_LABELS[full.fontSize] || full.fontSize
      ];
      if (full.pageOrientation === 'landscape') parts.push('Landscape');
      if (full.columnLayout === 'two-column') parts.push('Two columns');
      if (full.columnLayout === 'margin-layout') parts.push('Margin notes');
      return parts.join(' · ');
    }
  }
}

function uniqueId(sets: QuickSet[], base: string): string {
  if (!sets.some((set) => set.id === base)) return base;
  let n = 2;
  while (sets.some((set) => set.id === `${base}-${n}`)) n += 1;
  return `${base}-${n}`;
}

export function nextQuickSetName(sets: QuickSet[], scope: QuickSetScope): string {
  const taken = new Set(sets.map((set) => set.name.trim().toLowerCase()));
  const base = scope === 'all' ? `Look ${sets.length + 1}` : QUICK_SET_SCOPE_LABELS[scope];
  if (!taken.has(base.toLowerCase())) return base;
  let n = 2;
  while (taken.has(`${base} ${n}`.toLowerCase())) n += 1;
  return `${base} ${n}`;
}

/** Saves the whole look (scope 'all') or only one part of it, with an automatic name. */
export function createQuickSet(
  config: TextbookConfig,
  sets: QuickSet[],
  scope: QuickSetScope = 'all',
  now: number = Date.now()
): QuickSet {
  return {
    id: uniqueId(sets, `quick-set-${now}`),
    name: nextQuickSetName(sets, scope),
    savedAt: now,
    scope,
    config: sliceConfig(config, scope)
  };
}

function isFullConfig(input: Record<string, unknown>): boolean {
  return (
    typeof input.theme === 'string' &&
    typeof input.pageFormat === 'string' &&
    typeof input.fontFamily === 'string' &&
    typeof input.columnLayout === 'string' &&
    typeof input.fontSize === 'string'
  );
}

export function sanitizeQuickSetState(input: unknown): QuickSetState {
  if (!isRecord(input) || !Array.isArray(input.sets)) return EMPTY_STATE;
  const sets: QuickSet[] = [];
  for (const item of input.sets) {
    if (!isRecord(item)) continue;
    if (typeof item.id !== 'string' || typeof item.name !== 'string') continue;
    if (!isRecord(item.config)) continue;
    const scope: QuickSetScope =
      typeof item.scope === 'string' && (QUICK_SET_SCOPES as string[]).includes(item.scope)
        ? (item.scope as QuickSetScope)
        : 'all';
    // A whole look needs a full config; a part may be a small slice.
    if (scope === 'all' && !isFullConfig(item.config)) continue;
    sets.push({
      id: item.id,
      name: item.name.trim() || QUICK_SET_SCOPE_LABELS[scope],
      savedAt: typeof item.savedAt === 'number' ? item.savedAt : Date.now(),
      scope,
      config: item.config as Partial<TextbookConfig>
    });
  }
  const activeId =
    typeof input.activeId === 'string' && sets.some((set) => set.id === input.activeId)
      ? input.activeId
      : null;
  return { sets, activeId };
}

export const QUICK_SET_FILE_TYPE = 'pixelhint-quick-sets';

/** A plain JSON file that carries style sets to another person (team styles). */
export function serializeQuickSets(sets: QuickSet[]): string {
  return JSON.stringify(
    {
      type: QUICK_SET_FILE_TYPE,
      version: 1,
      sets: sets.map(({ id, name, savedAt, scope, config }) => ({
        id,
        name,
        savedAt,
        scope,
        config
      }))
    },
    null,
    2
  );
}

/**
 * Reads style sets from a shared file and adds them to the current list.
 * Bad files throw an Error with a clear message. Clashing ids get a new id.
 * A set that is already in the list (same name, scope and design) is skipped.
 */
export function parseQuickSetsFile(text: string, existing: QuickSet[] = []): QuickSet[] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('This file is not a PixelHint style file.');
  }
  if (!isRecord(data)) throw new Error('This file is not a PixelHint style file.');
  if (data.type !== undefined && data.type !== QUICK_SET_FILE_TYPE) {
    throw new Error('This file is not a PixelHint style file.');
  }
  const rawSets = Array.isArray(data.sets) ? data.sets : Array.isArray(data) ? data : null;
  if (!rawSets) throw new Error('This file is not a PixelHint style file.');

  const parsed = sanitizeQuickSetState({ sets: rawSets }).sets;
  if (parsed.length === 0) throw new Error('No style sets were found in this file.');

  const added: QuickSet[] = [];
  const seen = [...existing];
  for (const set of parsed) {
    const duplicate = seen.some(
      (other) =>
        other.name.trim().toLowerCase() === set.name.trim().toLowerCase() &&
        other.scope === set.scope &&
        isSameLook(other.config, set.config)
    );
    if (duplicate) continue;
    const id = uniqueId(seen, set.id);
    // A shared file can come from anywhere, so clean the design values before use.
    const safeConfig = sliceConfig(
      sanitizeConfig({ ...createDefaultConfig(), ...set.config }),
      set.scope
    );
    const copy: QuickSet = { ...set, id, savedAt: Date.now(), config: safeConfig };
    seen.push(copy);
    added.push(copy);
  }
  return added;
}

export function loadQuickSetState(): QuickSetState {
  if (typeof window === 'undefined') return EMPTY_STATE;
  try {
    const raw = window.localStorage.getItem(QUICK_SETS_STORAGE_KEY);
    if (!raw) return EMPTY_STATE;
    return sanitizeQuickSetState(JSON.parse(raw));
  } catch {
    return EMPTY_STATE;
  }
}

export function saveQuickSetState(state: QuickSetState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      QUICK_SETS_STORAGE_KEY,
      JSON.stringify({ version: 1, activeId: state.activeId, sets: state.sets })
    );
    window.dispatchEvent(new Event(QUICK_SETS_EVENT));
  } catch {
    // Storage may be unavailable (private mode); sets still work this session.
  }
}

/** Changes only the active pointer, e.g. after applying a set from the right-click menu. */
export function markActiveQuickSet(activeId: string | null): void {
  const state = loadQuickSetState();
  saveQuickSetState({ sets: state.sets, activeId });
}
