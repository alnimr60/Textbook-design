import { describe, expect, it } from 'vitest';
import {
  applyBlockOrder,
  blockOrderKey,
  currentOrderKeys,
  moveBlockOrder,
  moveBlockStep
} from '../blockOrder';
import { ParsedBlock } from '../../types';

function block(id: string, overrideKey?: string): ParsedBlock {
  return { id, overrideKey: overrideKey ?? `key-${id}`, type: 'paragraph', rawText: id };
}

const blocks = [block('a'), block('b'), block('c'), block('d')];
const keys = (list: ParsedBlock[]) => list.map(blockOrderKey);

describe('block order', () => {
  it('uses the saved order list', () => {
    const order = ['key-a', 'key-c', 'key-b', 'key-d'];
    expect(keys(applyBlockOrder(blocks, order))).toEqual(order);
  });

  it('keeps a new block in its natural slot', () => {
    const withNew = [...blocks, block('e')];
    const order = ['key-b', 'key-a', 'key-c', 'key-d'];
    expect(keys(applyBlockOrder(withNew, order))).toEqual([
      'key-b',
      'key-a',
      'key-c',
      'key-d',
      'key-e'
    ]);
  });

  it('ignores an empty or short order list', () => {
    expect(applyBlockOrder(blocks, undefined)).toBe(blocks);
    expect(applyBlockOrder(blocks, [])).toBe(blocks);
    expect(applyBlockOrder(blocks, ['key-d'])).toBe(blocks);
  });

  it('moves a block before and after another block', () => {
    const before = moveBlockOrder(blocks, undefined, 'd', 'b', 'before');
    expect(before).toEqual(['key-a', 'key-d', 'key-b', 'key-c']);
    const after = moveBlockOrder(blocks, undefined, 'a', 'c', 'after');
    expect(after).toEqual(['key-b', 'key-c', 'key-a', 'key-d']);
  });

  it('moves an image between text blocks and back', () => {
    const image = block('img-1', 'extra:img-1');
    const list = [block('a'), block('b'), block('c'), image];
    const moved = moveBlockOrder(list, undefined, 'img-1', 'b', 'before');
    expect(moved).toEqual(['key-a', 'extra:img-1', 'key-b', 'key-c']);
    expect(currentOrderKeys(list, moved || undefined)).toEqual(moved);
    // The moved block is not lost when the order is applied again.
    expect(keys(applyBlockOrder(list, moved || undefined))).toEqual(moved);
  });

  it('does nothing for the same block or an unknown block', () => {
    expect(moveBlockOrder(blocks, undefined, 'a', 'a', 'before')).toBeUndefined();
    expect(moveBlockOrder(blocks, undefined, 'missing', 'a', 'before')).toBeUndefined();
    expect(blockOrderKey(block('x', 'extra:x'))).toBe('extra:x');
  });

  it('moves one step up and down, and stops at the ends', () => {
    expect(moveBlockStep(blocks, undefined, 'c', 'up')).toEqual(['key-a', 'key-c', 'key-b', 'key-d']);
    expect(moveBlockStep(blocks, undefined, 'c', 'down')).toEqual(['key-a', 'key-b', 'key-d', 'key-c']);
    expect(moveBlockStep(blocks, undefined, 'a', 'up')).toBeUndefined();
    expect(moveBlockStep(blocks, undefined, 'd', 'down')).toBeUndefined();
    const order = ['key-b', 'key-a', 'key-c', 'key-d'];
    expect(moveBlockStep(blocks, order, 'a', 'up')).toEqual(['key-a', 'key-b', 'key-c', 'key-d']);
  });
});
