import { describe, expect, it } from 'vitest';
import { parsePageRange } from '../pdfExport';

describe('parsePageRange', () => {
  it('returns null for empty input', () => {
    expect(parsePageRange('', 5)).toBeNull();
    expect(parsePageRange(undefined, 5)).toBeNull();
  });

  it('parses single pages and ranges', () => {
    expect(Array.from(parsePageRange('1-3,5', 6) || [])).toEqual([0, 1, 2, 4]);
  });

  it('clamps to total pages', () => {
    expect(Array.from(parsePageRange('4-10', 5) || [])).toEqual([3, 4]);
  });

  it('returns null when all pages are selected', () => {
    expect(parsePageRange('1-5', 5)).toBeNull();
  });
});
