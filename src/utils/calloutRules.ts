import { BoxSettings, CalloutType, CustomCalloutBox } from '../types';

export const CALLOUT_TYPE_ORDER: CalloutType[] = [
  'note',
  'definition',
  'key-takeaway',
  'example',
  'case-study',
  'warning',
  'theorem',
  'summary',
  'so-what'
];

export const BUILTIN_BOX_LABELS: Record<CalloutType, string> = {
  note: 'Note',
  definition: 'Definition',
  'key-takeaway': 'Key takeaway',
  example: 'Example',
  'case-study': 'Case study',
  warning: 'Warning',
  theorem: 'Theorem',
  summary: 'Summary',
  'so-what': 'So what?'
};

export const DEFAULT_BOX_TRIGGERS: Record<CalloutType, string[]> = {
  note: ['note', 'tip', 'observation', 'insight', 'sidebar', 'remark', 'reminder'],
  definition: ['definition', 'def', 'term', 'meaning', 'key definition'],
  'key-takeaway': ['key takeaway', 'takeaway', 'key point', 'key points', 'key concept', 'core idea', 'main point'],
  example: ['example', 'worked example', 'illustration'],
  'case-study': ['case study', 'in practice', 'real world example'],
  warning: ['warning', 'caution', 'important', 'careful', 'watch out', 'pitfall', 'common mistake'],
  theorem: ['theorem', 'lemma', 'proposition', 'corollary', 'axiom', 'law'],
  summary: ['summary', 'chapter summary', 'key findings', 'in short', 'bottom line'],
  // Kept available, but off until the user enables it or adds a custom box.
  'so-what': ['so what', 'so what factor', 'the so what factor', 'so-what', 'clinical factor']
};

/**
 * Labels that came from the old AI-study workflow. They stay plain text unless the
 * user explicitly adds them as a trigger or custom box. "Key takeaway" is general
 * enough to remain a default.
 */
export const LEGACY_EXCLUDED_LABELS: string[] = [
  'so what',
  'so what factor',
  'the so what factor',
  'clinical factor',
  'board pearl',
  'exam trap',
  'clinical trap',
  'clinical pearl',
  'high yield pearl',
  'high-yield pearl',
  'memorize',
  'high yield'
];

const RESERVED_LABEL_FIRST_WORDS = new Set([
  'table', 'tabular', 'figure', 'fig', 'chart', 'diagram', 'graph', 'source', 'question',
  'questions', 'q', 'mcq', 'mcqs', 'answer', 'answers', 'explanation', 'rationale', 'hint',
  'solution', 'step', 'steps', 'phase', 'stage', 'formula', 'equation', 'lead', 'stat',
  'metric', 'pullquote', 'quote', 'matching', 'match', 'exercise', 'problem', 'chapter',
  'part', 'section', 'unit', 'topic', 'module', 'lecture', 'lesson', 'example', 'case'
]);

export interface ResolvedCalloutRule {
  /** Built-in type id, or `custom:<id>`. */
  id: string;
  /** Built-in type used for the icon when there is no explicit icon override. */
  type: CalloutType;
  icon: string;
  /** Fixed title. Empty means the typed label becomes the box title. */
  fixedTitle: string;
  triggers: string[];
  custom: boolean;
}

export interface ResolvedCalloutConfig {
  autoBoxLabels: boolean;
  rules: ResolvedCalloutRule[];
}

export interface CalloutLabelMatch {
  /** Built-in type used for icon/style fallback. */
  type: CalloutType;
  styleId: string;
  title: string;
  remainingInlineText: string;
  custom: boolean;
}

export function normalizeLabelKey(label: string): string {
  return (label || '')
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[?!.:—–\-_/]+/g, ' ')
    .replace(/['"]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitTriggerList(triggers: string[] | undefined): string[] {
  return (triggers || []).map(normalizeLabelKey).filter(Boolean);
}

function cleanCustomBox(box: CustomCalloutBox, index: number): CustomCalloutBox | null {
  const title = (box.title || '').trim();
  const triggers = (box.triggers || []).map((t) => t.trim()).filter(Boolean);
  if (!title && triggers.length === 0) return null;
  const baseType: CalloutType = CALLOUT_TYPE_ORDER.includes(box.baseType) ? box.baseType : 'note';
  return {
    ...box,
    id: box.id || `custom-${index + 1}`,
    title: title || triggers[0] || 'Note',
    triggers,
    baseType
  };
}

/** Turns user box settings into deterministic label-matching rules. */
export function resolveCalloutConfig(boxes?: BoxSettings): ResolvedCalloutConfig {
  const autoBoxLabels = boxes?.autoBoxLabels !== false;
  const rules: ResolvedCalloutRule[] = [];

  // Custom boxes win over built-in triggers when the same words are used.
  for (const raw of boxes?.custom || []) {
    const box = cleanCustomBox(raw, rules.length);
    if (!box) continue;
    rules.push({
      id: `custom:${box.id}`,
      type: box.baseType,
      icon: box.icon || '',
      fixedTitle: box.title,
      triggers: splitTriggerList(box.triggers),
      custom: true
    });
  }

  for (const type of CALLOUT_TYPE_ORDER) {
    const setting = boxes?.builtin?.[type] || {};
    const explicitTriggers = setting.triggers !== undefined ? splitTriggerList(setting.triggers) : undefined;
    const enabledByUser = setting.enabled === true;
    const hasExplicitTriggerEdit = explicitTriggers !== undefined;
    const isLegacyOptional = type === 'so-what';

    // Off by default when no explicit enable / trigger list exists.
    if (setting.enabled === false) continue;
    if (isLegacyOptional && !enabledByUser && !hasExplicitTriggerEdit) continue;

    const triggers =
      explicitTriggers !== undefined && explicitTriggers.length > 0
        ? explicitTriggers
        : enabledByUser || !isLegacyOptional
        ? splitTriggerList(DEFAULT_BOX_TRIGGERS[type])
        : [];

    if (triggers.length === 0) continue;

    rules.push({
      id: type,
      type,
      icon: '',
      fixedTitle: (setting.title || '').trim(),
      triggers,
      custom: false
    });
  }

  return { autoBoxLabels, rules };
}

/** Removes markdown emphasis wrapped around a leading label, without changing its words. */
function unwrapLeadingEmphasis(text: string): string {
  const line = (text || '').trim();
  const markerMatch = line.match(/^(\*\*|__|\*)/);
  if (!markerMatch) return line;
  const marker = markerMatch[1];
  const end = line.indexOf(marker, marker.length);
  if (end < 0 || end > 72) return line;
  const inside = line.slice(marker.length, end).trim();
  const after = line.slice(end + marker.length).trim();
  if (!inside) return line;
  // `**Warning:** text`, `**Warning**: text`, `**Warning** — text`
  return after ? `${inside} ${after}` : inside;
}

function extractLabelAndRest(text: string): { label: string; rest: string } | null {
  const line = unwrapLeadingEmphasis((text || '').trim());
  // Label: letters/digits/spaces/quotes/question/exclamation/ampersand/hyphen/parens/plus.
  // A dot or comma is deliberately not allowed, so ordinary sentences do not match.
  const match = line.match(
    /^([A-Za-z][A-Za-z0-9\s"'“”‘’?&/()+!-]{0,39}?)\s*(?::|—|–|\s-\s)\s*(.*)$/
  );
  if (!match) return null;
  const label = match[1].replace(/\s+/g, ' ').trim();
  const rest = (match[2] || '').trim();
  return { label, rest };
}

export function isGenericBoxLabel(label: string): boolean {
  const clean = label.trim();
  if (clean.length < 2 || clean.length > 40) return false;
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length === 0 || words.length > 4) return false;
  const firstWord = normalizeLabelKey(words[0]).split(' ')[0];
  if (RESERVED_LABEL_FIRST_WORDS.has(firstWord)) return false;
  const key = normalizeLabelKey(clean);
  if (!key) return false;
  if (LEGACY_EXCLUDED_LABELS.includes(key)) return false;
  return true;
}

function toTitle(label: string): string {
  return label.replace(/\s+/g, ' ').trim().toUpperCase();
}

function matchRule(
  key: string,
  rawLabel: string,
  rest: string,
  rules: ResolvedCalloutRule[]
): CalloutLabelMatch | null {
  for (const rule of rules) {
    if (!rule.triggers.includes(key)) continue;
    return {
      type: rule.type,
      styleId: rule.id,
      title: rule.fixedTitle || toTitle(rawLabel),
      remainingInlineText: rest,
      custom: rule.custom
    };
  }
  return null;
}

/**
 * Recognises a callout line: a short label followed by `:`, an em/en dash, or ` - `.
 * Returns null when the line is not a label (or is a reserved structure label such
 * as "Table:" / "Question 1:"). Never edits the caller's words; only splits label/rest.
 */
export function matchCalloutLine(text: string, config: ResolvedCalloutConfig): CalloutLabelMatch | null {
  const extracted = extractLabelAndRest(text);
  if (!extracted) return null;
  const { label, rest } = extracted;
  if (!label) return null;
  const key = normalizeLabelKey(label);
  if (!key) return null;

  const configured = matchRule(key, label, rest, config.rules);
  if (configured) return configured;

  // Generic unknown labels are allowed only if the switch is on and the label is short.
  const firstWord = key.split(' ')[0];
  if (RESERVED_LABEL_FIRST_WORDS.has(firstWord)) return null;
  if (!config.autoBoxLabels) return null;
  if (!isGenericBoxLabel(label)) return null;

  return {
    type: 'note',
    styleId: 'note',
    title: toTitle(label),
    remainingInlineText: rest,
    custom: false
  };
}

/** Fast check used by the structure pass to avoid promoting a callout line to a heading. */
export function lineLooksLikeCallout(text: string, config: ResolvedCalloutConfig): boolean {
  return matchCalloutLine(text, config) !== null;
}

export function makeCustomBoxId(): string {
  return `box-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export interface BoxMenuOption {
  /** Passed straight to `onBlockTypeChoice`: `box:<styleId>`. */
  id: string;
  label: string;
  group: 'Box';
}

/** Choices offered in the on-page type menu: every built-in box plus user boxes. */
export function buildBoxMenu(boxes?: BoxSettings): BoxMenuOption[] {
  const items: BoxMenuOption[] = CALLOUT_TYPE_ORDER.map((type) => ({
    id: `box:${type}`,
    label: boxes?.builtin?.[type]?.title?.trim() || BUILTIN_BOX_LABELS[type],
    group: 'Box'
  }));
  for (const custom of boxes?.custom || []) {
    if (!custom || !custom.id) continue;
    items.push({
      id: `box:custom:${custom.id}`,
      label: (custom.title || 'Custom box').trim() || 'Custom box',
      group: 'Box'
    });
  }
  return items;
}

/** True for labels the old AI-study workflow used; they stay plain text unless the user opts in. */
export function isLegacyStudyLabel(label: string): boolean {
  return LEGACY_EXCLUDED_LABELS.includes(normalizeLabelKey(label));
}
