import { ParsedBlock } from '../types';

/**
 * User block order. The order is saved as a list of stable block keys:
 * text blocks use their content key (`overrideKey`), added blocks and images
 * use `extra:<id>`. Blocks with no key in the list keep their natural slot.
 */
export function blockOrderKey(block: ParsedBlock): string {
  return block.overrideKey || block.id;
}

/** Arranges blocks by the saved order list. Blocks missing from the list stay in place. */
export function applyBlockOrder(blocks: ParsedBlock[], order?: string[]): ParsedBlock[] {
  if (!order || order.length < 2 || blocks.length < 2) return blocks;
  const byKey = new Map<string, ParsedBlock>();
  for (const block of blocks) {
    const key = blockOrderKey(block);
    if (!byKey.has(key)) byKey.set(key, block);
  }
  const sortedKnown: ParsedBlock[] = [];
  const used = new Set<string>();
  for (const key of order) {
    const block = byKey.get(key);
    if (block && !used.has(key)) {
      sortedKnown.push(block);
      used.add(key);
    }
  }
  if (sortedKnown.length < 2) return blocks;
  const result: ParsedBlock[] = [];
  let next = 0;
  for (const block of blocks) {
    const key = blockOrderKey(block);
    if (used.has(key) && byKey.get(key) === block) result.push(sortedKnown[next++]);
    else result.push(block);
  }
  return result;
}

/** Block keys in the order the page shows them now. */
export function currentOrderKeys(blocks: ParsedBlock[], order?: string[]): string[] {
  return applyBlockOrder(blocks, order).map(blockOrderKey);
}

/** The order key of the block with this id, or null when the id is unknown. */
function keyForId(blocks: ParsedBlock[], id: string): string | null {
  const found = blocks.find((block) => block.id === id);
  return found ? blockOrderKey(found) : null;
}

/** Moves a block before or after another block. Returns the new order list, or undefined. */
export function moveBlockOrder(
  blocks: ParsedBlock[],
  order: string[] | undefined,
  sourceId: string,
  targetId: string,
  position: 'before' | 'after'
): string[] | undefined {
  if (sourceId === targetId) return undefined;
  const sourceKey = keyForId(blocks, sourceId);
  const targetKey = keyForId(blocks, targetId);
  if (!sourceKey || !targetKey || sourceKey === targetKey) return undefined;
  const keys = currentOrderKeys(blocks, order);
  const without = keys.filter((key) => key !== sourceKey);
  const targetIndex = without.indexOf(targetKey);
  if (targetIndex < 0) return undefined;
  without.splice(position === 'after' ? targetIndex + 1 : targetIndex, 0, sourceKey);
  return without;
}

/** Moves a block one place up or down. Returns the new order list, or undefined at the ends. */
export function moveBlockStep(
  blocks: ParsedBlock[],
  order: string[] | undefined,
  sourceId: string,
  direction: 'up' | 'down'
): string[] | undefined {
  const sourceKey = keyForId(blocks, sourceId);
  if (!sourceKey) return undefined;
  const keys = currentOrderKeys(blocks, order);
  const index = keys.indexOf(sourceKey);
  if (index < 0) return undefined;
  const other = direction === 'up' ? index - 1 : index + 1;
  if (other < 0 || other >= keys.length) return undefined;
  const next = [...keys];
  next[index] = keys[other];
  next[other] = keys[index];
  return next;
}
