import { CalloutType, ParsedBlock } from '../types';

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
  'so-what': 'THE "SO WHAT?" FACTOR'
};

export function applyBlockTypeChoice(block: ParsedBlock, choice: string): ParsedBlock {
  const next: ParsedBlock = { ...block, userOverride: true };
  if (choice.startsWith('callout:')) {
    const calloutType = choice.slice('callout:'.length) as CalloutType;
    next.type = 'callout';
    next.calloutType = calloutType;
    next.title = block.type === 'callout' && block.title ? block.title : CALLOUT_LABELS[calloutType] || 'NOTE';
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
    case 'paragraph':
    default:
      next.type = 'paragraph';
      delete next.calloutType;
      delete next.title;
      break;
  }

  if (choice === 'paragraph' || choice.startsWith('heading-') || choice === 'quote') {
    delete next.calloutType;
    delete next.title;
  }
  return next;
}

export function applyBlockOverrides(
  blocks: ParsedBlock[],
  overrides: Record<string, string>
): ParsedBlock[] {
  if (!overrides || Object.keys(overrides).length === 0) return blocks;
  return blocks.map((block) => {
    const choice = block.overrideKey ? overrides[block.overrideKey] : undefined;
    return choice ? applyBlockTypeChoice(block, choice) : block;
  });
}
