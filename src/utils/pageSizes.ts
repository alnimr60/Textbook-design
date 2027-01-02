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

export const CSS_PX_PER_MM = 96 / 25.4;

export interface PagePrintGeometry {
  /** Design pixels used by the on-screen sheet (its inner layout never changes). */
  widthPx: number;
  heightPx: number;
  /** Physical page size in millimetres. */
  widthMm: number;
  heightMm: number;
  /** Scale factors that map the design pixels to the physical page. */
  scaleX: number;
  scaleY: number;
  /** One uniform factor for CSS `zoom` on the main-window print fallback. */
  scale: number;
}

/**
 * Maps one laid-out sheet (design px) onto its declared physical page size.
 *
 * Sheet layout must not reflow at print time: we scale the already-paginated
 * sheet as a whole instead of changing its pixel width or font sizes.
 */
export function getPagePrintGeometry(
  format: PageFormat | string,
  orientation: PageOrientation = 'portrait'
): PagePrintGeometry {
  const safeFormat = (Object.prototype.hasOwnProperty.call(PAGE_SIZES_PX, format) ? format : 'A4') as PageFormat;
  const px = getPageDimensionsPx(safeFormat, orientation);
  const mm = getPageDimensionsMm(safeFormat, orientation);
  const targetWidthPx = mm.width * CSS_PX_PER_MM;
  const targetHeightPx = mm.height * CSS_PX_PER_MM;
  const scaleX = targetWidthPx / px.width;
  const scaleY = targetHeightPx / px.height;
  return {
    widthPx: px.width,
    heightPx: px.height,
    widthMm: mm.width,
    heightMm: mm.height,
    scaleX,
    scaleY,
    scale: Math.min(scaleX, scaleY)
  };
}
