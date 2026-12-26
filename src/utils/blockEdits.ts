import { BlockEditMap, ParsedBlock } from '../types';

/**
 * Applies user edits to parsed blocks without reparsing. Edits are keyed by the
 * parser's stable block id (`blk-N`), so each edit changes only the fields the
 * user touched and every other word in the document stays untouched.
 */
export function applyBlockEdits(blocks: ParsedBlock[], edits: BlockEditMap | undefined): ParsedBlock[] {
  if (!edits || Object.keys(edits).length === 0) return blocks;
  return blocks.map((block) => {
    const patch = edits[block.id];
    return patch ? { ...block, ...patch } : block;
  });
}

/** Merges a patch for one block into the edit map (empty patches are kept harmless). */
export function mergeBlockEdit(
  edits: BlockEditMap,
  blockId: string,
  patch: Partial<ParsedBlock>
): BlockEditMap {
  return { ...edits, [blockId]: { ...(edits[blockId] || {}), ...patch } };
}
