import { PageFormat, PageOrientation } from '../types';

/** Design pixels at 96dpi. All pagination and on-screen layout use these. */
export const PAGE_SIZES_PX: Record<PageFormat, { width: number; height: number }> = {
  A4: { width: 794, height: 1123 },
  Letter: { width: 816, height: 1056 },
  Textbook: { width: 700, height: 1000 },
  CrownQuarto: { width: 714, height: 930 },
  TradePaperback: { width: 620, height: 930 }
};

/** Physical millimetres used by print styles and the vector PDF writer. */
export const PAGE_SIZES_MM: Record<PageFormat, { width: number; height: number }> = {
  A4: { width: 210, height: 297 },
  Letter: { width: 215.9, height: 279.4 },
  Textbook: { width: 177.8, height: 254 },
  CrownQuarto: { width: 189, height: 246 },
  TradePaperback: { width: 152.4, height: 228.6 }
};

export function getPageDimensionsPx(
  format: PageFormat,
  orientation: PageOrientation = 'portrait'
): { width: number; height: number } {
  const base = PAGE_SIZES_PX[format] || PAGE_SIZES_PX.A4;
  return orientation === 'landscape' ? { width: base.height, height: base.width } : base;
}

export function getPageDimensionsMm(
  format: PageFormat,
  orientation: PageOrientation = 'portrait'
): { width: number; height: number } {
  const base = PAGE_SIZES_MM[format] || PAGE_SIZES_MM.A4;
  return orientation === 'landscape' ? { width: base.height, height: base.width } : base;
}
