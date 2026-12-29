import { CalloutType, ParsedBlock } from '../types';
import {
  BUILTIN_BOX_LABELS,
  ResolvedCalloutConfig,
  resolveCalloutConfig
} from './calloutRules';

function hashString(input: string): string {
  let hash = 5381;
  for (let i = 0; i < input.length; i++) {
    hash = ((hash << 5) + hash + input.charCodeAt(i)) | 0;
  }
  return (hash >>> 0).toString(36);
}

/**
 * Fingerprint of a block's text content. Deliberately excludes its detected
 * type so the key remains stable when the user changes the block's type.
 */
export function getBlockContentSignature(block: ParsedBlock): string {
  return [
    (block.rawText || '').replace(/\s+/g, ' ').trim(),
    (block.title || '').trim(),
    (block.questionText || '').trim(),
    (block.statValue || '').trim(),
    (block.statLabel || '').trim()
  ].join('\u0001');
}

/**
 * Assigns stable, content-derived override keys. Identical blocks get an
 * occurrence suffix so each one can still be addressed independently.
 */
export function assignOverrideKeys(blocks: ParsedBlock[]): ParsedBlock[] {
  const seen = new Map<string, number>();
  return blocks.map((block) => {
    const base = hashString(getBlockContentSignature(block));
    const occurrence = seen.get(base) || 0;
    seen.set(base, occurrence + 1);
    return {
      ...block,
      overrideKey: block.overrideKey || `${base}-${occurrence}`
    };
  });
}

const CALLOUT_LABELS: Record<CalloutType, string> = {
  note: 'NOTE',
  definition: 'DEFINITION',
  'key-takeaway': 'KEY TAKEAWAY',
  example: 'EXAMPLE',
  'case-study': 'CASE STUDY',
  warning: 'WARNING',
  theorem: 'THEOREM',
  summary: 'SUMMARY',
  'so-what': 'So what?'
};

export interface BoxChoiceInfo {
  type: CalloutType;
  styleId: string;
  title: string;
}

/** Resolves the callout type, style id and default title for a `box:<styleId>` choice. */
export function resolveBoxStyleChoice(
  styleId: string,
  calloutConfig?: ResolvedCalloutConfig
): BoxChoiceInfo {
  const config = calloutConfig || resolveCalloutConfig(undefined);
  const rule = config.rules.find((r) => r.id === styleId);
  if (rule) {
    return {
      type: rule.type,
      styleId,
      title: rule.fixedTitle || CALLOUT_LABELS[rule.type] || BUILTIN_BOX_LABELS[rule.type] || 'NOTE'
    };
  }
  // A built-in type that is currently switched off as a trigger can still be applied by hand.
  if (!styleId.includes(':') && styleId in CALLOUT_LABELS) {
    const type = styleId as CalloutType;
    return {
      type,
      styleId,
      title: CALLOUT_LABELS[type] || BUILTIN_BOX_LABELS[type] || 'NOTE'
    };
  }
  return { type: 'note', styleId, title: CALLOUT_LABELS.note };
}

export function applyBlockTypeChoice(
  block: ParsedBlock,
  choice: string,
  calloutConfig?: ResolvedCalloutConfig
): ParsedBlock {
  const next: ParsedBlock = { ...block, userOverride: true };
  if (choice.startsWith('callout:') || choice.startsWith('box:')) {
    const explicitStyleId =
      choice.startsWith('box:') ? choice.slice('box:'.length) : choice.slice('callout:'.length);
    const info = resolveBoxStyleChoice(explicitStyleId, calloutConfig);
    const keepExisting =
      block.type === 'callout' && block.calloutStyleId === info.styleId && Boolean(block.title);
    next.type = 'callout';
    next.calloutType = info.type;
    next.calloutStyleId = info.styleId;
    next.title = keepExisting ? block.title : info.title;
    next.rawText = block.rawText || '';
    return next;
  }

  switch (choice) {
    case 'heading-1':
      next.type = 'heading-1';
      break;
    case 'heading-2':
      next.type = 'heading-2';
      break;
    case 'heading-3':
      next.type = 'heading-3';
      break;
    case 'quote':
      next.type = 'quote';
      break;
    case 'equation':
      next.type = 'equation';
      break;
    case 'paragraph':
    default:
      next.type = 'paragraph';
      break;
  }

  if (choice === 'paragraph' || choice.startsWith('heading-') || choice === 'quote') {
    delete next.formulaNotation;
    delete next.calloutType;
    delete next.calloutStyleId;
    delete next.title;
  }
  return next;
}

export function applyBlockOverrides(
  blocks: ParsedBlock[],
  overrides: Record<string, string>,
  calloutConfig?: ResolvedCalloutConfig
): ParsedBlock[] {
  if (!overrides || Object.keys(overrides).length === 0) return blocks;
  return blocks.map((block) => {
    const choice = block.overrideKey ? overrides[block.overrideKey] : undefined;
    return choice ? applyBlockTypeChoice(block, choice, calloutConfig) : block;
  });
}
