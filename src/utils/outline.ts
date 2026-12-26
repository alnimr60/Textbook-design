import { ParsedBlock } from '../types';
import { toPlainLabel } from './plainText';

export interface OutlineEntry {
  key: string;
  /** Source block id to jump to; null jumps to the chapter opener at the top. */
  blockId: string | null;
  level: 0 | 1 | 2 | 3;
  label: string;
}

/** Outline = chapter title + every H1/H2/H3 block, in document order. */
export function buildOutline(chapterTitle: string, blocks: ParsedBlock[]): OutlineEntry[] {
  const entries: OutlineEntry[] = [
    {
      key: 'chapter',
      blockId: null,
      level: 0,
      label: (chapterTitle || '').trim() || 'Untitled chapter'
    }
  ];
  for (const block of blocks) {
    if (block.type !== 'heading-1' && block.type !== 'heading-2' && block.type !== 'heading-3') {
      continue;
    }
    const label = toPlainLabel(block.rawText || block.title || '');
    if (!label) continue;
    entries.push({
      key: block.id,
      blockId: block.id,
      level: block.type === 'heading-1' ? 1 : block.type === 'heading-2' ? 2 : 3,
      label
    });
  }
  return entries;
}
