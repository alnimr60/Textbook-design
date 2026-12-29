import { ParsedBlock, TocEntry } from '../types';
import { toPlainLabel } from './plainText';

export const TOC_BLOCK_ID = 'toc-section';

/** Every H1/H2/H3 block in document order, with its heading level. */
export function collectTocEntries(blocks: ParsedBlock[]): TocEntry[] {
  const entries: TocEntry[] = [];
  for (const block of blocks) {
    if (block.type !== 'heading-1' && block.type !== 'heading-2' && block.type !== 'heading-3') {
      continue;
    }
    const label = toPlainLabel(block.rawText || block.title || '').trim();
    if (!label) continue;
    entries.push({
      blockId: block.id,
      label,
      level: block.type === 'heading-1' ? 1 : block.type === 'heading-2' ? 2 : 3
    });
  }
  return entries;
}

export function buildTocBlock(entries: TocEntry[], title = 'Table of Contents'): ParsedBlock {
  return {
    id: TOC_BLOCK_ID,
    type: 'toc',
    title,
    rawText: entries.map((entry) => entry.label).join('\n'),
    items: entries.map((entry) => entry.label),
    tocEntries: entries.map((entry) => ({ ...entry }))
  };
}

/** Puts one table-of-contents block at the top of the chapter body when it is on. */
export function withTocBlock(blocks: ParsedBlock[], entries: TocEntry[], show: boolean): ParsedBlock[] {
  if (!show || entries.length === 0) return blocks;
  return [buildTocBlock(entries), ...blocks];
}
