/**
 * Touch guard for the phone menu, for older iPhones whose Safari does not
 * support CSS overscroll-behavior. A one-finger drag that pulls a scroll area
 * past its top or bottom edge must not pass to the page behind it.
 */
export interface ScrollState {
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
}

const EDGE_EPSILON_PX = 1;

/** True when the scroll area can still move in the direction of the finger. */
export function canScrollInDirection(state: ScrollState, deltaY: number): boolean {
  // Finger moves down (deltaY > 0): content moves down, so scrollTop goes toward 0.
  if (deltaY > 0) return state.scrollTop > EDGE_EPSILON_PX;
  // Finger moves up (deltaY < 0): scrollTop goes toward the bottom edge.
  if (deltaY < 0) {
    return state.scrollTop + state.clientHeight < state.scrollHeight - EDGE_EPSILON_PX;
  }
  return false;
}

/**
 * True when a drag from startY to currentY reaches the edge of the innermost
 * scroll area and no outer scroll area in the chain can move in that
 * direction. The caller then blocks the touch move.
 */
export function shouldBlockEdgeTouch(
  currentY: number,
  startY: number,
  chain: ScrollState[]
): boolean {
  const deltaY = currentY - startY;
  if (deltaY === 0 || chain.length === 0) return false;
  return !chain.some((state) => canScrollInDirection(state, deltaY));
}
