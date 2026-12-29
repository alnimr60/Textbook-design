import { LayoutSettings, TextbookConfig } from '../types';

/** Starting values for the page-break rules. Every value can be changed in the Page tab. */
export const DEFAULT_LAYOUT_SETTINGS: LayoutSettings = {
  pageFillPercent: 85,
  keepHeadingsWithNext: true,
  splitParagraphs: true,
  splitLists: true,
  splitTrees: true,
  splitBoxes: true,
  splitTables: true,
  splitQuestions: true,
  splitCards: true,
  avoidWidows: true
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function sanitizeLayoutSettings(input: unknown): LayoutSettings {
  if (!isRecord(input)) return { ...DEFAULT_LAYOUT_SETTINGS };
  const rawFill = typeof input.pageFillPercent === 'number' && Number.isFinite(input.pageFillPercent)
    ? input.pageFillPercent
    : DEFAULT_LAYOUT_SETTINGS.pageFillPercent;
  return {
    pageFillPercent: Math.min(100, Math.max(60, Math.round(rawFill))),
    keepHeadingsWithNext: input.keepHeadingsWithNext !== false,
    splitParagraphs: input.splitParagraphs !== false,
    splitLists: input.splitLists !== false,
    splitTrees: input.splitTrees !== false,
    splitBoxes: input.splitBoxes !== false,
    splitTables: input.splitTables !== false,
    splitQuestions: input.splitQuestions !== false,
    splitCards: input.splitCards !== false,
    avoidWidows: input.avoidWidows !== false
  };
}

/** Full settings for a config, with saved values over the defaults. */
export function resolveLayoutSettings(config: Pick<TextbookConfig, 'layout'>): LayoutSettings {
  const saved = config.layout;
  if (!saved) return { ...DEFAULT_LAYOUT_SETTINGS };
  return {
    pageFillPercent:
      typeof saved.pageFillPercent === 'number' && Number.isFinite(saved.pageFillPercent)
        ? Math.min(100, Math.max(60, Math.round(saved.pageFillPercent)))
        : DEFAULT_LAYOUT_SETTINGS.pageFillPercent,
    keepHeadingsWithNext: saved.keepHeadingsWithNext !== false,
    splitParagraphs: saved.splitParagraphs !== false,
    splitLists: saved.splitLists !== false,
    splitTrees: saved.splitTrees !== false,
    splitBoxes: saved.splitBoxes !== false,
    splitTables: saved.splitTables !== false,
    splitQuestions: saved.splitQuestions !== false,
    splitCards: saved.splitCards !== false,
    avoidWidows: saved.avoidWidows !== false
  };
}
