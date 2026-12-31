/** Shared zoom limits for the zoom buttons and pinch-to-zoom gestures. */
export const ZOOM_MIN = 40;
export const ZOOM_MAX = 200;

export function clampZoom(value: number): number {
  if (!Number.isFinite(value)) return 100;
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(value)));
}
