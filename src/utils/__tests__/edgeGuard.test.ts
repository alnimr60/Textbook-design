import { describe, expect, it } from 'vitest';
import { canScrollInDirection, shouldBlockEdgeTouch, type ScrollState } from '../edgeGuard';

const scrollable: ScrollState = { scrollTop: 100, scrollHeight: 600, clientHeight: 300 };
const atTop: ScrollState = { scrollTop: 0, scrollHeight: 600, clientHeight: 300 };
const atBottom: ScrollState = { scrollTop: 300, scrollHeight: 600, clientHeight: 300 };

describe('phone menu edge guard', () => {
  it('lets the inner scroll area move while it still has room', () => {
    // Finger moves down (scroll toward the top) and there is room above.
    expect(canScrollInDirection(scrollable, 20)).toBe(true);
    // Finger moves up (scroll toward the bottom) and there is room below.
    expect(canScrollInDirection(scrollable, -20)).toBe(true);
    expect(shouldBlockEdgeTouch(120, 100, [scrollable])).toBe(false);
    expect(shouldBlockEdgeTouch(80, 100, [scrollable])).toBe(false);
  });

  it('blocks a drag that pulls the menu past its top or bottom edge', () => {
    // At the top and the finger moves down: the page behind must not move.
    expect(shouldBlockEdgeTouch(120, 100, [atTop])).toBe(true);
    // At the bottom and the finger moves up.
    expect(shouldBlockEdgeTouch(80, 100, [atBottom])).toBe(true);
    // A tiny scroll offset at the edge still counts as the edge.
    expect(shouldBlockEdgeTouch(100.5, 100, [{ scrollTop: 0.5, scrollHeight: 600, clientHeight: 300 }])).toBe(true);
    expect(shouldBlockEdgeTouch(102, 100, [{ scrollTop: 0.5, scrollHeight: 600, clientHeight: 300 }])).toBe(true);
  });

  it('allows the drag when an outer menu box can still scroll', () => {
    // Inner list is at its bottom, but the drawer behind it can still scroll down.
    expect(shouldBlockEdgeTouch(80, 100, [atBottom, scrollable])).toBe(false);
    // Inner list is at its top, outer drawer has room above.
    const outerAtTopWithRoom: ScrollState = { scrollTop: 50, scrollHeight: 900, clientHeight: 500 };
    expect(shouldBlockEdgeTouch(120, 100, [atTop, outerAtTopWithRoom])).toBe(false);
    // Both are at the edge in the drag direction: block.
    expect(shouldBlockEdgeTouch(80, 100, [atBottom, atBottom])).toBe(true);
  });

  it('ignores a still finger, a tap and an empty chain', () => {
    expect(shouldBlockEdgeTouch(100, 100, [atTop])).toBe(false);
    expect(shouldBlockEdgeTouch(120, 100, [])).toBe(false);
    expect(canScrollInDirection(scrollable, 0)).toBe(false);
  });
});
