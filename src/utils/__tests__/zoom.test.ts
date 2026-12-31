import { describe, expect, it } from 'vitest';
import { clampZoom, ZOOM_MAX, ZOOM_MIN } from '../zoom';

describe('zoom limits', () => {
  it('rounds and clamps pinch zoom to the allowed range', () => {
    expect(clampZoom(100.4)).toBe(100);
    expect(clampZoom(1)).toBe(ZOOM_MIN);
    expect(clampZoom(999)).toBe(ZOOM_MAX);
    expect(clampZoom(Number.NaN)).toBe(100);
  });
});
