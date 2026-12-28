import { TextbookConfig } from '../types';
import { createDefaultConfig } from './chapterStorage';

export const QUICK_SETS_STORAGE_KEY = 'pixelhint:quick-sets:v1';

/** A named set of design options the user picked (only fields that differ from the defaults). */
export interface QuickSet {
  id: string;
  name: string;
  savedAt: number;
  options: Partial<TextbookConfig>;
}

function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

/** Keeps only the options that differ from the starting defaults. */
export function pickChangedOptions(
  config: TextbookConfig,
  base: TextbookConfig = createDefaultConfig()
): Partial<TextbookConfig> {
  const picked: Record<string, unknown> = {};
  (Object.keys(config) as Array<keyof TextbookConfig>).forEach((key) => {
    const value = config[key];
    if (value === undefined) return;
    if (!sameValue(value, base[key])) {
      picked[key] = value;
    }
  });
  return picked as Partial<TextbookConfig>;
}

/** Smart apply: change only the saved options; everything else stays as it is now. */
export function applyQuickSet(config: TextbookConfig, set: QuickSet): TextbookConfig {
  return { ...config, ...set.options };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function sanitizeQuickSets(input: unknown): QuickSet[] {
  if (!Array.isArray(input)) return [];
  const sets: QuickSet[] = [];
  for (const item of input) {
    if (!isRecord(item)) continue;
    if (typeof item.id !== 'string' || typeof item.name !== 'string') continue;
    const options = isRecord(item.options) ? (item.options as Partial<TextbookConfig>) : {};
    sets.push({
      id: item.id,
      name: item.name.trim() || 'My set',
      savedAt: typeof item.savedAt === 'number' ? item.savedAt : Date.now(),
      options
    });
  }
  return sets;
}

export function loadQuickSets(): QuickSet[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(QUICK_SETS_STORAGE_KEY);
    if (!raw) return [];
    return sanitizeQuickSets(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveQuickSets(sets: QuickSet[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(QUICK_SETS_STORAGE_KEY, JSON.stringify(sets));
  } catch {
    // Storage may be unavailable (private mode); sets still work this session.
  }
}
