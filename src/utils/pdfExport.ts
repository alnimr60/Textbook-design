import {
  PDFArray,
  PDFBool,
  PDFDict,
  PDFDocument,
  PDFFont,
  PDFHexString,
  PDFName,
  PDFNull,
  PDFNumber,
  PDFOperator,
  PDFOperatorNames,
  PDFPage,
  PDFRef,
  PDFString,
  RGB,
  StandardFonts,
  degrees,
  beginText,
  endText,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  setCharacterSpacing,
  setFillingColor,
  setFontAndSize,
  setTextMatrix,
  showText
} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { jsPDF } from 'jspdf';
import { toPng, toJpeg } from 'html-to-image';
import html2canvas from 'html2canvas';
import { loadFontsForElement } from './fonts';

export interface PdfExportProgress {
  currentPage: number;
  totalPages: number;
  status: 'rendering' | 'compiling' | 'saving' | 'done' | 'error';
  message?: string;
  errorMessage?: string;
}

export interface PdfExportResult {
  blob: Blob;
  blobUrl: string;
  filename: string;
  totalPages: number;
  /** Clear messages for text that could not be drawn in the PDF file. */
  warnings?: string[];
}

export const PDF_EXPORT_CANCELLED = 'PdfExportCancelledError';

/** Thrown when the user cancels an export. It is not an export failure. */
export class PdfExportCancelledError extends Error {
  constructor() {
    super('PDF export cancelled.');
    this.name = PDF_EXPORT_CANCELLED;
  }
}

export function isPdfExportCancelled(error: unknown): boolean {
  return error instanceof Error && error.name === PDF_EXPORT_CANCELLED;
}

function throwIfCancelled(signal?: AbortSignal): void {
  if (signal?.aborted) throw new PdfExportCancelledError();
}

/** Lets the page repaint and answer a Cancel tap between export steps. */
async function pauseForUi(signal?: AbortSignal, ms = 0): Promise<void> {
  throwIfCancelled(signal);
  await new Promise<void>((resolve) => setTimeout(resolve, ms));
  throwIfCancelled(signal);
}

export const FORMAT_DIMENSIONS_MM: Record<string, { width: number; height: number }> = {
  'A4': { width: 210, height: 297 },
  'Letter': { width: 215.9, height: 279.4 },
  'Textbook': { width: 185, height: 260 },
  'CrownQuarto': { width: 189, height: 246 },
  'TradePaperback': { width: 152, height: 229 }
};

/**
 * Sanitizes chapter titles into clean, filesystem-safe filenames.
 */
export function sanitizeFilename(title?: string): string {
  if (!title) return 'Textbook_Chapter.pdf';
  const cleaned = title
    .replace(/["'“”‘’]/g, '')
    .replace(/[:\\/*?<>|]/g, ' ')
    .trim()
    .replace(/\s+/g, '_');
  return (cleaned || 'Textbook_Chapter') + '.pdf';
}

// ============================================================================
// Pure Vector Font Loader & TrueType Embedding Manager
// ============================================================================

type FontVariantKey = 'normal' | 'bold' | 'italic' | 'bolditalic';

interface LoadedFontEntry {
  font: PDFFont;
  fontKey: PDFName | null;
  supportedCodePoints: Set<number>;
  extraGlyphCodePoints: Map<number, number[]>;
  extraGlyphWidths: Map<number, number>;
  features: Record<string, boolean>;
  subset: boolean;
}

interface FontkitGlyphLike {
  id: number;
  codePoints?: number[];
  advanceWidth: number;
}

interface CustomFontEmbedderLike {
  font?: {
    layout(text: string, features?: Record<string, boolean>): { glyphs: FontkitGlyphLike[] };
    unitsPerEm?: number;
    getGlyph?(id: number): { advanceWidth: number } | null | undefined;
    glyphForCodePoint?(codePoint: number): { id: number; advanceWidth: number } | null | undefined;
  };
  glyphCache?: { access(): FontkitGlyphLike[] };
  scale: number;
  embedUnicodeCmap?: (context: PdfContextLike) => PDFRef;
  computeWidths?: () => unknown[];
}

interface PdfContextLike {
  flateStream(contents: string): unknown;
  register(obj: unknown): PDFRef;
}

// Keep Arabic letter joining (init/medi/fina/isol/rlig) but stop the font from splitting
// letters into extra dot marks with no Unicode value. Every glyph then has a real Unicode
// entry, so copied and searched text keeps the right letters.
const PDF_FONT_FEATURES: Record<string, boolean> = {
  liga: false,
  clig: false,
  dlig: false,
  hlig: false,
  calt: false,
  ccmp: false
};

// Emoji joiners (family and flag sequences) need the ligature features that Arabic must not use.
const EMOJI_FONT_FEATURES: Record<string, boolean> = {
  liga: true,
  clig: true,
  dlig: true,
  hlig: true,
  calt: true,
  ccmp: true
};

function getFontFeaturesForFamily(family: string): Record<string, boolean> {
  return family === 'Noto Emoji' ? EMOJI_FONT_FEATURES : PDF_FONT_FEATURES;
}

// Some families cannot use pdf-lib's glyph subsetting: the subset drops or corrupts
// glyph outlines. Inter, EB Garamond and Cormorant Garamond render broken letters
// when subsetted, so they are always embedded whole. The Noto families also stay
// whole so the Arabic/Hindi/Chinese/emoji copy-and-search overrides keep every glyph.
const FULL_EMBED_FAMILIES = new Set(['Inter', 'EB Garamond', 'Cormorant Garamond']);

// Large CJK/complex-script fonts keep their full glyph set so the Arabic/Hindi/emoji
// copy-and-search overrides stay correct. Other Latin fonts are subsetted to the glyphs
// actually drawn, which is where most of the file size comes from.
export function shouldSubsetFontFamily(family: string): boolean {
  if (/^Noto /i.test(family)) return false;
  return !FULL_EMBED_FAMILIES.has(family);
}

const RTL_TEXT_PATTERN =
  /[\u0590-\u05FF\u0600-\u06FF\u0700-\u074F\u0750-\u077F\u0780-\u07BF\u07C0-\u07FF\u0800-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;

export function containsRtlText(text: string): boolean {
  return RTL_TEXT_PATTERN.test(text);
}

function getCustomEmbedder(font: PDFFont): CustomFontEmbedderLike | null {
  const embedder = (font as unknown as { embedder?: CustomFontEmbedderLike }).embedder;
  if (!embedder || !embedder.glyphCache || typeof embedder.glyphCache.access !== 'function') return null;
  return embedder;
}

/**
 * Turns Arabic presentation forms (joined and isolated shapes) into plain base letters,
 * and CJK radical/compatibility code points into normal characters. Copy and search
 * then match the text the user typed.
 */
function normalizeCmapCodePoints(codePoints: number[]): number[] {
  const hasArabicPresentationForm = codePoints.some(
    (cp) => (cp >= 0xfb50 && cp <= 0xfdff) || (cp >= 0xfe70 && cp <= 0xfeff)
  );
  let mapped = codePoints;
  if (hasArabicPresentationForm) {
    try {
      const normalized = String.fromCodePoint(...codePoints).normalize('NFKC');
      const arabicMapped = Array.from(normalized)
        .map((ch) => ch.codePointAt(0))
        .filter((cp): cp is number => cp !== undefined);
      if (arabicMapped.length > 0) mapped = arabicMapped;
    } catch {
      // Keep the original code points when normalization fails.
    }
  }
  return mapped.map((cp) => {
    const isCjkRadicalOrCompatibility =
      (cp >= 0x2e80 && cp <= 0x2fdf) ||
      (cp >= 0xf900 && cp <= 0xfaff) ||
      (cp >= 0x2f800 && cp <= 0x2fa1f);
    if (!isCjkRadicalOrCompatibility) return cp;
    try {
      const normalizedCp = String.fromCodePoint(cp).normalize('NFKC').codePointAt(0);
      return normalizedCp !== undefined ? normalizedCp : cp;
    } catch {
      return cp;
    }
  });
}

function codePointToCmapHex(codePoint: number): string {
  if (codePoint <= 0xffff) return codePoint.toString(16).padStart(4, '0');
  const v = codePoint - 0x10000;
  return (
    (0xd800 + (v >> 10)).toString(16).padStart(4, '0') +
    (0xdc00 + (v & 0x3ff)).toString(16).padStart(4, '0')
  );
}

/**
 * Adds Unicode entries and widths for ligature glyphs that the font's cmap does not list.
 * pdf-lib builds those tables from the cmap only, so joined Arabic letters can lose their
 * text mapping and width. The extra maps are filled while each page is drawn and read
 * later, when pdf-lib embeds the font
 */
function installFontGlyphOverrides(entry: LoadedFontEntry): void {
  const embedder = getCustomEmbedder(entry.font);
  if (!embedder || typeof embedder.embedUnicodeCmap !== 'function' || typeof embedder.computeWidths !== 'function') {
    return;
  }
  const baseGlyphs = embedder.glyphCache!.access();

  embedder.embedUnicodeCmap = (context: PdfContextLike): PDFRef => {
    const entries = new Map<number, number[]>();
    for (const glyph of baseGlyphs) {
      if (glyph && Array.isArray(glyph.codePoints) && glyph.codePoints.length > 0 && !entries.has(glyph.id)) {
        entries.set(glyph.id, glyph.codePoints.slice());
      }
    }
    for (const [id, codePoints] of entry.extraGlyphCodePoints) {
      // Prefer the base Unicode letters seen during shaping over the font's
      // presentation-form cmap entries, so searches for normal Arabic words match.
      if (codePoints.length > 0) entries.set(id, codePoints.slice());
    }
    const bfChars = Array.from(entries.entries())
      .sort((a, b) => a[0] - b[0])
      .map(
        ([id, codePoints]) =>
          `<${id.toString(16).padStart(4, '0')}> <${normalizeCmapCodePoints(codePoints)
            .map(codePointToCmapHex)
            .join('')}>`
      );
    const cmap = `/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CIDSystemInfo <<
  /Registry (Adobe)
  /Ordering (UCS)
  /Supplement 0
>> def
/CMapName /Adobe-Identity-UCS def
/CMapType 2 def
1 begincodespacerange
<0000><ffff>
endcodespacerange
${bfChars.length} beginbfchar
${bfChars.join('\n')}
endbfchar
endcmap
CMapName currentdict /CMap defineresource pop
end
end`;
    return context.register(context.flateStream(cmap));
  };

  embedder.computeWidths = () => {
    const widthsById = new Map<number, number>();
    for (const glyph of baseGlyphs) {
      if (glyph) widthsById.set(glyph.id, glyph.advanceWidth * embedder.scale);
    }
    for (const [id, advanceWidth] of entry.extraGlyphWidths) {
      widthsById.set(id, advanceWidth * embedder.scale);
    }
    const ids = Array.from(widthsById.keys()).sort((a, b) => a - b);
    const widths: unknown[] = [];
    let section: number[] = [];
    for (let idx = 0; idx < ids.length; idx++) {
      const id = ids[idx];
      if (idx === 0) widths.push(id);
      else if (id - ids[idx - 1] !== 1) {
        widths.push(section);
        widths.push(id);
        section = [];
      }
      section.push(widthsById.get(id) as number);
    }
    if (section.length > 0) widths.push(section);
    return widths;
  };
}

function registerFontGlyphsForText(entry: LoadedFontEntry, text: string): void {
  // Only full-embedded (non-subset) fonts carry the Unicode override map.
  if (entry.subset) return;
  const embedder = getCustomEmbedder(entry.font);
  if (!embedder || !embedder.font) return;
  // Register every code point's base glyph first, so the ToUnicode map stays
  // complete even when fontkit shaping returns no usable codePoints. This keeps
  // pdftotext and viewer search working for Arabic, Chinese, emoji and Hindi.
  if (typeof embedder.font.glyphForCodePoint === 'function') {
    for (const ch of text) {
      const codePoint = ch.codePointAt(0);
      if (codePoint === undefined) continue;
      try {
        const glyph = embedder.font.glyphForCodePoint(codePoint);
        if (glyph && glyph.id != null && !entry.extraGlyphCodePoints.has(glyph.id)) {
          entry.extraGlyphCodePoints.set(glyph.id, [codePoint]);
        }
        if (glyph && !entry.extraGlyphWidths.has(glyph.id)) {
          entry.extraGlyphWidths.set(glyph.id, glyph.advanceWidth);
        }
      } catch {
        // best-effort
      }
    }
  }
  try {
    const layout = embedder.font.layout(text, entry.features);
    for (const glyph of layout.glyphs) {
      const codePoints = glyph.codePoints;
      if (Array.isArray(codePoints) && codePoints.length > 0 && !entry.extraGlyphCodePoints.has(glyph.id)) {
        entry.extraGlyphCodePoints.set(glyph.id, codePoints.slice());
      }
      if (!entry.extraGlyphWidths.has(glyph.id)) {
        entry.extraGlyphWidths.set(glyph.id, glyph.advanceWidth);
      }
    }
  } catch {
    // Glyph registration is best-effort; the base font map still applies.
  }
}

/**
 * Encodes a right-to-left run in visual glyph order and adds the word space after it.
 * A space inside the same string would be placed before the word by the shaper, which
 * breaks copied text.
 */
function encodeRtlRunWithSpace(font: PDFFont, text: string, trailingSpace: boolean): PDFHexString {
  const stripBrackets = (value: PDFHexString) => value.toString().replace(/^<|>$/g, '');
  const core = stripBrackets(font.encodeText(text));
  const space = trailingSpace ? stripBrackets(font.encodeText(' ')) : '';
  return PDFHexString.of(core + space);
}

// Persistent session cache of raw TrueType (.ttf) binaries fetched from /api/font-ttf
const sessionTtfBinaryCache = new Map<string, Uint8Array | null>();

function resolveCanonicalFontFamily(cssFontFamily: string): string {
  const lower = (cssFontFamily || '').toLowerCase();
  if (lower.includes('eb garamond')) return 'EB Garamond';
  if (lower.includes('cormorant garamond') || lower.includes('cormorant')) return 'Cormorant Garamond';
  if (lower.includes('libre baskerville') || lower.includes('baskerville')) return 'Libre Baskerville';
  if (lower.includes('crimson pro') || lower.includes('crimson')) return 'Crimson Pro';
  if (lower.includes('source serif')) return 'Source Serif 4';
  if (lower.includes('playfair display') || lower.includes('playfair')) return 'Playfair Display';
  if (lower.includes('cinzel')) return 'Cinzel';
  if (lower.includes('newsreader')) return 'Newsreader';
  if (lower.includes('fira code')) return 'Fira Code';
  if (lower.includes('space mono')) return 'Space Mono';
  if (lower.includes('space grotesk') || lower.includes('grotesk')) return 'Space Grotesk';
  if (lower.includes('plus jakarta') || lower.includes('jakarta')) return 'Plus Jakarta Sans';
  if (lower.includes('inter')) return 'Inter';
  if (lower.includes('mono') || lower.includes('courier')) return 'Fira Code';
  if (lower.includes('sans') || lower.includes('system-ui') || lower.includes('arial') || lower.includes('helvetica')) {
    return 'Inter';
  }
  // Generic CSS serif stacks (ui-serif, Georgia, Cambria, Times, ...) render as the
  // browser's default serif in the preview; map them to the built-in Times font so
  // the PDF keeps the same letter shapes and widths instead of falling back to Newsreader.
  if (
    lower.includes('times') ||
    lower.includes('georgia') ||
    lower.includes('cambria') ||
    lower.includes('ui-serif') ||
    lower.includes('serif')
  ) {
    return 'Times Roman';
  }
  return 'Newsreader';
}

function getStandardFallbackForFamily(family: string, variant: FontVariantKey): StandardFonts {
  const lower = family.toLowerCase();
  const isMono = lower.includes('mono') || lower.includes('code');
  const isSans =
    lower.includes('sans') ||
    lower.includes('inter') ||
    lower.includes('jakarta') ||
    lower.includes('grotesk');

  if (isMono) {
    if (variant === 'bolditalic') return StandardFonts.CourierBoldOblique;
    if (variant === 'bold') return StandardFonts.CourierBold;
    if (variant === 'italic') return StandardFonts.CourierOblique;
    return StandardFonts.Courier;
  }
  if (isSans) {
    if (variant === 'bolditalic') return StandardFonts.HelveticaBoldOblique;
    if (variant === 'bold') return StandardFonts.HelveticaBold;
    if (variant === 'italic') return StandardFonts.HelveticaOblique;
    return StandardFonts.Helvetica;
  }
  if (variant === 'bolditalic') return StandardFonts.TimesRomanBoldItalic;
  if (variant === 'bold') return StandardFonts.TimesRomanBold;
  if (variant === 'italic') return StandardFonts.TimesRomanItalic;
  return StandardFonts.TimesRoman;
}

async function fetchTtfBinary(family: string, variant: FontVariantKey): Promise<Uint8Array | null> {
  // Built-in PDF standard fonts (Times, Helvetica, Courier) have no TTF to fetch.
  if (family === 'Times Roman') return null;
  const weight = variant === 'bold' || variant === 'bolditalic' ? '700' : '400';
  const italic = variant === 'italic' || variant === 'bolditalic' ? '1' : '0';
  const cacheKey = `${family}:${italic}:${weight}`;

  if (sessionTtfBinaryCache.has(cacheKey)) {
    return sessionTtfBinaryCache.get(cacheKey) || null;
  }

  try {
    const url = `/api/font-ttf?family=${encodeURIComponent(family)}&weight=${weight}&italic=${italic}`;
    const resp = await fetch(url);
    if (!resp.ok) {
      sessionTtfBinaryCache.set(cacheKey, null);
      return null;
    }
    const buf = new Uint8Array(await resp.arrayBuffer());
    if (buf.length < 1024) {
      sessionTtfBinaryCache.set(cacheKey, null);
      return null;
    }
    sessionTtfBinaryCache.set(cacheKey, buf);
    return buf;
  } catch {
    sessionTtfBinaryCache.set(cacheKey, null);
    return null;
  }
}

class VectorFontManager {
  private pdfDoc: PDFDocument;
  private entries = new Map<string, LoadedFontEntry>();
  private loadingPromises = new Map<string, Promise<LoadedFontEntry>>();

  constructor(pdfDoc: PDFDocument) {
    this.pdfDoc = pdfDoc;
  }

  public async getFontEntry(family: string, variant: FontVariantKey): Promise<LoadedFontEntry> {
    const key = `${family}::${variant}`;
    const existing = this.entries.get(key);
    if (existing) return existing;

    const pending = this.loadingPromises.get(key);
    if (pending) return pending;

    const promise = (async (): Promise<LoadedFontEntry> => {
      const ttfBytes = await fetchTtfBinary(family, variant);
      const features = getFontFeaturesForFamily(family);
      // Complex-script fonts stay whole: their copy/search overrides need every glyph.
      // Latin fonts are subset to the glyphs actually drawn, which is where most of
      // the file size comes from.
      const subset = shouldSubsetFontFamily(family);
      let font: PDFFont;
      if (ttfBytes) {
        try {
          font = await this.pdfDoc.embedFont(ttfBytes, { subset, features });
        } catch {
          font = await this.pdfDoc.embedFont(getStandardFallbackForFamily(family, variant));
        }
      } else {
        font = await this.pdfDoc.embedFont(getStandardFallbackForFamily(family, variant));
      }

      let supportedCodePoints: Set<number>;
      try {
        supportedCodePoints = new Set<number>(font.getCharacterSet());
      } catch {
        supportedCodePoints = new Set<number>();
      }

      const entry: LoadedFontEntry = {
        font,
        fontKey: null,
        supportedCodePoints,
        extraGlyphCodePoints: new Map<number, number[]>(),
        extraGlyphWidths: new Map<number, number>(),
        features,
        subset
      };
      if (!subset) {
        installFontGlyphOverrides(entry);
      }
      this.entries.set(key, entry);
      return entry;
    })();

    this.loadingPromises.set(key, promise);
    return promise;
  }

  public async ensureFallbackSymbolFonts(): Promise<{
    notoSansNormal: LoadedFontEntry;
    notoSansBold: LoadedFontEntry;
    notoArabicNormal: LoadedFontEntry;
    notoArabicBold: LoadedFontEntry;
    notoDevanagariNormal: LoadedFontEntry;
    notoEmojiNormal: LoadedFontEntry;
    notoScNormal: LoadedFontEntry;
    notoMath: LoadedFontEntry;
    notoSym2: LoadedFontEntry;
  }> {
    const [
      notoSansNormal,
      notoSansBold,
      notoArabicNormal,
      notoArabicBold,
      notoDevanagariNormal,
      notoEmojiNormal,
      notoScNormal,
      notoMath,
      notoSym2
    ] = await Promise.all([
      this.getFontEntry('Noto Sans', 'normal'),
      this.getFontEntry('Noto Sans', 'bold'),
      this.getFontEntry('Noto Sans Arabic', 'normal'),
      this.getFontEntry('Noto Sans Arabic', 'bold'),
      this.getFontEntry('Noto Sans Devanagari', 'normal'),
      this.getFontEntry('Noto Emoji', 'normal'),
      this.getFontEntry('Noto Sans SC', 'normal'),
      this.getFontEntry('Noto Sans Math', 'normal'),
      this.getFontEntry('Noto Sans Symbols 2', 'normal')
    ]);
    return {
      notoSansNormal,
      notoSansBold,
      notoArabicNormal,
      notoArabicBold,
      notoDevanagariNormal,
      notoEmojiNormal,
      notoScNormal,
      notoMath,
      notoSym2
    };
  }
}

// ============================================================================
// Color & Geometry Helpers
// ============================================================================

interface ParsedColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

class CssColorConverter {
  private ctx: CanvasRenderingContext2D | null;
  private cache = new Map<string, ParsedColor>();

  constructor() {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    this.ctx = canvas.getContext('2d', { willReadFrequently: true });
  }

  public parse(cssColor: string | null | undefined, elementOpacity: number = 1): ParsedColor {
    if (!cssColor || cssColor === 'transparent' || cssColor === 'none') {
      return { r: 0, g: 0, b: 0, a: 0 };
    }

    const fastRgba = cssColor.match(
      /^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i
    );
    if (fastRgba) {
      let a = 1;
      if (fastRgba[4] !== undefined) {
        a = fastRgba[4].endsWith('%') ? parseFloat(fastRgba[4]) / 100 : parseFloat(fastRgba[4]);
      }
      return {
        r: Math.min(1, Math.max(0, parseFloat(fastRgba[1]) / 255)),
        g: Math.min(1, Math.max(0, parseFloat(fastRgba[2]) / 255)),
        b: Math.min(1, Math.max(0, parseFloat(fastRgba[3]) / 255)),
        a: Math.min(1, Math.max(0, a * elementOpacity))
      };
    }

    const cached = this.cache.get(cssColor);
    if (cached) {
      return { ...cached, a: Math.min(1, Math.max(0, cached.a * elementOpacity)) };
    }

    if (!this.ctx) return { r: 0.09, g: 0.09, b: 0.11, a: elementOpacity };

    try {
      this.ctx.clearRect(0, 0, 1, 1);
      this.ctx.fillStyle = '#000000';
      this.ctx.fillStyle = cssColor;
      this.ctx.fillRect(0, 0, 1, 1);
      const d = this.ctx.getImageData(0, 0, 1, 1).data;
      const parsed: ParsedColor = {
        r: d[0] / 255,
        g: d[1] / 255,
        b: d[2] / 255,
        a: d[3] / 255
      };
      this.cache.set(cssColor, parsed);
      return { ...parsed, a: Math.min(1, Math.max(0, parsed.a * elementOpacity)) };
    } catch {
      return { r: 0.09, g: 0.09, b: 0.11, a: elementOpacity };
    }
  }
}

function toPdfRgb(c: ParsedColor): RGB {
  return rgb(
    Number(c.r.toFixed(4)),
    Number(c.g.toFixed(4)),
    Number(c.b.toFixed(4))
  );
}

/**
 * Builds an SVG path string with top-left origin for rounded rectangles in pdf-lib drawSvgPath.
 */
function buildRoundedRectPath(
  w: number,
  h: number,
  tl: number,
  tr: number,
  br: number,
  bl: number
): string {
  const maxR = Math.min(w / 2, h / 2);
  const rTL = Math.min(tl, maxR);
  const rTR = Math.min(tr, maxR);
  const rBR = Math.min(br, maxR);
  const rBL = Math.min(bl, maxR);

  return [
    `M ${rTL.toFixed(2)} 0`,
    `L ${(w - rTR).toFixed(2)} 0`,
    rTR > 0 ? `Q ${w.toFixed(2)} 0 ${w.toFixed(2)} ${rTR.toFixed(2)}` : '',
    `L ${w.toFixed(2)} ${(h - rBR).toFixed(2)}`,
    rBR > 0 ? `Q ${w.toFixed(2)} ${h.toFixed(2)} ${(w - rBR).toFixed(2)} ${h.toFixed(2)}` : '',
    `L ${rBL.toFixed(2)} ${h.toFixed(2)}`,
    rBL > 0 ? `Q 0 ${h.toFixed(2)} 0 ${(h - rBL).toFixed(2)}` : '',
    `L 0 ${rTL.toFixed(2)}`,
    rTL > 0 ? `Q 0 0 ${rTL.toFixed(2)} 0` : '',
    'Z'
  ]
    .filter(Boolean)
    .join(' ');
}

function parseBorderRadiusPx(raw: string, wPx: number, hPx: number): number {
  if (!raw || raw === '0px') return 0;
  if (raw.endsWith('%')) {
    return (parseFloat(raw) / 100) * Math.min(wPx, hPx);
  }
  return parseFloat(raw) || 0;
}

// ============================================================================
// Layer 1: Pure Vector Box Fills, Borders, Dividers, Callout Accents, Table Rules
// ============================================================================

function drawVectorBoxesAndBorders(
  page: PDFPage,
  sheet: HTMLElement,
  sheetRect: DOMRect,
  pageWidthPt: number,
  pageHeightPt: number,
  colorConv: CssColorConverter
): void {
  const scaleX = pageWidthPt / sheetRect.width;
  const scaleY = pageHeightPt / sheetRect.height;

  // 1. Base page background fill
  const sheetStyle = window.getComputedStyle(sheet);
  const sheetBg = colorConv.parse(sheetStyle.backgroundColor || '#ffffff', 1);
  page.drawRectangle({
    x: 0,
    y: 0,
    width: pageWidthPt,
    height: pageHeightPt,
    color: sheetBg.a > 0.01 ? toPdfRgb(sheetBg) : rgb(1, 1, 1)
  });

  // 2. Traverse descendant HTML elements in paint order
  const walk = (el: Element) => {
    if (el instanceof HTMLElement || el instanceof SVGElement) {
      if (el.classList?.contains('no-print')) return;
      const st = window.getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity || '1') <= 0.01) {
        return;
      }

      if (el !== sheet && !(el instanceof SVGElement)) {
        const rect = el.getBoundingClientRect();
        if (rect.width > 0.25 && rect.height > 0.25) {
          const xPt = (rect.left - sheetRect.left) * scaleX;
          const wPt = rect.width * scaleX;
          const hPt = rect.height * scaleY;
          const yBottomPt = pageHeightPt - (rect.bottom - sheetRect.top) * scaleY;
          const yTopPt = pageHeightPt - (rect.top - sheetRect.top) * scaleY;
          const elemOpacity = parseFloat(st.opacity || '1');

          // Clip skip if completely outside sheet
          if (xPt + wPt >= 0 && xPt <= pageWidthPt && yTopPt >= 0 && yBottomPt <= pageHeightPt) {
            const bg = colorConv.parse(st.backgroundColor, elemOpacity);
            const rTL = parseBorderRadiusPx(st.borderTopLeftRadius, rect.width, rect.height) * scaleX;
            const rTR = parseBorderRadiusPx(st.borderTopRightRadius, rect.width, rect.height) * scaleX;
            const rBR = parseBorderRadiusPx(st.borderBottomRightRadius, rect.width, rect.height) * scaleX;
            const rBL = parseBorderRadiusPx(st.borderBottomLeftRadius, rect.width, rect.height) * scaleX;
            const hasRounded = Math.max(rTL, rTR, rBR, rBL) >= 0.75;

            if (bg.a > 0.015) {
              if (hasRounded && wPt > 2 && hPt > 2) {
                const path = buildRoundedRectPath(wPt, hPt, rTL, rTR, rBR, rBL);
                page.drawSvgPath(path, {
                  x: xPt,
                  y: yTopPt,
                  color: toPdfRgb(bg),
                  opacity: bg.a
                });
              } else {
                page.drawRectangle({
                  x: xPt,
                  y: yBottomPt,
                  width: wPt,
                  height: hPt,
                  color: toPdfRgb(bg),
                  opacity: bg.a
                });
              }
            }

            // Vector borders (each side independently supports callout left accent bars, booktabs rules, headers, footers)
            const bTopW = (parseFloat(st.borderTopWidth) || 0) * scaleY;
            const bRightW = (parseFloat(st.borderRightWidth) || 0) * scaleX;
            const bBottomW = (parseFloat(st.borderBottomWidth) || 0) * scaleY;
            const bLeftW = (parseFloat(st.borderLeftWidth) || 0) * scaleX;

            const cTop = colorConv.parse(st.borderTopColor, elemOpacity);
            const cRight = colorConv.parse(st.borderRightColor, elemOpacity);
            const cBottom = colorConv.parse(st.borderBottomColor, elemOpacity);
            const cLeft = colorConv.parse(st.borderLeftColor, elemOpacity);

            const hasTop = bTopW > 0.05 && st.borderTopStyle !== 'none' && cTop.a > 0.015;
            const hasRight = bRightW > 0.05 && st.borderRightStyle !== 'none' && cRight.a > 0.015;
            const hasBottom = bBottomW > 0.05 && st.borderBottomStyle !== 'none' && cBottom.a > 0.015;
            const hasLeft = bLeftW > 0.05 && st.borderLeftStyle !== 'none' && cLeft.a > 0.015;

            const uniformRoundedBorder =
              hasRounded &&
              hasTop &&
              hasRight &&
              hasBottom &&
              hasLeft &&
              Math.abs(bTopW - bRightW) < 0.25 &&
              Math.abs(bTopW - bBottomW) < 0.25 &&
              Math.abs(bTopW - bLeftW) < 0.25 &&
              Math.abs(cTop.r - cLeft.r) < 0.02 &&
              Math.abs(cTop.g - cLeft.g) < 0.02 &&
              Math.abs(cTop.b - cLeft.b) < 0.02;

            if (uniformRoundedBorder && wPt > 2 && hPt > 2) {
              const path = buildRoundedRectPath(wPt, hPt, rTL, rTR, rBR, rBL);
              page.drawSvgPath(path, {
                x: xPt,
                y: yTopPt,
                borderColor: toPdfRgb(cTop),
                borderWidth: bTopW,
                borderOpacity: cTop.a
              });
            } else {
              if (hasTop) {
                page.drawRectangle({
                  x: xPt,
                  y: yTopPt - bTopW,
                  width: wPt,
                  height: bTopW,
                  color: toPdfRgb(cTop),
                  opacity: cTop.a
                });
              }
              if (hasBottom) {
                page.drawRectangle({
                  x: xPt,
                  y: yBottomPt,
                  width: wPt,
                  height: bBottomW,
                  color: toPdfRgb(cBottom),
                  opacity: cBottom.a
                });
              }
              if (hasLeft) {
                page.drawRectangle({
                  x: xPt,
                  y: yBottomPt,
                  width: bLeftW,
                  height: hPt,
                  color: toPdfRgb(cLeft),
                  opacity: cLeft.a
                });
              }
              if (hasRight) {
                page.drawRectangle({
                  x: xPt + wPt - bRightW,
                  y: yBottomPt,
                  width: bRightW,
                  height: hPt,
                  color: toPdfRgb(cRight),
                  opacity: cRight.a
                });
              }
            }
          }
        }
      }

      if (el instanceof SVGElement) {
        return; // SVG graphics are handled in Layer 2
      }
    }

    for (let i = 0; i < el.children.length; i++) {
      walk(el.children[i]);
    }
  };

  walk(sheet);
}

// ============================================================================
// Layer 2: Crisp High-DPI Transparent SVG Icons & Flowcharts
// ============================================================================

async function drawVectorSheetSvgs(
  pdfDoc: PDFDocument,
  page: PDFPage,
  sheet: HTMLElement,
  sheetRect: DOMRect,
  pageWidthPt: number,
  pageHeightPt: number
): Promise<void> {
  const scaleX = pageWidthPt / sheetRect.width;
  const scaleY = pageHeightPt / sheetRect.height;
  const svgs = Array.from(sheet.querySelectorAll('svg'));

  for (const svg of svgs) {
    try {
      if (svg.closest('.no-print')) continue;
      const st = window.getComputedStyle(svg);
      if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity || '1') <= 0.01) {
        continue;
      }

      const rect = svg.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) continue;

      const xPt = (rect.left - sheetRect.left) * scaleX;
      const wPt = rect.width * scaleX;
      const hPt = rect.height * scaleY;
      const yBottomPt = pageHeightPt - (rect.bottom - sheetRect.top) * scaleY;

      const clone = svg.cloneNode(true) as SVGSVGElement;
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      clone.setAttribute('width', String(Math.ceil(rect.width)));
      clone.setAttribute('height', String(Math.ceil(rect.height)));

      const computedColor = st.color || '#111827';
      clone.style.color = computedColor;
      if (!clone.getAttribute('stroke') && st.stroke && st.stroke !== 'none') {
        clone.setAttribute('stroke', st.stroke === 'currentColor' ? computedColor : st.stroke);
      }

      const serializer = new XMLSerializer();
      let svgMarkup = serializer.serializeToString(clone);
      svgMarkup = svgMarkup.replace(/currentColor/g, computedColor);

      const loadSvgImage = (src: string) =>
        new Promise<HTMLImageElement>((resolve, reject) => {
          const image = new Image();
          image.onload = () => resolve(image);
          image.onerror = reject;
          image.src = src;
        });

      const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`;
      let svgBlobUrl: string | null = null;

      try {
        let img: HTMLImageElement;
        try {
          img = await loadSvgImage(svgDataUrl);
        } catch {
          const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
          svgBlobUrl = URL.createObjectURL(svgBlob);
          img = await loadSvgImage(svgBlobUrl);
        }

        const density = 4;
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(16, Math.round(rect.width * density));
        canvas.height = Math.max(16, Math.round(rect.height * density));
        const ctx = canvas.getContext('2d');
        if (!ctx) continue;

        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        const pngDataUrl = canvas.toDataURL('image/png');
        const pngBytes = dataUrlToUint8Array(pngDataUrl);
        const embeddedPng = await pdfDoc.embedPng(pngBytes);
        page.drawImage(embeddedPng, {
          x: xPt,
          y: yBottomPt,
          width: wPt,
          height: hPt
        });
      } finally {
        if (svgBlobUrl) {
          URL.revokeObjectURL(svgBlobUrl);
        }
      }
    } catch {
      // Skip non-serializable SVG without halting vector export
    }
  }
}

// ============================================================================
// Layer 3: Pure Vector TrueType Typography with Exact DOM Word Positioning (TJ)
// ============================================================================

interface VectorWordToken {
  text: string;
  xPt: number;
  yTopPt: number;
  widthPt: number;
  heightPt: number;
  baselineYPt: number; // In PDF coordinates (distance from page bottom, UP is positive)
  fontSizePt: number;
  letterSpacingPt: number;
  fontFamily: string;
  fontStyle: FontVariantKey;
  color: ParsedColor;
  colorKey: string;
  isDropCap: boolean;
  isSubOrSuper: boolean;
  hasTrailingSpace: boolean;
}

function applyCssTextTransform(word: string, transform: string, isFirstWordInElement: boolean): string {
  if (!transform || transform === 'none') return word;
  if (transform === 'uppercase') return word.toUpperCase();
  if (transform === 'lowercase') return word.toLowerCase();
  if (transform === 'capitalize') {
    if (!word) return word;
    if (isFirstWordInElement || /^[a-zA-Z]/.test(word)) {
      return word.charAt(0).toUpperCase() + word.slice(1);
    }
  }
  return word;
}

function normalizeSymbolPunctuation(str: string): string {
  return str
    .replace(/\r\n|\r|\n/g, ' ')
    .replace(/\u00A0|\u202F/g, ' ');
}

function extractVectorWordTokens(
  sheet: HTMLElement,
  sheetRect: DOMRect,
  pageWidthPt: number,
  pageHeightPt: number,
  colorConv: CssColorConverter
): VectorWordToken[] {
  const scaleX = pageWidthPt / sheetRect.width;
  const scaleY = pageHeightPt / sheetRect.height;

  const measureCanvas = document.createElement('canvas');
  measureCanvas.width = 64;
  measureCanvas.height = 64;
  const measureCtx = measureCanvas.getContext('2d');
  const metricsCache = new Map<string, { ascentPx: number; descentPx: number }>();

  const getFontMetrics = (style: CSSStyleDeclaration, fontSizePx: number) => {
    const key = `${style.fontStyle}|${style.fontWeight}|${fontSizePx.toFixed(2)}|${style.fontFamily}`;
    const cached = metricsCache.get(key);
    if (cached) return cached;

    let ascentPx = fontSizePx * 0.78;
    let descentPx = fontSizePx * 0.22;
    if (measureCtx) {
      measureCtx.font = `${style.fontStyle || 'normal'} ${style.fontWeight || '400'} ${fontSizePx}px ${style.fontFamily || 'serif'}`;
      const m = measureCtx.measureText('MgypqÁÉ');
      if (m.fontBoundingBoxAscent > 0 && m.fontBoundingBoxDescent >= 0) {
        ascentPx = m.fontBoundingBoxAscent;
        descentPx = m.fontBoundingBoxDescent;
      } else if (m.actualBoundingBoxAscent > 0) {
        ascentPx = m.actualBoundingBoxAscent;
        descentPx = Math.max(0, m.actualBoundingBoxDescent);
      }
    }
    const res = { ascentPx, descentPx };
    metricsCache.set(key, res);
    return res;
  };

  const range = document.createRange();
  const rawTokens: VectorWordToken[] = [];

  const walker = document.createTreeWalker(sheet, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!node.textContent || !node.textContent.trim()) {
        return NodeFilter.FILTER_REJECT;
      }
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      if (parent.closest('svg')) return NodeFilter.FILTER_REJECT;
      if (parent.closest('[data-watermark="true"]')) return NodeFilter.FILTER_REJECT;
      const noPrintAncestor = parent.closest('.no-print');
      if (noPrintAncestor && noPrintAncestor !== sheet && sheet.contains(noPrintAncestor)) {
        return NodeFilter.FILTER_REJECT;
      }
      const style = window.getComputedStyle(parent);
      if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity || '1') <= 0.01) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    }
  });

  let currentNode = walker.nextNode();
  while (currentNode) {
    const textNode = currentNode as Text;
    const rawText = textNode.textContent || '';
    const parent = textNode.parentElement;

    if (parent) {
      const style = window.getComputedStyle(parent);
      const isBold = parseInt(style.fontWeight, 10) >= 600 || style.fontWeight === 'bold';
      const isItalic = style.fontStyle === 'italic' || style.fontStyle === 'oblique';
      const fontStyle: FontVariantKey =
        isBold && isItalic ? 'bolditalic' : isBold ? 'bold' : isItalic ? 'italic' : 'normal';

      const fontFamily = resolveCanonicalFontFamily(style.fontFamily || '');
      const cssFontSizePx = parseFloat(style.fontSize) || 14;
      const fontSizePt = Math.max(4, Math.min(72, cssFontSizePx * scaleX));
      const rawLetterSpacing = parseFloat(style.letterSpacing);
      const letterSpacingPt = Number.isFinite(rawLetterSpacing) ? rawLetterSpacing * scaleX : 0;

      const opacity = parseFloat(style.opacity || '1');
      const color = colorConv.parse(style.color || '#171717', opacity);
      const colorKey = `${color.r.toFixed(3)},${color.g.toFixed(3)},${color.b.toFixed(3)},${color.a.toFixed(2)}`;

      const isDropCap = Boolean(parent.closest('[data-drop-cap="true"]'));
      const vAlign = style.verticalAlign || '';
      const isSubOrSuper =
        vAlign === 'super' ||
        vAlign === 'sub' ||
        Boolean(parent.closest('sup, sub'));

      const { ascentPx, descentPx } = getFontMetrics(style, cssFontSizePx);
      const textTransform = style.textTransform || 'none';

      const wordRegex = /\S+/g;
      let match: RegExpExecArray | null;
      let wordIdxInNode = 0;

      while ((match = wordRegex.exec(rawText)) !== null) {
        const start = match.index;
        const end = start + match[0].length;
        const transformed = normalizeSymbolPunctuation(
          applyCssTextTransform(match[0], textTransform, wordIdxInNode === 0)
        );
        wordIdxInNode++;

        if (!transformed) continue;

        try {
          range.setStart(textNode, start);
          range.setEnd(textNode, end);
          const clientRects = Array.from(range.getClientRects()).filter(
            (r) => r.width > 0.15 && r.height > 0.15
          );
          if (clientRects.length === 0) continue;

          // A word can wrap across lines (e.g. "non-progressive" split at the hyphen).
          // Draw one token per visual fragment so text never spills past its line.
          const fragments: Array<{ rect: DOMRect; text: string }> = [];
          if (clientRects.length === 1) {
            fragments.push({ rect: clientRects[0], text: transformed });
          } else {
            // Group each character of the word into the client rect it actually occupies.
            const fragTexts = clientRects.map(() => '');
            for (let ci = start; ci < end; ci++) {
              try {
                range.setStart(textNode, ci);
                range.setEnd(textNode, ci + 1);
                const cr = range.getClientRects();
                if (!cr || cr.length === 0) continue;
                const cRect = cr[0];
                let best = 0;
                let bestDist = Infinity;
                for (let ri = 0; ri < clientRects.length; ri++) {
                  const r = clientRects[ri];
                  const dy = Math.abs(cRect.top - r.top);
                  if (dy < bestDist) {
                    bestDist = dy;
                    best = ri;
                  }
                }
                fragTexts[best] += transformed.charAt(ci - start);
              } catch {
                // Skip characters we cannot measure safely.
              }
            }
            for (let ri = 0; ri < clientRects.length; ri++) {
              if (fragTexts[ri].trim()) {
                fragments.push({ rect: clientRects[ri], text: fragTexts[ri] });
              }
            }
            if (fragments.length === 0) {
              fragments.push({ rect: clientRects[0], text: transformed });
            }
          }

          for (const frag of fragments) {
            const rect = frag.rect;
            const fragText = frag.text;
            if (!fragText) continue;
            const xPt = (rect.left - sheetRect.left) * scaleX;
            const yTopPt = (rect.top - sheetRect.top) * scaleY;
            const widthPt = rect.width * scaleX;
            const heightPt = rect.height * scaleY;

            // Compute exact baseline relative to inline rect top using Canvas font metrics
            const halfLeadingPx = (rect.height - (ascentPx + descentPx)) / 2;
            const baselineFromTopPx = rect.top - sheetRect.top + halfLeadingPx + ascentPx;
            const baselineYPt = pageHeightPt - baselineFromTopPx * scaleY;

            if (
              xPt + widthPt < -2 ||
              xPt > pageWidthPt + 2 ||
              baselineYPt < -10 ||
              baselineYPt > pageHeightPt + 10
            ) {
              continue;
            }

            rawTokens.push({
              text: fragText,
              xPt,
              yTopPt,
              widthPt,
              heightPt,
              baselineYPt,
              fontSizePt,
              letterSpacingPt,
              fontFamily,
              fontStyle,
              color,
              colorKey,
              isDropCap,
              isSubOrSuper,
              hasTrailingSpace: false
            });
          }
        } catch {
          // Skip invalid DOM Range offsets safely
        }
      }
    }

    currentNode = walker.nextNode();
  }

  // Group into physical visual lines (preserving column DOM order) so words on a line
  // share an exact horizontal baseline and know whether a trailing space follows them.
  const unified: VectorWordToken[] = [];
  let lineGroup: VectorWordToken[] = [];
  let prev: VectorWordToken | null = null;

  const flushLine = (group: VectorWordToken[]) => {
    if (group.length === 0) return;
    // Emit one physical line left to right, as PDF viewers expect. In a right-to-left
    // line the text nodes come in reading order (right to left), so their x drops.
    const ordered = group.slice().sort((a, b) => a.xPt - b.xPt);
    const regularPool = ordered.filter((g) => !g.isDropCap && !g.isSubOrSuper);
    const baselinePool = regularPool.length > 0 ? regularPool : ordered;
    const avgBaselineYPt =
      baselinePool.reduce((sum, t) => sum + t.baselineYPt, 0) / baselinePool.length;

    for (let i = 0; i < ordered.length; i++) {
      const t = ordered[i];
      if (!t.isDropCap && !t.isSubOrSuper) {
        t.baselineYPt = avgBaselineYPt;
      }
      if (i < ordered.length - 1) {
        const nextT = ordered[i + 1];
        const gapPt = nextT.xPt - (t.xPt + t.widthPt);
        // Never insert an artificial space between a drop-cap first letter and the rest of its word
        t.hasTrailingSpace = !t.isDropCap && gapPt >= 0.4;
      } else {
        t.hasTrailingSpace = false;
      }
      unified.push(t);
    }
  };

  for (let i = 0; i < rawTokens.length; i++) {
    const tok = rawTokens[i];
    const heightRatio =
      prev && Math.min(tok.heightPt, prev.heightPt) > 0
        ? Math.max(tok.heightPt, prev.heightPt) / Math.min(tok.heightPt, prev.heightPt)
        : 1;

    const isSamePhysicalLine =
      prev !== null &&
      !tok.isDropCap &&
      !prev.isDropCap &&
      !tok.isSubOrSuper &&
      !prev.isSubOrSuper &&
      heightRatio <= 1.55 &&
      Math.abs(tok.baselineYPt - prev.baselineYPt) < Math.max(tok.fontSizePt, prev.fontSizePt) * 0.45 &&
      (tok.xPt >= prev.xPt - 1 ||
        (containsRtlText(prev.text) &&
          prev.xPt - (tok.xPt + tok.widthPt) >= -2 &&
          prev.xPt - (tok.xPt + tok.widthPt) <= Math.max(prev.fontSizePt, tok.fontSizePt) * 8));

    if (!isSamePhysicalLine) {
      flushLine(lineGroup);
      lineGroup = [tok];
    } else {
      lineGroup.push(tok);
    }
    prev = tok;
  }

  flushLine(lineGroup);
  return unified;
}

function isJoinerOrEmojiModifier(cp: number): boolean {
  return (
    cp === 0x200c ||
    cp === 0x200d ||
    (cp >= 0xfe00 && cp <= 0xfe0f) ||
    (cp >= 0x1f3fb && cp <= 0x1f3ff) ||
    (cp >= 0xe0020 && cp <= 0xe007f)
  );
}

function isInvisibleTextCodePoint(cp: number): boolean {
  return (
    (cp >= 0x200b && cp <= 0x200f) ||
    (cp >= 0x202a && cp <= 0x202e) ||
    (cp >= 0x2060 && cp <= 0x206f) ||
    cp === 0xfeff ||
    cp === 0x00ad ||
    cp === 0x034f ||
    (cp >= 0xfe00 && cp <= 0xfe0f) ||
    (cp >= 0xe0000 && cp <= 0xe01ef)
  );
}

export function formatCodePoint(cp: number): string {
  return `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`;
}

const DEVANAGARI_PATTERN = /[\u0900-\u097F]/;

export function containsDevanagari(text: string): boolean {
  return DEVANAGARI_PATTERN.test(text);
}

export function buildDroppedTextWarning(droppedChars: Set<string>): string | null {
  if (droppedChars.size === 0) return null;
  const chars = Array.from(droppedChars);
  const shown = chars.slice(0, 12).map((ch) => {
    const cp = ch.codePointAt(0);
    return cp !== undefined ? `${ch} (${formatCodePoint(cp)})` : ch;
  });
  const more = chars.length > shown.length ? ` and ${chars.length - shown.length} more` : '';
  return `These characters have no font in the PDF and were left out: ${shown.join(', ')}${more}. The on-screen preview can still show them.`;
}

/**
 * Splits a string into contiguous runs mapped to whichever embedded font natively owns each code point.
 * Characters that no TrueType font can draw are left out, and added to `dropped` so the
 * export can tell the user which text is missing.
 */
function splitByFontSupport(
  text: string,
  primary: LoadedFontEntry,
  fallbacks: LoadedFontEntry[],
  dropped?: Set<string>
): Array<{ text: string; entry: LoadedFontEntry }> {
  const result: Array<{ text: string; entry: LoadedFontEntry }> = [];
  let curEntry: LoadedFontEntry | null = null;
  let curStr = '';

  const pickEntryForCodePoint = (cp: number, current: LoadedFontEntry | null): LoadedFontEntry | null => {
    // Keep emoji joiners, variation selectors and skin tone marks with the font that
    // drew the previous character, so emoji sequences stay in one shaping run.
    if (current && isJoinerOrEmojiModifier(cp) && current.supportedCodePoints.has(cp)) {
      return current;
    }
    if (primary.supportedCodePoints.size === 0 || primary.supportedCodePoints.has(cp)) {
      return primary;
    }
    for (const fb of fallbacks) {
      if (fb.supportedCodePoints.has(cp)) {
        return fb;
      }
    }
    return null;
  };

  for (const ch of text) {
    const cp = ch.codePointAt(0);
    if (cp === undefined) continue;
    const chosen = pickEntryForCodePoint(cp, curEntry);
    if (!chosen) {
      if (dropped && !/\s/.test(ch) && !isInvisibleTextCodePoint(cp)) {
        dropped.add(ch);
      }
      continue;
    }

    if (curEntry === chosen) {
      curStr += ch;
    } else {
      if (curEntry && curStr) {
        result.push({ text: curStr, entry: curEntry });
      }
      curEntry = chosen;
      curStr = ch;
    }
  }

  if (curEntry && curStr) {
    result.push({ text: curStr, entry: curEntry });
  }
  return result;
}

async function drawVectorTextLayer(
  pdfDoc: PDFDocument,
  page: PDFPage,
  fontManager: VectorFontManager,
  sheet: HTMLElement,
  sheetRect: DOMRect,
  pageWidthPt: number,
  pageHeightPt: number,
  colorConv: CssColorConverter,
  droppedChars: Set<string>
): Promise<void> {
  const tokens = extractVectorWordTokens(sheet, sheetRect, pageWidthPt, pageHeightPt, colorConv);
  if (tokens.length === 0) return;

  const pageFontKeys = new Map<PDFFont, PDFName>();
  const getPageFontKey = (entry: LoadedFontEntry): PDFName => {
    let key = pageFontKeys.get(entry.font);
    if (!key) {
      page.setFont(entry.font);
      key = (page as unknown as { fontKey: PDFName }).fontKey;
      pageFontKeys.set(entry.font, key);
    }
    return key;
  };

  // Preload every family/variant needed on this page in parallel
  const uniquePairs = new Map<string, { family: string; style: FontVariantKey }>();
  for (const t of tokens) {
    const k = `${t.fontFamily}::${t.fontStyle}`;
    if (!uniquePairs.has(k)) {
      uniquePairs.set(k, { family: t.fontFamily, style: t.fontStyle });
    }
  }
  await Promise.all(
    Array.from(uniquePairs.values()).map((p) => fontManager.getFontEntry(p.family, p.style))
  );

  // Lazy-load symbol fallback fonts ONLY if at least one character on this page is missing from its primary font
  let needsSymbolFallbacks = false;
  for (const t of tokens) {
    const entry = await fontManager.getFontEntry(t.fontFamily, t.fontStyle);
    if (entry.supportedCodePoints.size > 0) {
      for (const ch of t.text) {
        const cp = ch.codePointAt(0);
        if (cp !== undefined && !entry.supportedCodePoints.has(cp)) {
          needsSymbolFallbacks = true;
          break;
        }
      }
    }
    if (needsSymbolFallbacks) break;
  }

  let fallbackListNormal: LoadedFontEntry[] = [];
  let fallbackListBold: LoadedFontEntry[] = [];
  if (needsSymbolFallbacks) {
    const symbolFallbacks = await fontManager.ensureFallbackSymbolFonts();
    fallbackListNormal = [
      symbolFallbacks.notoArabicNormal,
      symbolFallbacks.notoDevanagariNormal,
      symbolFallbacks.notoEmojiNormal,
      symbolFallbacks.notoSansNormal,
      symbolFallbacks.notoMath,
      symbolFallbacks.notoSym2,
      // Chinese is last so its large font only embeds when CJK text is present.
      symbolFallbacks.notoScNormal
    ];
    fallbackListBold = [
      symbolFallbacks.notoArabicBold,
      symbolFallbacks.notoArabicNormal,
      symbolFallbacks.notoDevanagariNormal,
      symbolFallbacks.notoEmojiNormal,
      symbolFallbacks.notoSansBold,
      symbolFallbacks.notoSansNormal,
      symbolFallbacks.notoMath,
      symbolFallbacks.notoSym2,
      symbolFallbacks.notoScNormal
    ];
  }

  // Group adjacent same-style tokens on the same physical line into continuous TJ runs
  // so PDF viewers select whole phrases seamlessly with exact DOM word coordinates.
  interface TextRunGroup {
    tokens: VectorWordToken[];
    entry: LoadedFontEntry;
    fontSizePt: number;
    letterSpacingPt: number;
    baselineYPt: number;
    color: ParsedColor;
    colorKey: string;
    isBold: boolean;
  }

  const runs: TextRunGroup[] = [];
  let activeRun: TextRunGroup | null = null;

  for (const tok of tokens) {
    const entry = await fontManager.getFontEntry(tok.fontFamily, tok.fontStyle);
    const canJoin =
      activeRun !== null &&
      activeRun.entry === entry &&
      Math.abs(activeRun.fontSizePt - tok.fontSizePt) < 0.08 &&
      Math.abs(activeRun.letterSpacingPt - tok.letterSpacingPt) < 0.08 &&
      Math.abs(activeRun.baselineYPt - tok.baselineYPt) < 0.15 &&
      activeRun.colorKey === tok.colorKey &&
      !tok.isDropCap &&
      !tok.isSubOrSuper &&
      !activeRun.tokens[activeRun.tokens.length - 1].isDropCap &&
      !activeRun.tokens[activeRun.tokens.length - 1].isSubOrSuper &&
      !containsRtlText(tok.text) &&
      !containsRtlText(activeRun.tokens[activeRun.tokens.length - 1].text) &&
      (() => {
        const last = activeRun.tokens[activeRun.tokens.length - 1];
        const gap = tok.xPt - (last.xPt + last.widthPt);
        return gap >= -1.0 && gap <= tok.fontSizePt * 1.35;
      })();

    if (canJoin && activeRun) {
      activeRun.tokens.push(tok);
    } else {
      if (activeRun) runs.push(activeRun);
      activeRun = {
        tokens: [tok],
        entry,
        fontSizePt: tok.fontSizePt,
        letterSpacingPt: tok.letterSpacingPt,
        baselineYPt: tok.baselineYPt,
        color: tok.color,
        colorKey: tok.colorKey,
        isBold: tok.fontStyle === 'bold' || tok.fontStyle === 'bolditalic'
      };
    }
  }
  if (activeRun) runs.push(activeRun);

  const operators: PDFOperator[] = [pushGraphicsState(), beginText()];
  let lastColorKey = '';
  let lastFontKeyName = '';
  let lastFontSizeStr = '';
  let lastCharSpaceStr = '';
  let lastTzStr = '100.00';
  let lastLineBaselineY = -9999;
  let lastLineVisualEndX = -9999;
  let lastLineHadTrailingSpace = false;
  let lastRunHadRtl = false;
  let emitted = false;

  const setTzIfNeeded = (pct: number) => {
    const s = pct.toFixed(2);
    if (s !== lastTzStr) {
      operators.push(PDFOperator.of(PDFOperatorNames.SetTextHorizontalScaling, [PDFNumber.of(Number(s))]));
      lastTzStr = s;
    }
  };

  for (const run of runs) {
    const fallbacks = run.isBold ? fallbackListBold : fallbackListNormal;
    const firstTok = run.tokens[0];
    const lastTokInRun = run.tokens[run.tokens.length - 1];

    const fullRunText = run.tokens.map((t) => (t.hasTrailingSpace ? `${t.text} ` : t.text)).join('');
    const primarySegments = needsSymbolFallbacks
      ? splitByFontSupport(fullRunText, run.entry, fallbacks, droppedChars)
      : [{ text: fullRunText, entry: run.entry }];
    const isSinglePrimaryFont =
      primarySegments.length === 1 && primarySegments[0].entry === run.entry;

    if (run.colorKey !== lastColorKey) {
      operators.push(setFillingColor(toPdfRgb(run.color)));
      lastColorKey = run.colorKey;
    }

    const rawCsPt = Math.abs(run.letterSpacingPt) > 0.05 ? run.letterSpacingPt : 0;

    // Non-overlapping anchor check against previous run on the same physical visual line
    const sameLineAsPrevRun = Math.abs(run.baselineYPt - lastLineBaselineY) < Math.max(run.fontSizePt * 0.45, 2.0);
    let runStartX = firstTok.xPt;
    if (
      !containsRtlText(firstTok.text) &&
      !lastRunHadRtl &&
      sameLineAsPrevRun &&
      lastLineVisualEndX > -9000 &&
      firstTok.xPt >= lastLineVisualEndX - run.fontSizePt * 1.5
    ) {
      const minGap = lastLineHadTrailingSpace ? Math.max(run.fontSizePt * 0.18, 1.2) : -0.3;
      if (runStartX < lastLineVisualEndX + minGap) {
        runStartX = lastLineVisualEndX + minGap;
      }
    }

    if (isSinglePrimaryFont) {
      // Compute wordScale (Tz) so embedded font glyph widths match DOM word widths without colliding or leaving wide gaps
      let domWordsWidthPt = 0;
      let ttfWordsWidthPt = 0;
      for (const tok of run.tokens) {
        domWordsWidthPt += tok.widthPt;
        try {
          ttfWordsWidthPt +=
            run.entry.font.widthOfTextAtSize(tok.text, run.fontSizePt) +
            Math.max(0, tok.text.length - 1) * rawCsPt;
        } catch {
          ttfWordsWidthPt += tok.widthPt;
        }
      }

      const rawScale =
        ttfWordsWidthPt > 1 && domWordsWidthPt > 1 ? domWordsWidthPt / ttfWordsWidthPt : 1;
      const minWordScale = containsRtlText(fullRunText) ? 0.5 : 0.74;
      const wordScale = Math.min(1.22, Math.max(minWordScale, rawScale));
      const tzPct = Math.abs(wordScale - 1) <= 0.015 ? 100 : wordScale * 100;
      const effectiveScale = tzPct / 100;
      const effectiveTc = effectiveScale > 0 ? Number((rawCsPt / effectiveScale).toFixed(3)) : 0;

      setTzIfNeeded(tzPct);

      const csStr = effectiveTc.toFixed(3);
      if (csStr !== lastCharSpaceStr) {
        operators.push(setCharacterSpacing(effectiveTc));
        lastCharSpaceStr = csStr;
      }

      const fKey = getPageFontKey(run.entry);
      const sizeStr = run.fontSizePt.toFixed(2);
      if (fKey.asString() !== lastFontKeyName || sizeStr !== lastFontSizeStr) {
        operators.push(setFontAndSize(fKey, Number(sizeStr)));
        lastFontKeyName = fKey.asString();
        lastFontSizeStr = sizeStr;
      }

      operators.push(
        setTextMatrix(
          1,
          0,
          0,
          1,
          Number(runStartX.toFixed(2)),
          Number(run.baselineYPt.toFixed(2))
        )
      );

      registerFontGlyphsForText(run.entry, fullRunText);
      try {
        if (run.tokens.length === 1) {
          const singleStr = firstTok.hasTrailingSpace ? `${firstTok.text} ` : firstTok.text;
          if (containsRtlText(firstTok.text)) {
            registerFontGlyphsForText(run.entry, firstTok.text);
            operators.push(
              showText(encodeRtlRunWithSpace(run.entry.font, firstTok.text, firstTok.hasTrailingSpace))
            );
          } else {
            operators.push(showText(run.entry.font.encodeText(singleStr)));
          }
          const wordOnlyW =
            (run.entry.font.widthOfTextAtSize(firstTok.text, run.fontSizePt) +
              firstTok.text.length * effectiveTc) *
            effectiveScale;
          lastLineVisualEndX = runStartX + wordOnlyW;
          lastLineBaselineY = run.baselineYPt;
          lastLineHadTrailingSpace = firstTok.hasTrailingSpace;
          emitted = true;
        } else {
          // Draw each word on its own DOM x with its own horizontal scale so the
          // PDF glyph widths match the preview's word widths (no inter-word gaps).
          let prevWordEndX = runStartX;
          for (let ti = 0; ti < run.tokens.length; ti++) {
            const tok = run.tokens[ti];
            const minSafeX =
              ti > 0 && run.tokens[ti - 1].hasTrailingSpace
                ? prevWordEndX + Math.max(run.fontSizePt * 0.18, 1.2)
                : ti > 0
                ? prevWordEndX - 0.3
                : runStartX;
            const targetX = ti > 0 ? Math.max(tok.xPt, minSafeX) : runStartX;

            // Per-word scale: make the embedded font's word width match the DOM word width.
            const domW = tok.widthPt;
            let ttfW = 0;
            try {
              ttfW = run.entry.font.widthOfTextAtSize(tok.text, run.fontSizePt) + tok.text.length * rawCsPt;
            } catch {
              ttfW = domW;
            }
            const rawWordScale = ttfW > 1 && domW > 1 ? domW / ttfW : 1;
            const wordScale = Math.min(1.22, Math.max(0.74, rawWordScale));
            const tzPct = Math.abs(wordScale - 1) <= 0.015 ? 100 : wordScale * 100;
            const effectiveWordScale = tzPct / 100;
            const effectiveWordTc = effectiveWordScale > 0 ? Number((rawCsPt / effectiveWordScale).toFixed(3)) : 0;

            setTzIfNeeded(tzPct);
            const csStr = effectiveWordTc.toFixed(3);
            if (csStr !== lastCharSpaceStr) {
              operators.push(setCharacterSpacing(effectiveWordTc));
              lastCharSpaceStr = csStr;
            }

            operators.push(
              setTextMatrix(
                1,
                0,
                0,
                1,
                Number(targetX.toFixed(2)),
                Number(run.baselineYPt.toFixed(2))
              )
            );

            const piece = tok.hasTrailingSpace ? `${tok.text} ` : tok.text;
            try {
              operators.push(showText(run.entry.font.encodeText(piece)));
            } catch {
              // Skip unencodable word safely
            }

            const pieceW = (run.entry.font.widthOfTextAtSize(piece, run.fontSizePt) + piece.length * effectiveWordTc) * effectiveWordScale;
            prevWordEndX = targetX + pieceW;
          }

          lastLineVisualEndX = prevWordEndX;
          lastLineBaselineY = run.baselineYPt;
          lastLineHadTrailingSpace = lastTokInRun.hasTrailingSpace;
          emitted = true;
        }
      } catch {
        // Skip unencodable token run safely
      }
    } else {
      // Multi-font / Symbol-containing run: reset Tz to 100 and draw each segment without overlap
      setTzIfNeeded(100);
      const csPt = Number(rawCsPt.toFixed(3));
      const csStr = csPt.toFixed(3);
      if (csStr !== lastCharSpaceStr) {
        operators.push(setCharacterSpacing(csPt));
        lastCharSpaceStr = csStr;
      }

      let curLineX = runStartX;
      for (let ti = 0; ti < run.tokens.length; ti++) {
        const tok = run.tokens[ti];
        if (containsRtlText(tok.text)) {
          // Right-to-left run: encode the word as one shaped unit, then put the word space
          // after its glyphs. This keeps the visual look and gives copied text real letters.
          const rtlSegments = splitByFontSupport(tok.text, run.entry, fallbacks, droppedChars);
          if (rtlSegments.length === 1) {
            const rtlEntry = rtlSegments[0].entry;
            try {
              registerFontGlyphsForText(rtlEntry, tok.text);
              const fKey = getPageFontKey(rtlEntry);
              const sizeStr = run.fontSizePt.toFixed(2);
              if (fKey.asString() !== lastFontKeyName || sizeStr !== lastFontSizeStr) {
                operators.push(setFontAndSize(fKey, Number(sizeStr)));
                lastFontKeyName = fKey.asString();
                lastFontSizeStr = sizeStr;
              }
              const rtlX = ti === 0 ? runStartX : tok.xPt;
              const ttfWidth = rtlEntry.font.widthOfTextAtSize(tok.text, run.fontSizePt);
              const rawRtlScale = ttfWidth > 0.1 && tok.widthPt > 0.1 ? tok.widthPt / ttfWidth : 1;
              // Fallback Arabic fonts are wider than the browser font, so fit each word to its
              // text box instead of letting neighbouring words touch.
              const rtlScale = Math.min(1.22, Math.max(0.5, rawRtlScale));
              const rtlTzPct = Math.abs(rtlScale - 1) <= 0.015 ? 100 : rtlScale * 100;
              const rtlEffectiveScale = rtlTzPct / 100;
              setTzIfNeeded(rtlTzPct);
              operators.push(
                setTextMatrix(1, 0, 0, 1, Number(rtlX.toFixed(2)), Number(run.baselineYPt.toFixed(2))),
                showText(encodeRtlRunWithSpace(rtlEntry.font, tok.text, tok.hasTrailingSpace))
              );
              let rtlWidth = ttfWidth;
              if (tok.hasTrailingSpace) {
                rtlWidth += rtlEntry.font.widthOfTextAtSize(' ', run.fontSizePt);
              }
              curLineX = rtlX + rtlWidth * rtlEffectiveScale;
              emitted = true;
              continue;
            } catch {
              // Use the generic segment path below if this run cannot be encoded.
            }
          }
        }
        const minGap = ti > 0 && run.tokens[ti - 1].hasTrailingSpace ? Math.max(run.fontSizePt * 0.18, 1.2) : 0;
        let segX = ti === 0 ? runStartX : Math.max(tok.xPt, curLineX + minGap);
        const wordStr = tok.hasTrailingSpace ? `${tok.text} ` : tok.text;
        const segments = splitByFontSupport(wordStr, run.entry, fallbacks, droppedChars);

        for (const seg of segments) {
          try {
            // Register shaped glyphs for scripts with conjuncts (Hindi, etc.) and emoji
            // sequences, so copy and search keep the right letters.
            registerFontGlyphsForText(seg.entry, seg.text);
            const fKey = getPageFontKey(seg.entry);
            const sizeStr = run.fontSizePt.toFixed(2);
            if (fKey.asString() !== lastFontKeyName || sizeStr !== lastFontSizeStr) {
              operators.push(setFontAndSize(fKey, Number(sizeStr)));
              lastFontKeyName = fKey.asString();
              lastFontSizeStr = sizeStr;
            }
            // Devanagari draws some marks before their consonant. The glyphs stay in
            // visual order, and ActualText gives viewers the typed logical spelling for
            // copy and search.
            if (containsDevanagari(seg.text)) {
              operators.push(
                PDFOperator.of(PDFOperatorNames.BeginMarkedContentSequence, [
                  PDFName.of('Span'),
                  // pdf-lib accepts a PDFDict here at run time; its type list leaves it out.
                  pdfDoc.context.obj({ ActualText: PDFHexString.fromText(seg.text) }) as unknown as PDFName
                ])
              );
            }
            operators.push(
              setTextMatrix(1, 0, 0, 1, Number(segX.toFixed(2)), Number(run.baselineYPt.toFixed(2))),
              showText(seg.entry.font.encodeText(seg.text))
            );
            if (containsDevanagari(seg.text)) {
              operators.push(PDFOperator.of(PDFOperatorNames.EndMarkedContent));
            }
            segX += seg.entry.font.widthOfTextAtSize(seg.text, run.fontSizePt) + seg.text.length * csPt;
            emitted = true;
          } catch {
            // Skip unencodable glyph cleanly
          }
        }
        curLineX = segX;
      }
      lastLineVisualEndX = curLineX;
      lastLineBaselineY = run.baselineYPt;
      lastLineHadTrailingSpace = lastTokInRun.hasTrailingSpace;
    }
    lastRunHadRtl = run.tokens.some((t) => containsRtlText(t.text));
  }

  if (emitted) {
    if (lastTzStr !== '100.00') {
      operators.push(PDFOperator.of(PDFOperatorNames.SetTextHorizontalScaling, [PDFNumber.of(100)]));
    }
    if (lastCharSpaceStr !== '0.000') {
      operators.push(setCharacterSpacing(0));
    }
    operators.push(endText(), popGraphicsState());
    page.pushOperators(...operators);
  }
}

// ============================================================================
// Hidden Mobile Ancestor & Zoom Transform Helpers
// ============================================================================

interface RestorableStyle {
  el: HTMLElement;
  prevDisplay: string;
  prevPosition: string;
  prevLeft: string;
  prevTop: string;
  prevVisibility: string;
  prevPointerEvents: string;
}

function temporarilyRevealHiddenSheetAncestors(sheets: HTMLElement[]): () => void {
  const modified: RestorableStyle[] = [];
  const seen = new Set<HTMLElement>();

  for (const sheet of sheets) {
    let cur: HTMLElement | null = sheet;
    while (cur && cur !== document.body) {
      if (!seen.has(cur)) {
        const cs = window.getComputedStyle(cur);
        if (cs.display === 'none') {
          seen.add(cur);
          modified.push({
            el: cur,
            prevDisplay: cur.style.display,
            prevPosition: cur.style.position,
            prevLeft: cur.style.left,
            prevTop: cur.style.top,
            prevVisibility: cur.style.visibility,
            prevPointerEvents: cur.style.pointerEvents
          });
          cur.style.display = 'block';
          cur.style.position = 'fixed';
          cur.style.left = '-99999px';
          cur.style.top = '0';
          cur.style.visibility = 'visible';
          cur.style.pointerEvents = 'none';
        }
      }
      cur = cur.parentElement;
    }
  }

  if (modified.length > 0) {
    void document.body.offsetHeight;
  }

  return () => {
    for (const item of modified) {
      item.el.style.display = item.prevDisplay;
      item.el.style.position = item.prevPosition;
      item.el.style.left = item.prevLeft;
      item.el.style.top = item.prevTop;
      item.el.style.visibility = item.prevVisibility;
      item.el.style.pointerEvents = item.prevPointerEvents;
    }
  };
}

// ============================================================================
// Emergency Fallback Rasterizer (only triggered if vector pipeline throws)
// ============================================================================

function replaceCssFunction(
  input: string,
  fnNames: string[],
  replacer: (fullExpr: string) => string
): string {
  const lower = input.toLowerCase();
  let out = '';
  let i = 0;

  while (i < input.length) {
    let matchedName: string | null = null;
    for (const name of fnNames) {
      const prefix = `${name}(`;
      if (lower.startsWith(prefix, i)) {
        const prevChar = i > 0 ? lower[i - 1] : ' ';
        if (!/[a-z0-9_-]/.test(prevChar)) {
          matchedName = name;
          break;
        }
      }
    }

    if (!matchedName) {
      out += input[i];
      i++;
      continue;
    }

    const start = i;
    let j = i + matchedName.length + 1;
    let depth = 1;
    while (j < input.length && depth > 0) {
      const ch = input[j];
      if (ch === '(') depth++;
      else if (ch === ')') depth--;
      j++;
    }

    if (depth === 0) {
      const fullExpr = input.slice(start, j);
      out += replacer(fullExpr);
      i = j;
    } else {
      out += input[i];
      i++;
    }
  }

  return out;
}

function createCssColorNormalizer(): (cssText: string) => string {
  const cache = new Map<string, string>();
  const varCache = new Map<string, string>();
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const rootStyle =
    typeof document !== 'undefined' && document.documentElement
      ? window.getComputedStyle(document.documentElement)
      : null;

  const getCssVar = (name: string): string => {
    if (varCache.has(name)) return varCache.get(name) || '';
    const val = rootStyle ? rootStyle.getPropertyValue(name).trim() : '';
    varCache.set(name, val);
    return val;
  };

  const resolveVarsInExpr = (expr: string, depth: number = 0): string => {
    if (depth > 4 || !expr.includes('var(')) return expr;
    return replaceCssFunction(expr, ['var'], (fullVar) => {
      const inner = fullVar.slice(4, -1).trim();
      let commaIdx = -1;
      let parenDepth = 0;
      for (let k = 0; k < inner.length; k++) {
        if (inner[k] === '(') parenDepth++;
        else if (inner[k] === ')') parenDepth--;
        else if (inner[k] === ',' && parenDepth === 0) {
          commaIdx = k;
          break;
        }
      }
      const varName = (commaIdx >= 0 ? inner.slice(0, commaIdx) : inner).trim();
      const fallback = commaIdx >= 0 ? inner.slice(commaIdx + 1).trim() : '';
      const resolved = getCssVar(varName) || fallback;
      if (!resolved) return fullVar;
      return resolveVarsInExpr(resolved, depth + 1);
    });
  };

  const resolveColor = (expr: string): string => {
    const expanded = resolveVarsInExpr(expr);
    const cached = cache.get(expanded);
    if (cached) return cached;
    if (!ctx) return '#111111';
    try {
      const sentinel = 'rgba(1, 2, 3, 0)';
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = sentinel;
      const sentinelCanonical = ctx.fillStyle;
      ctx.fillStyle = expanded;
      if (ctx.fillStyle === sentinelCanonical) {
        return expr;
      }
      ctx.fillRect(0, 0, 1, 1);
      const data = ctx.getImageData(0, 0, 1, 1).data;
      const a = Number((data[3] / 255).toFixed(3));
      const rgba =
        a >= 1
          ? `rgb(${data[0]}, ${data[1]}, ${data[2]})`
          : `rgba(${data[0]}, ${data[1]}, ${data[2]}, ${a})`;
      cache.set(expanded, rgba);
      return rgba;
    } catch {
      return expr;
    }
  };

  return (cssText: string): string => {
    if (!cssText) return cssText;
    const lower = cssText.toLowerCase();
    if (!lower.includes('oklch(') && !lower.includes('oklab(') && !lower.includes('color-mix(')) {
      return cssText;
    }
    return replaceCssFunction(cssText, ['color-mix', 'oklch', 'oklab'], (m) => resolveColor(m));
  };
}

function normalizeClonedStylesForHtml2Canvas(clonedDoc: Document): void {
  const normalizeCss = createCssColorNormalizer();
  for (const styleEl of Array.from(clonedDoc.querySelectorAll('style'))) {
    if (styleEl.textContent) {
      styleEl.textContent = normalizeCss(styleEl.textContent);
    }
  }
  for (const linkEl of Array.from(clonedDoc.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'))) {
    try {
      const sheet = linkEl.sheet;
      if (!sheet) continue;
      const rules = sheet.cssRules;
      if (!rules || rules.length === 0) continue;
      let combined = '';
      let hasModernColor = false;
      for (let i = 0; i < rules.length; i++) {
        const ruleText = rules[i].cssText;
        if (ruleText.includes('oklch(') || ruleText.includes('oklab(') || ruleText.includes('color-mix(')) {
          hasModernColor = true;
        }
        combined += ruleText + '\n';
      }
      if (hasModernColor) {
        const replacement = clonedDoc.createElement('style');
        replacement.textContent = normalizeCss(combined);
        linkEl.parentNode?.insertBefore(replacement, linkEl);
        linkEl.disabled = true;
        linkEl.remove();
      }
    } catch {
      // skip cross-origin sheets
    }
  }
  for (const el of Array.from(clonedDoc.querySelectorAll<HTMLElement>('[style]'))) {
    const attr = el.getAttribute('style');
    if (attr && (attr.includes('oklch(') || attr.includes('oklab(') || attr.includes('color-mix('))) {
      el.setAttribute('style', normalizeCss(attr));
    }
  }
}

async function renderSheetFallback(sheet: HTMLElement): Promise<string> {
  const fallbackOptions = {
    quality: 0.95,
    pixelRatio: 2,
    cacheBust: false,
    skipFonts: true,
    fontEmbedCSS: ' ',
    backgroundColor: sheet.style.backgroundColor || '#ffffff',
    style: {
      boxShadow: 'none',
      borderRadius: '0px',
      margin: '0px',
      transform: 'none',
      transition: 'none'
    }
  };

  try {
    return await toJpeg(sheet, fallbackOptions);
  } catch {
    return await toPng(sheet, fallbackOptions);
  }
}

async function renderSheetToDataUrlFallback(sheet: HTMLElement): Promise<string> {
  const targetWidth = sheet.offsetWidth || 794;
  const targetHeight = Math.max(sheet.offsetHeight || 1123, sheet.scrollHeight || 1123);

  const sandbox = document.createElement('div');
  sandbox.style.position = 'fixed';
  sandbox.style.top = '0';
  sandbox.style.left = '0';
  sandbox.style.width = `${targetWidth}px`;
  sandbox.style.height = `${targetHeight}px`;
  sandbox.style.zIndex = '-99999';
  sandbox.style.pointerEvents = 'none';
  sandbox.style.overflow = 'visible';
  sandbox.style.background = sheet.style.backgroundColor || '#ffffff';

  const clone = sheet.cloneNode(true) as HTMLElement;
  clone.style.margin = '0';
  clone.style.transform = 'none';
  clone.style.transition = 'none';
  clone.style.boxShadow = 'none';
  clone.style.border = 'none';
  clone.style.width = `${targetWidth}px`;
  clone.style.height = `${targetHeight}px`;

  sandbox.appendChild(clone);
  document.body.appendChild(sandbox);

  try {
    const canvas = await html2canvas(clone, {
      scale: 300 / 96,
      useCORS: true,
      allowTaint: true,
      logging: false,
      backgroundColor: sheet.style.backgroundColor || '#ffffff',
      scrollX: 0,
      scrollY: 0,
      windowWidth: targetWidth,
      windowHeight: targetHeight,
      onclone: (clonedDoc) => {
        normalizeClonedStylesForHtml2Canvas(clonedDoc);
      },
      ignoreElements: (element) => element.classList?.contains('no-print') || false
    });
    return canvas.toDataURL('image/jpeg', 0.92);
  } catch {
    return await renderSheetFallback(clone);
  } finally {
    if (sandbox.parentElement) {
      sandbox.parentElement.removeChild(sandbox);
    }
  }
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const parts = dataUrl.split(',');
  const base64 = parts.length > 1 ? parts[1] : parts[0];
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

function normalizeMetadataAscii(raw: string): string {
  return (raw || '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// ============================================================================
// Primary Export API: Pure Vector Direct PDF Compiler
// ============================================================================

/**
 * Direct Native Vector PDF Creator & Downloader:
 * Compiles each rendered `.textbook-page-sheet` directly into a genuine vector PDF
 * using pdf-lib + @pdf-lib/fontkit with real embedded TrueType Google Fonts, crisp vector
 * borders/backgrounds/tables, high-DPI SVG icons, and exact DOM-aligned word selection.
 */
/**
 * Draws the text watermark as a real PDF layer (so preview and PDF agree exactly).
 * The DOM watermark is skipped by the text walker and rendered here instead,
 * because rotated DOM text cannot be extracted as upright word tokens.
 */
async function drawWatermarkLayer(
  pdfDoc: PDFDocument,
  page: PDFPage,
  sheet: HTMLElement,
  sheetRect: DOMRect,
  pageWidthPt: number,
  pageHeightPt: number,
  colorConv: CssColorConverter,
  droppedChars: Set<string>
): Promise<void> {
  const layer = sheet.querySelector<HTMLElement>('[data-watermark="true"]');
  if (!layer) return;

  const rawText = layer.getAttribute('data-watermark-text') || '';
  // Standard fonts only support WinAnsi; strip code points outside it.
  if (droppedChars) {
    for (const ch of rawText) {
      const cp = ch.codePointAt(0);
      if (cp === undefined) continue;
      const inWinAnsi = (cp >= 0x20 && cp <= 0x7e) || (cp >= 0xa0 && cp <= 0xff) || /\s/.test(ch);
      if (!inWinAnsi && !isInvisibleTextCodePoint(cp)) droppedChars.add(ch);
    }
  }
  const text = rawText.replace(/[^\u0020-\u007E\u00A0-\u00FF]/g, '').trim();
  if (!text) return;

  const colorRaw = layer.getAttribute('data-watermark-color') || '#6b7280';
  const opacity = Math.min(0.65, Math.max(0.02, parseFloat(layer.getAttribute('data-watermark-opacity') || '0.1')));
  const sizePx = Math.max(18, Math.min(220, parseFloat(layer.getAttribute('data-watermark-size') || '76')));
  const angle = Math.max(-90, Math.min(90, parseFloat(layer.getAttribute('data-watermark-angle') || '-30')));
  const tiled = layer.getAttribute('data-watermark-tiled') === '1';

  const scaleX = pageWidthPt / sheetRect.width;
  const baseSizePt = sizePx * scaleX;
  const color = colorConv.parse(colorRaw, opacity);
  const font = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const theta = (-angle * Math.PI) / 180;
  const rotation = degrees(-angle);

  if (tiled) {
    const cols = 3;
    const rows = 4;
    const tileSizePt = Math.max(10, baseSizePt * 0.55);
    const textWidth = font.widthOfTextAtSize(text, tileSizePt);
    const halfVisualH = tileSizePt * 0.35;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const centerX = ((c + 0.5) / cols) * pageWidthPt;
        const centerY = pageHeightPt - ((r + 0.5) / rows) * pageHeightPt;
        const x = centerX - (textWidth / 2) * Math.cos(theta) + halfVisualH * Math.sin(theta);
        const y = centerY - (textWidth / 2) * Math.sin(theta) - halfVisualH * Math.cos(theta);
        page.drawText(text, {
          x,
          y,
          size: tileSizePt,
          font,
          color: toPdfRgb(color),
          opacity: color.a,
          rotate: rotation
        });
      }
    }
    return;
  }

  const textWidth = font.widthOfTextAtSize(text, baseSizePt);
  const halfVisualH = baseSizePt * 0.35;
  const centerX = pageWidthPt / 2;
  const centerY = pageHeightPt / 2;
  const x = centerX - (textWidth / 2) * Math.cos(theta) + halfVisualH * Math.sin(theta);
  const y = centerY - (textWidth / 2) * Math.sin(theta) - halfVisualH * Math.cos(theta);

  page.drawText(text, {
    x,
    y,
    size: baseSizePt,
    font,
    color: toPdfRgb(color),
    opacity: color.a,
    rotate: rotation
  });
}

// ============================================================================
// Layer 2.5: Raster images from the rendered page (the same <img> shown in the preview)
// ============================================================================

function sniffRasterType(bytes: Uint8Array): 'png' | 'jpg' | null {
  if (bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return 'png';
  }
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpg';
  }
  return null;
}

async function fetchImageBytes(src: string): Promise<Uint8Array | null> {
  try {
    if (/^data:/i.test(src)) {
      const comma = src.indexOf(',');
      if (comma < 0) return null;
      const meta = src.slice(0, comma).toLowerCase();
      const payload = src.slice(comma + 1);
      if (meta.includes(';base64')) return dataUrlToUint8Array(src);
      return new TextEncoder().encode(decodeURIComponent(payload));
    }
    if (!/^https?:/i.test(src)) return null;
    const resp = await fetch(src, { mode: 'cors' });
    if (!resp.ok) return null;
    return new Uint8Array(await resp.arrayBuffer());
  } catch {
    return null;
  }
}

async function drawRasterImages(
  pdfDoc: PDFDocument,
  page: PDFPage,
  sheet: HTMLElement,
  sheetRect: DOMRect,
  pageWidthPt: number,
  pageHeightPt: number
): Promise<void> {
  const scaleX = pageWidthPt / sheetRect.width;
  const scaleY = pageHeightPt / sheetRect.height;
  const imgs = Array.from(sheet.querySelectorAll('img'));

  for (const img of imgs) {
    try {
      if (img.closest('.no-print') || img.closest('svg')) continue;
      const st = window.getComputedStyle(img);
      if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity || '1') <= 0.01) {
        continue;
      }
      const rect = img.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) continue;
      if (
        rect.right < sheetRect.left ||
        rect.left > sheetRect.right ||
        rect.bottom < sheetRect.top ||
        rect.top > sheetRect.bottom
      ) {
        continue;
      }
      const src = img.currentSrc || img.src;
      if (!src) continue;
      const bytes = await fetchImageBytes(src);
      if (!bytes) continue;
      const kind = sniffRasterType(bytes);
      if (!kind) continue;
      const embedded = kind === 'png' ? await pdfDoc.embedPng(bytes) : await pdfDoc.embedJpg(bytes);
      const xPt = (rect.left - sheetRect.left) * scaleX;
      const wPt = rect.width * scaleX;
      const hPt = rect.height * scaleY;
      const yBottomPt = pageHeightPt - (rect.bottom - sheetRect.top) * scaleY;
      if (xPt + wPt < 0 || xPt > pageWidthPt || yBottomPt + hPt < 0 || yBottomPt > pageHeightPt) continue;
      page.drawImage(embedded, { x: xPt, y: yBottomPt, width: wPt, height: hPt });
    } catch {
      // A broken or unsupported image never stops the export
    }
  }
}

// ============================================================================
// Layer 2.6: Clickable links from the rendered page (the same <a> shown in the preview)
// ============================================================================

function drawPdfLinks(
  pdfDoc: PDFDocument,
  page: PDFPage,
  sheet: HTMLElement,
  sheetRect: DOMRect,
  pageWidthPt: number,
  pageHeightPt: number
): void {
  const scaleX = pageWidthPt / sheetRect.width;
  const scaleY = pageHeightPt / sheetRect.height;
  const anchors = Array.from(sheet.querySelectorAll<HTMLAnchorElement>('a[href]'));

  for (const anchor of anchors) {
    try {
      if (anchor.closest('.no-print')) continue;
      const href = anchor.getAttribute('href') || '';
      if (!/^https?:\/\//i.test(href)) continue;
      const rect = anchor.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) continue;
      const xA = (rect.left - sheetRect.left) * scaleX;
      const xB = xA + rect.width * scaleX;
      const yTop = pageHeightPt - (rect.top - sheetRect.top) * scaleY;
      const yBottom = pageHeightPt - (rect.bottom - sheetRect.top) * scaleY;
      const left = Math.max(0, Math.min(pageWidthPt, Math.min(xA, xB)));
      const right = Math.max(0, Math.min(pageWidthPt, Math.max(xA, xB)));
      const bottom = Math.max(0, Math.min(pageHeightPt, Math.min(yTop, yBottom)));
      const top = Math.max(0, Math.min(pageHeightPt, Math.max(yTop, yBottom)));
      if (right - left < 1 || top - bottom < 1) continue;

      const ctx = pdfDoc.context;
      const actionRef = ctx.register(
        ctx.obj({ Type: 'Action', S: 'URI', URI: PDFString.of(href) })
      );
      const annotRef = ctx.register(
        ctx.obj({
          Type: 'Annot',
          Subtype: 'Link',
          Rect: [
            Number(left.toFixed(2)),
            Number(bottom.toFixed(2)),
            Number(right.toFixed(2)),
            Number(top.toFixed(2))
          ],
          Border: [0, 0, 0],
          F: 4,
          A: actionRef
        })
      );
      page.node.addAnnot(annotRef);
    } catch {
      // A broken link never stops the export
    }
  }
}

interface PdfAnchorSheet {
  page: PDFPage;
  sheet: HTMLElement;
  sheetRect: DOMRect;
  pageWidthPt: number;
  pageHeightPt: number;
}

/**
 * Adds clickable in-document links (`<a href="#id">`, used by citation markers)
 * after every page exists, so a link can point to a page that comes later.
 */
function drawPdfAnchorLinks(pdfDoc: PDFDocument, sheets: PdfAnchorSheet[]): void {
  const targets = new Map<string, { page: PDFPage; xPt: number; yPt: number }>();
  for (const entry of sheets) {
    const scaleX = entry.pageWidthPt / entry.sheetRect.width;
    const scaleY = entry.pageHeightPt / entry.sheetRect.height;
    const els = Array.from(entry.sheet.querySelectorAll<HTMLElement>('[id]'));
    for (const el of els) {
      const id = el.id;
      if (!id || !(id.startsWith('ref-') || id.startsWith('h-')) || targets.has(id)) continue;
      if (el.closest('.no-print')) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) continue;
      targets.set(id, {
        page: entry.page,
        xPt: (rect.left - entry.sheetRect.left) * scaleX,
        yPt: entry.pageHeightPt - (rect.top - entry.sheetRect.top) * scaleY
      });
    }
  }
  if (targets.size === 0) return;

  for (const entry of sheets) {
    const scaleX = entry.pageWidthPt / entry.sheetRect.width;
    const scaleY = entry.pageHeightPt / entry.sheetRect.height;
    const anchors = Array.from(entry.sheet.querySelectorAll<HTMLAnchorElement>('a[href^="#"]'));
    for (const anchor of anchors) {
      try {
        if (anchor.closest('.no-print')) continue;
        const id = decodeURIComponent((anchor.getAttribute('href') || '').slice(1));
        const target = targets.get(id);
        if (!target) continue;
        const rect = anchor.getBoundingClientRect();
        if (rect.width < 1 || rect.height < 1) continue;
        const xA = (rect.left - entry.sheetRect.left) * scaleX;
        const xB = xA + rect.width * scaleX;
        const yTop = entry.pageHeightPt - (rect.top - entry.sheetRect.top) * scaleY;
        const yBottom = entry.pageHeightPt - (rect.bottom - entry.sheetRect.top) * scaleY;
        const left = Math.max(0, Math.min(entry.pageWidthPt, Math.min(xA, xB)));
        const right = Math.max(0, Math.min(entry.pageWidthPt, Math.max(xA, xB)));
        const bottom = Math.max(0, Math.min(entry.pageHeightPt, Math.min(yTop, yBottom)));
        const top = Math.max(0, Math.min(entry.pageHeightPt, Math.max(yTop, yBottom)));
        if (right - left < 1 || top - bottom < 1) continue;

        const ctx = pdfDoc.context;
        const dest = PDFArray.withContext(ctx);
        dest.push(target.page.ref);
        dest.push(PDFName.of('XYZ'));
        dest.push(PDFNumber.of(Number(target.xPt.toFixed(2))));
        dest.push(PDFNumber.of(Number(Math.min(entry.pageHeightPt, Math.max(0, target.yPt)).toFixed(2))));
        dest.push(PDFNull);

        const annot = ctx.obj({}) as PDFDict;
        annot.set(PDFName.of('Type'), PDFName.of('Annot'));
        annot.set(PDFName.of('Subtype'), PDFName.of('Link'));
        const rectArr = PDFArray.withContext(ctx);
        rectArr.push(PDFNumber.of(Number(left.toFixed(2))));
        rectArr.push(PDFNumber.of(Number(bottom.toFixed(2))));
        rectArr.push(PDFNumber.of(Number(right.toFixed(2))));
        rectArr.push(PDFNumber.of(Number(top.toFixed(2))));
        annot.set(PDFName.of('Rect'), rectArr);
        const borderArr = PDFArray.withContext(ctx);
        borderArr.push(PDFNumber.of(0));
        borderArr.push(PDFNumber.of(0));
        borderArr.push(PDFNumber.of(0));
        annot.set(PDFName.of('Border'), borderArr);
        annot.set(PDFName.of('F'), PDFNumber.of(4));
        annot.set(PDFName.of('Dest'), dest);
        entry.page.node.addAnnot(ctx.register(annot));
      } catch {
        // A broken link never stops the export
      }
    }
  }
}

export interface PdfOutlineEntry {
  title: string;
  level: number;
  page: PDFPage;
  topPt: number;
}

interface OutlineTreeNode {
  title: string;
  level: number;
  page: PDFPage;
  topPt: number;
  ref: PDFRef;
  children: OutlineTreeNode[];
}

/**
 * Embeds a hierarchical PDF `/Outlines` bookmark tree into `pdfDoc.catalog`
 * so readers (Chrome, Edge, Acrobat, Preview) show clickable chapter headings.
 */
export function addPdfOutlines(pdfDoc: PDFDocument, entries: PdfOutlineEntry[]): void {
  const clean = entries.filter((e) => e.title.trim().length > 0);
  if (clean.length === 0) return;

  const ctx = pdfDoc.context;
  const outlinesRef = ctx.nextRef();

  const root: { level: number; ref: PDFRef; children: OutlineTreeNode[] } = {
    level: -1,
    ref: outlinesRef,
    children: []
  };
  const stack: Array<{ level: number; ref: PDFRef; children: OutlineTreeNode[] }> = [root];

  for (const entry of clean) {
    while (stack.length > 1 && stack[stack.length - 1].level >= entry.level) {
      stack.pop();
    }
    const node: OutlineTreeNode = {
      title: entry.title.trim(),
      level: entry.level,
      page: entry.page,
      topPt: entry.topPt,
      ref: ctx.nextRef(),
      children: []
    };
    stack[stack.length - 1].children.push(node);
    stack.push(node);
  }

  const countDescendants = (children: OutlineTreeNode[]): number => {
    let total = 0;
    for (const child of children) {
      total += 1 + countDescendants(child.children);
    }
    return total;
  };

  const writeChildren = (children: OutlineTreeNode[], parentRef: PDFRef): void => {
    for (let i = 0; i < children.length; i++) {
      const node = children[i];
      const dict = ctx.obj({}) as PDFDict;
      dict.set(PDFName.of('Title'), PDFHexString.fromText(node.title));
      dict.set(PDFName.of('Parent'), parentRef);

      if (i > 0) dict.set(PDFName.of('Prev'), children[i - 1].ref);
      if (i < children.length - 1) dict.set(PDFName.of('Next'), children[i + 1].ref);

      const dest = PDFArray.withContext(ctx);
      dest.push(node.page.ref);
      dest.push(PDFName.of('XYZ'));
      dest.push(PDFNull);
      dest.push(PDFNumber.of(Math.round(node.topPt)));
      dest.push(PDFNull);
      dict.set(PDFName.of('Dest'), dest);

      if (node.children.length > 0) {
        dict.set(PDFName.of('First'), node.children[0].ref);
        dict.set(PDFName.of('Last'), node.children[node.children.length - 1].ref);
        dict.set(PDFName.of('Count'), PDFNumber.of(countDescendants(node.children)));
        writeChildren(node.children, node.ref);
      }

      ctx.assign(node.ref, dict);
    }
  };

  writeChildren(root.children, outlinesRef);

  const outlinesDict = ctx.obj({}) as PDFDict;
  outlinesDict.set(PDFName.of('Type'), PDFName.of('Outlines'));
  outlinesDict.set(PDFName.of('First'), root.children[0].ref);
  outlinesDict.set(PDFName.of('Last'), root.children[root.children.length - 1].ref);
  outlinesDict.set(PDFName.of('Count'), PDFNumber.of(countDescendants(root.children)));
  ctx.assign(outlinesRef, outlinesDict);

  pdfDoc.catalog.set(PDFName.of('Outlines'), outlinesRef);
}

/* -------------------------------------------------------------------------- */
/* Accessibility: tagged PDF structure tree (headings, paragraphs, figures)    */
/* -------------------------------------------------------------------------- */

export type PdfStructTag =
  | 'Document'
  | 'P'
  | 'H1'
  | 'H2'
  | 'H3'
  | 'H4'
  | 'H5'
  | 'H6'
  | 'Figure'
  | 'Table'
  | 'BlockQuote'
  | 'Caption'
  | 'L'
  | 'TOC';

export interface TaggedPdfBlock {
  tag: PdfStructTag;
  text?: string;
  alt?: string;
}

export interface TaggedPdfPage {
  page: PDFPage;
  blocks: TaggedPdfBlock[];
}

/** Maps a preview block type to a PDF structure tag. */
export function structTagForBlockType(type: string): PdfStructTag {
  switch (type) {
    case 'heading-1':
      return 'H1';
    case 'heading-2':
      return 'H2';
    case 'heading-3':
      return 'H3';
    case 'chapter-header':
    case 'title-page':
    case 'back-page':
      return 'H1';
    case 'table':
      return 'Table';
    case 'list-unordered':
    case 'list-ordered':
    case 'references':
      return 'L';
    case 'quote':
    case 'pullquote':
    case 'epigraph':
      return 'BlockQuote';
    case 'image':
      return 'Figure';
    case 'toc':
      return 'TOC';
    default:
      return 'P';
  }
}

/** Reads the semantic blocks of one rendered page for the structure tree. */
export function collectSheetTags(sheet: HTMLElement): TaggedPdfBlock[] {
  const out: TaggedPdfBlock[] = [];
  const nodes = Array.from(sheet.querySelectorAll<HTMLElement>('[data-block-id]'));
  for (const el of nodes) {
    try {
      if (el.closest('.no-print')) continue;
      const type = el.getAttribute('data-block-type') || 'paragraph';
      if (type === 'divider') continue;
      const text = (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 2000);
      const tag = structTagForBlockType(type);
      if (tag === 'Figure') {
        const img = el.querySelector('img');
        out.push({ tag, alt: (img?.getAttribute('alt') || text || 'Image').slice(0, 500), text });
        continue;
      }
      if (!text) continue;
      out.push({ tag, text });
    } catch {
      // A block that cannot be read never stops the export
    }
  }
  return out;
}

/**
 * Adds a PDF structure tree and document language so screen readers can read
 * the file: heading tags, paragraphs, tables, lists and figure alt text.
 * The document catalog gets `/StructTreeRoot`, `/MarkInfo` and `/Lang`.
 */
export function addPdfStructureTags(
  pdfDoc: PDFDocument,
  pages: TaggedPdfPage[],
  options?: { language?: string }
): void {
  const ctx = pdfDoc.context;
  const taggedPages = pages.filter((entry) => entry.blocks.length > 0);
  if (taggedPages.length === 0) return;

  const rootRef = ctx.nextRef();
  const docRef = ctx.nextRef();
  const docKids = PDFArray.withContext(ctx);
  const parentTreeNums = PDFArray.withContext(ctx);

  for (const entry of taggedPages) {
    const pageKids = PDFArray.withContext(ctx);
    entry.blocks.forEach((block, mcid) => {
      const ref = ctx.nextRef();
      const dict = ctx.obj({}) as PDFDict;
      dict.set(PDFName.of('Type'), PDFName.of('StructElem'));
      dict.set(PDFName.of('S'), PDFName.of(block.tag));
      dict.set(PDFName.of('P'), docRef);
      dict.set(PDFName.of('Pg'), entry.page.ref);
      dict.set(PDFName.of('K'), PDFNumber.of(mcid));
      if (block.tag === 'Figure') {
        dict.set(PDFName.of('Alt'), PDFHexString.fromText(block.alt || 'Image'));
      }
      ctx.assign(ref, dict);
      pageKids.push(ref);
      docKids.push(ref);

      // Mark the content stream with the same MCID as the structure element.
      try {
        const props = ctx.obj({ MCID: mcid }) as PDFDict;
        const operatorOf = PDFOperator.of as unknown as (op: string, args?: unknown[]) => PDFOperator;
        entry.page.pushOperators(
          operatorOf('BDC', [PDFName.of(block.tag), props]),
          operatorOf('EMC')
        );
      } catch {
        // Marked content is optional for readers; the tag stays in the tree.
      }
    });

    const parentKey = taggedPages.indexOf(entry);
    try {
      entry.page.node.set(PDFName.of('StructParents'), PDFNumber.of(parentKey));
      parentTreeNums.push(PDFNumber.of(parentKey));
      parentTreeNums.push(ctx.register(pageKids));
    } catch {
      // Parent tree entries are optional for readers that use /K only.
    }
  }

  const docDict = ctx.obj({}) as PDFDict;
  docDict.set(PDFName.of('Type'), PDFName.of('StructElem'));
  docDict.set(PDFName.of('S'), PDFName.of('Document'));
  docDict.set(PDFName.of('P'), rootRef);
  docDict.set(PDFName.of('K'), docKids);
  ctx.assign(docRef, docDict);

  const parentTree = ctx.obj({}) as PDFDict;
  parentTree.set(PDFName.of('Nums'), parentTreeNums);
  const parentTreeRef = ctx.register(parentTree);

  const rootK = PDFArray.withContext(ctx);
  rootK.push(docRef);
  const rootDict = ctx.obj({}) as PDFDict;
  rootDict.set(PDFName.of('Type'), PDFName.of('StructTreeRoot'));
  rootDict.set(PDFName.of('K'), rootK);
  rootDict.set(PDFName.of('ParentTree'), parentTreeRef);
  rootDict.set(PDFName.of('ParentTreeNextKey'), PDFNumber.of(taggedPages.length));
  ctx.assign(rootRef, rootDict);
  pdfDoc.catalog.set(PDFName.of('StructTreeRoot'), rootRef);

  const markInfo = ctx.obj({}) as PDFDict;
  markInfo.set(PDFName.of('Marked'), PDFBool.True);
  pdfDoc.catalog.set(PDFName.of('MarkInfo'), markInfo);
  pdfDoc.catalog.set(PDFName.of('Lang'), PDFString.of(options?.language || 'en-US'));
}

/* -------------------------------------------------------------------------- */
/* Print house: bleed area, crop marks and trim box                           */
/* -------------------------------------------------------------------------- */

export interface PrintHouseOptions {
  cropMarks?: boolean;
  /** Bleed size in millimetres (0-10). Default 3 mm. */
  bleedMm?: number;
}

/**
 * Sets the media, bleed and trim boxes for a print-ready page and draws
 * crop marks at the four trim corners. The page content stays at the trim area.
 */
export function applyPrintMarks(
  pages: PDFPage[],
  trimWidthPt: number,
  trimHeightPt: number,
  options: PrintHouseOptions
): void {
  const bleedMm = Math.max(0, Math.min(10, options.bleedMm ?? 3));
  const bleedPt = (bleedMm * 72) / 25.4;
  const marks = Boolean(options.cropMarks);
  if (bleedPt <= 0 && !marks) return;

  for (const page of pages) {
    page.setMediaBox(-bleedPt, -bleedPt, trimWidthPt + bleedPt * 2, trimHeightPt + bleedPt * 2);
    page.setBleedBox(-bleedPt, -bleedPt, trimWidthPt + bleedPt * 2, trimHeightPt + bleedPt * 2);
    page.setTrimBox(0, 0, trimWidthPt, trimHeightPt);
    if (!marks || bleedPt <= 0) continue;

    const gap = Math.min(1.5, bleedPt / 3);
    const len = Math.max(1.5, bleedPt - gap - 1);
    const corners = [
      { x: 0, y: trimHeightPt, sx: -1, sy: 1 },
      { x: trimWidthPt, y: trimHeightPt, sx: 1, sy: 1 },
      { x: 0, y: 0, sx: -1, sy: -1 },
      { x: trimWidthPt, y: 0, sx: 1, sy: -1 }
    ];
    for (const c of corners) {
      try {
        page.drawLine({
          start: { x: c.x + c.sx * (gap + len), y: c.y },
          end: { x: c.x + c.sx * gap, y: c.y },
          thickness: 0.25,
          color: rgb(0, 0, 0)
        });
        page.drawLine({
          start: { x: c.x, y: c.y + c.sy * gap },
          end: { x: c.x, y: c.y + c.sy * (gap + len) },
          thickness: 0.25,
          color: rgb(0, 0, 0)
        });
      } catch {
        // A crop mark that cannot be drawn never stops the export
      }
    }
  }
}

/**
 * Writes the LaTeX source of each math element as invisible text, so the
 * exported PDF keeps the TeX selectable and searchable while the eye sees
 * the typeset math.
 */
function drawLatexSources(
  page: PDFPage,
  font: PDFFont,
  sheet: HTMLElement,
  sheetRect: DOMRect,
  pageWidthPt: number,
  pageHeightPt: number
): void {
  const scaleX = pageWidthPt / sheetRect.width;
  const scaleY = pageHeightPt / sheetRect.height;
  const nodes = Array.from(sheet.querySelectorAll<HTMLElement>('[data-latex]'));
  for (const el of nodes) {
    try {
      if (el.closest('.no-print')) continue;
      const source = (el.getAttribute('data-latex') || '')
        .replace(/[^\x20-\x7E]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 400);
      if (!source) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) continue;
      if (
        rect.right < sheetRect.left ||
        rect.left > sheetRect.right ||
        rect.bottom < sheetRect.top ||
        rect.top > sheetRect.bottom
      ) {
        continue;
      }
      const xPt = Math.max(0, (rect.left - sheetRect.left) * scaleX);
      const yPt = pageHeightPt - (rect.top - sheetRect.top) * scaleY - 6;
      page.drawText(source, { x: xPt, y: Math.max(0, yPt), size: 6, font, opacity: 0 });
    } catch {
      // A LaTeX text layer that fails never stops the export
    }
  }
}

export type PdfExportQuality = 'searchable' | 'small';
export type PdfExportImageFormat = 'png' | 'jpeg';

export interface PdfExportMetadata {
  author?: string;
  subject?: string;
  keywords?: string;
}

export interface PdfExportOptions {
  /** Set to false to build the PDF without starting a browser download. */
  download?: boolean;
  /** Element id that holds the pages to export; defaults to the staging sheet. */
  containerId?: string;
  /** Print-house sizes: bleed area and crop marks. */
  printHouse?: PrintHouseOptions;
  /** 'searchable' keeps vector text; 'small' renders pages as compressed images. */
  quality?: PdfExportQuality;
  /** 1-based page selection such as "1-3,5". Empty means all pages. */
  pageRange?: string;
  /** Add chapter and heading bookmarks. Default true. */
  bookmarks?: boolean;
  /** User password for the PDF. Given, the file is rasterized and encrypted. */
  password?: string;
  /** Optional text stamped across each page. */
  watermarkText?: string;
  /** Extra PDF document metadata. */
  metadata?: PdfExportMetadata;
  /** Stops the export between steps when the user cancels. */
  signal?: AbortSignal;
}

/**
 * Parses a 1-based page selection like "1-3,5" into 0-based page indices.
 * Returns null when the input is empty or selects every page.
 */
export function parsePageRange(input: string | undefined, totalPages: number): Set<number> | null {
  const text = (input || '').trim();
  if (!text || totalPages <= 0) return null;
  const selected = new Set<number>();
  for (const part of text.split(',')) {
    const token = part.trim();
    if (!token) continue;
    const match = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(token);
    if (!match) continue;
    const start = Math.max(1, parseInt(match[1], 10));
    const end = Math.min(totalPages, parseInt(match[2] ?? match[1], 10));
    for (let page = start; page <= end; page += 1) selected.add(page - 1);
  }
  if (selected.size === 0 || selected.size === totalPages) return null;
  return selected;
}

export async function downloadDirectPdf(
  chapterTitle?: string,
  pageFormat: string = 'A4',
  onProgress?: (progress: PdfExportProgress) => void,
  pageOrientation: 'portrait' | 'landscape' = 'portrait',
  options?: PdfExportOptions
): Promise<PdfExportResult> {
  const customContainer = options?.containerId
    ? document.getElementById(options.containerId)
    : null;
  const container =
    customContainer ||
    document.getElementById('staging-textbook-sheet') ||
    document.getElementById('manual-textbook-sheet') ||
    document.getElementById('textbook-print-container') ||
    document.body;

  const allSheets = Array.from(container.querySelectorAll<HTMLElement>('.textbook-page-sheet'));

  if (allSheets.length === 0) {
    throw new Error('No textbook pages found to export. Please ensure chapter content is loaded.');
  }

  const pageSelection = parsePageRange(options?.pageRange, allSheets.length);
  const sheets = pageSelection
    ? allSheets.filter((_, index) => pageSelection.has(index))
    : allSheets;
  const totalPages = sheets.length;
  const printBleedMm = options?.printHouse
    ? Math.max(0, Math.min(10, options.printHouse.bleedMm ?? 3))
    : 0;
  const printBleedPt = (printBleedMm * 72) / 25.4;
  const baseDims = FORMAT_DIMENSIONS_MM[pageFormat] || FORMAT_DIMENSIONS_MM['A4'];
  const dims =
    pageOrientation === 'landscape'
      ? { width: baseDims.height, height: baseDims.width }
      : baseDims;
  const title = (chapterTitle || 'Textbook_Chapter').trim();

  // Load only the fonts and characters used on the selected pages before reading glyphs.
  await loadFontsForElement(container);

  throwIfCancelled(options?.signal);

  const restoreHidden = temporarilyRevealHiddenSheetAncestors(sheets);
  const printContainer = document.getElementById('textbook-print-container');
  const prevTransform = printContainer ? printContainer.style.transform : '';
  const prevTransition = printContainer ? printContainer.style.transition : '';
  if (printContainer) {
    printContainer.style.transition = 'none';
    printContainer.style.transform = 'none';
    void printContainer.offsetHeight;
  }

  const signal = options?.signal;
  await new Promise((resolve) => setTimeout(resolve, 60));

  const printHouse = options?.printHouse;
  const bleedMm = printHouse
    ? Math.max(0, Math.min(10, printHouse.bleedMm ?? 3))
    : 0;
  const cropMarks = Boolean(printHouse?.cropMarks) && bleedMm > 0;
  const mediaWidth = dims.width + 2 * bleedMm;
  const mediaHeight = dims.height + 2 * bleedMm;

  const parseCssColor = (value: string): [number, number, number] => {
    const match = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(value || '');
    if (match) return [Number(match[1]), Number(match[2]), Number(match[3])];
    return [255, 255, 255];
  };

  const drawRasterCropMarks = (pdf: jsPDF, bleed: number) => {
    if (!cropMarks) return;
    const gapPt = Math.min(1.5, (bleed * 72) / 25.4 / 3);
    const bleedPt = (bleed * 72) / 25.4;
    const lenPt = Math.max(1.5, bleedPt - gapPt - 1);
    const gapMm = (gapPt * 25.4) / 72;
    const lenMm = (lenPt * 25.4) / 72;
    const trimX = bleed;
    const trimY = bleed;
    const trimW = dims.width;
    const trimH = dims.height;
    const corners = [
      { x: trimX, y: trimY + trimH, sx: -1, sy: 1 },
      { x: trimX + trimW, y: trimY + trimH, sx: 1, sy: 1 },
      { x: trimX, y: trimY, sx: -1, sy: -1 },
      { x: trimX + trimW, y: trimY, sx: 1, sy: -1 }
    ];
    pdf.setDrawColor(0, 0, 0);
    pdf.setLineWidth(0.25 * (25.4 / 72));
    for (const c of corners) {
      try {
        pdf.line(c.x + c.sx * (gapMm + lenMm), c.y, c.x + c.sx * gapMm, c.y);
        pdf.line(c.x, c.y + c.sy * gapMm, c.x, c.y + c.sy * (gapMm + lenMm));
      } catch {
        // Crop marks are optional; the PDF still exports without them.
      }
    }
  };

  const rasterOutlineEntries: Array<{ title: string; level: number; pageNumber: number }> = [];
  const seenRasterOutlineKeys = new Set<string>();

  const buildRasterPdf = async (): Promise<PdfExportResult> => {
    try {
      const password = options?.password;
      const pdf = new jsPDF({
        orientation: mediaWidth > mediaHeight ? 'landscape' : 'portrait',
        unit: 'mm',
        format: [mediaWidth, mediaHeight],
        compress: true,
        encryption: password
          ? { userPassword: password, ownerPassword: password, userPermissions: ['print'] }
          : undefined
      });
      pdf.setProperties({
        title: normalizeMetadataAscii(title) || 'Textbook Chapter',
        author: normalizeMetadataAscii(options?.metadata?.author?.trim() || 'Textbook Chapter Designer'),
        subject: normalizeMetadataAscii(options?.metadata?.subject?.trim() || 'Textbook Chapter'),
        keywords: (options?.metadata?.keywords || '').trim()
      });

      for (let i = 0; i < totalPages; i++) {
        throwIfCancelled(signal);
        const sheet = sheets[i];
        onProgress?.({
          currentPage: i + 1,
          totalPages,
          status: 'rendering',
          message: `Rendering page ${i + 1} of ${totalPages}...`
        });

        await pauseForUi(signal);
        const imgData = await renderSheetToDataUrlFallback(sheet);
        const format = imgData.startsWith('data:image/png') ? 'PNG' : 'JPEG';

        // Collect bookmarks for this page (same rules as the vector path).
        if (i === 0) {
          const key = `0-${title || 'Chapter'}`;
          if (!seenRasterOutlineKeys.has(key)) {
            seenRasterOutlineKeys.add(key);
            rasterOutlineEntries.push({ title: title || 'Chapter', level: 0, pageNumber: i + 1 });
          }
        }
        const headingEls = sheet.querySelectorAll<HTMLElement>(
          '[data-block-type="heading-1"], [data-block-type="heading-2"], [data-block-type="heading-3"]'
        );
        for (const el of Array.from(headingEls)) {
          const block = el.closest<HTMLElement>('[data-block-id]');
          if (!block) continue;
          const blockType = block.getAttribute('data-block-type');
          if (blockType !== 'heading-1' && blockType !== 'heading-2' && blockType !== 'heading-3') continue;
          if (el !== block && !block.contains(el)) continue;
          const headingText = (el.textContent || '').replace(/\s+/g, ' ').trim();
          if (!headingText) continue;
          const bType = block.getAttribute('data-block-type') || el.getAttribute('data-block-type');
          const level = bType === 'heading-1' ? 1 : bType === 'heading-2' ? 2 : 3;
          const dedupKey = `${level}-${headingText}`;
          if (seenRasterOutlineKeys.has(dedupKey)) continue;
          seenRasterOutlineKeys.add(dedupKey);
          rasterOutlineEntries.push({ title: headingText, level, pageNumber: i + 1 });
        }

        if (i > 0) pdf.addPage([mediaWidth, mediaHeight], 'portrait');
        const [br, bg, bb] = parseCssColor(window.getComputedStyle(sheet).backgroundColor || '#ffffff');
        if (bleedMm > 0) {
          pdf.setFillColor(br, bg, bb);
          pdf.rect(0, 0, mediaWidth, mediaHeight, 'F');
        }
        pdf.addImage(imgData, format, bleedMm, bleedMm, dims.width, dims.height, undefined, 'SLOW');
        const watermark = options?.watermarkText?.trim();
        if (watermark) {
          pdf.setTextColor(120, 120, 120);
          pdf.setFontSize(Math.min(dims.width, dims.height) * 0.45);
          pdf.text(watermark.slice(0, 60), bleedMm + dims.width / 2, bleedMm + dims.height / 2, {
            align: 'center',
            angle: 35
          });
        }
        drawRasterCropMarks(pdf, bleedMm);
      }

      if (options?.bookmarks !== false) {
        try {
          const stack: Array<{ level: number; node: any }> = [{ level: -1, node: null }];
          for (const entry of rasterOutlineEntries) {
            while (stack.length > 1 && stack[stack.length - 1].level >= entry.level) stack.pop();
            const parent = stack[stack.length - 1].node;
            const node = pdf.outline.add(parent, entry.title.trim(), { pageNumber: entry.pageNumber });
            stack.push({ level: entry.level, node });
          }
        } catch {
          // Bookmarks are optional; the PDF still exports without them.
        }
      }

      onProgress?.({
        currentPage: totalPages,
        totalPages,
        status: 'saving',
        message: 'Packaging PDF...'
      });

      const filename = sanitizeFilename(title);
      const blob = pdf.output('blob');
      const blobUrl = URL.createObjectURL(blob);
      if (options?.download !== false) pdf.save(filename);

      onProgress?.({
        currentPage: totalPages,
        totalPages,
        status: 'done',
        message: 'PDF downloaded!'
      });

      // The raster path keeps text as page images, so no text is dropped.
      return { blob, blobUrl, filename, totalPages, warnings: [] };
    } catch (rasterErr: any) {
      if (isPdfExportCancelled(rasterErr)) throw rasterErr;
      onProgress?.({
        currentPage: 0,
        totalPages,
        status: 'error',
        errorMessage: rasterErr?.message || 'Failed to generate PDF'
      });
      throw rasterErr;
    }
  };

  try {
    throwIfCancelled(signal);
    if (options?.quality === 'small' || options?.password) {
      return await buildRasterPdf();
    }

    const widthPt = (dims.width * 72) / 25.4;
    const heightPt = (dims.height * 72) / 25.4;

    const pdfDoc = await PDFDocument.create();
    pdfDoc.registerFontkit(fontkit);

    const fontManager = new VectorFontManager(pdfDoc);
    const colorConv = new CssColorConverter();
    const droppedChars = new Set<string>();
    let latexFont: PDFFont | null = null;
    try {
      latexFont = await pdfDoc.embedFont(StandardFonts.Helvetica);
    } catch {
      latexFont = null;
    }

    pdfDoc.setTitle(normalizeMetadataAscii(title) || 'Textbook Chapter');
    pdfDoc.setAuthor(normalizeMetadataAscii(options?.metadata?.author?.trim() || 'Textbook Chapter Designer'));
    pdfDoc.setSubject(
      normalizeMetadataAscii(options?.metadata?.subject?.trim() || 'Publication-Grade Vector Textbook Chapter')
    );
    const keywords = options?.metadata?.keywords?.trim();
    if (keywords) pdfDoc.setKeywords(keywords.split(',').map((word) => word.trim()).filter(Boolean));
    pdfDoc.setCreator('Textbook Vector PDF Engine');
    pdfDoc.setProducer('pdf-lib + fontkit');
    pdfDoc.setCreationDate(new Date());
    pdfDoc.setModificationDate(new Date());

    const outlineEntries: PdfOutlineEntry[] = [];
    const seenOutlineKeys = new Set<string>();
    const anchorPages: PdfAnchorSheet[] = [];
    const tagPages: TaggedPdfPage[] = [];

    for (let i = 0; i < totalPages; i++) {
      throwIfCancelled(signal);
      const sheet = sheets[i];

      onProgress?.({
        currentPage: i + 1,
        totalPages,
        status: 'rendering',
        message: `Compiling vector page ${i + 1} of ${totalPages}...`
      });

      await pauseForUi(signal);

      const sheetRect = sheet.getBoundingClientRect();
      if (sheetRect.width < 10 || sheetRect.height < 10) {
        throw new Error(`Sheet ${i + 1} has zero layout dimensions.`);
      }

      const page = pdfDoc.addPage([widthPt, heightPt]);
      anchorPages.push({ page, sheet, sheetRect, pageWidthPt: widthPt, pageHeightPt: heightPt });

      // Bleed area: extend the paper colour past the trim edge, under all other layers.
      if (printBleedPt > 0) {
        try {
          const sheetStyle = window.getComputedStyle(sheet);
          const bg = colorConv.parse(sheetStyle.backgroundColor || '#ffffff', 1);
          page.drawRectangle({
            x: -printBleedPt,
            y: -printBleedPt,
            width: widthPt + printBleedPt * 2,
            height: heightPt + printBleedPt * 2,
            color: bg.a > 0.01 ? toPdfRgb(bg) : rgb(1, 1, 1)
          });
        } catch {
          // Bleed background is optional; the page still exports
        }
      }

      // Layer 1: Paper fill, backgrounds, rounded cards, borders, hairline dividers, table rules
      drawVectorBoxesAndBorders(page, sheet, sheetRect, widthPt, heightPt, colorConv);
      await pauseForUi(signal);

      // Layer 1.5: Text watermark drawn as an explicit PDF layer behind page content
      await drawVectorTextOrSvgSafe(() =>
        drawWatermarkLayer(pdfDoc, page, sheet, sheetRect, widthPt, heightPt, colorConv, droppedChars)
      );

      // Layer 2: Crisp inline SVGs (callouts, quote marks, diagrams)
      await drawVectorTextOrSvgSafe(() =>
        drawVectorSheetSvgs(pdfDoc, page, sheet, sheetRect, widthPt, heightPt)
      );

      // Layer 2.5: Raster images shown in the preview
      await drawVectorTextOrSvgSafe(() =>
        drawRasterImages(pdfDoc, page, sheet, sheetRect, widthPt, heightPt)
      );

      // Layer 2.6: Clickable web links
      await drawVectorTextOrSvgSafe(async () =>
        drawPdfLinks(pdfDoc, page, sheet, sheetRect, widthPt, heightPt)
      );

      // Layer 3: Visible pure vector TrueType typography anchored exactly to DOM word coordinates
      await drawVectorTextLayer(
        pdfDoc,
        page,
        fontManager,
        sheet,
        sheetRect,
        widthPt,
        heightPt,
        colorConv,
        droppedChars
      );

      await pauseForUi(signal);

      // Layer 3.5: Invisible LaTeX source text, selectable and searchable
      if (latexFont) {
        await drawVectorTextOrSvgSafe(async () =>
          drawLatexSources(page, latexFont!, sheet, sheetRect, widthPt, heightPt)
        );
      }

      // Collect structure tags (headings, paragraphs, figures) for this page
      try {
        tagPages.push({ page, blocks: collectSheetTags(sheet) });
      } catch (err) {
        console.warn('Could not collect PDF structure tags:', err);
      }

      // Collect PDF outline bookmarks for this page
      if (i === 0) {
        const chapterDedupKey = `0-${title || 'Chapter'}`;
        if (!seenOutlineKeys.has(chapterDedupKey)) {
          seenOutlineKeys.add(chapterDedupKey);
          outlineEntries.push({ title: title || 'Chapter', level: 0, page, topPt: heightPt });
        }
      }
      const headingEls = sheet.querySelectorAll<HTMLElement>(
        '[data-block-type="heading-1"], [data-block-type="heading-2"], [data-block-type="heading-3"]'
      );
      for (const el of Array.from(headingEls)) {
        // Only real chapter headings become bookmarks. Running headers, callout
        // titles, quiz labels and progress text also carry a heading-* type for
        // styling, so check that the nearest content block is itself a heading.
        const block = el.closest<HTMLElement>('[data-block-id]');
        if (!block) continue;
        const blockType = block.getAttribute('data-block-type');
        if (blockType !== 'heading-1' && blockType !== 'heading-2' && blockType !== 'heading-3') continue;
        // When the wrapper is the heading, el === block; otherwise el is a nested
        // title and must belong to the same block to count.
        if (el !== block && !block.contains(el)) continue;

        const headingText = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (!headingText) continue;
        const bType = block.getAttribute('data-block-type') || el.getAttribute('data-block-type');
        const level = bType === 'heading-1' ? 1 : bType === 'heading-2' ? 2 : 3;
        const r = el.getBoundingClientRect();
        const topPt = Math.max(
          0,
          Math.min(heightPt, heightPt - ((r.top - sheetRect.top) / sheetRect.height) * heightPt)
        );
        const dedupKey = `${level}-${headingText}`;
        if (seenOutlineKeys.has(dedupKey)) continue;
        seenOutlineKeys.add(dedupKey);
        outlineEntries.push({ title: headingText, level, page, topPt });
      }
    }

    try {
      drawPdfAnchorLinks(pdfDoc, anchorPages);
    } catch {
      // In-document links are optional; the PDF still exports without them.
    }
    if (options?.bookmarks !== false) {
      try {
        addPdfOutlines(pdfDoc, outlineEntries);
      } catch {
        // Bookmarks are optional; the PDF still exports without them.
      }
    }

    try {
      addPdfStructureTags(pdfDoc, tagPages, { language: 'en-US' });
    } catch (err) {
      console.warn('Could not add PDF structure tags:', err);
    }

    if (options?.watermarkText?.trim()) {
      try {
        const wmFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
        const wmText = options.watermarkText.trim().slice(0, 60);
        const size = Math.min(widthPt, heightPt) * 0.12;
        for (const page of pdfDoc.getPages()) {
          page.drawText(wmText, {
            x: widthPt * 0.12,
            y: heightPt * 0.45,
            size,
            font: wmFont,
            color: rgb(0.45, 0.45, 0.45),
            opacity: 0.18,
            rotate: degrees(-35)
          });
        }
      } catch {
        // Watermark is optional; the PDF still exports without it.
      }
    }

    if (options?.printHouse &&
      (options.printHouse.cropMarks || (options.printHouse.bleedMm ?? 0) > 0)
    ) {
      try {
        applyPrintMarks(pdfDoc.getPages(), widthPt, heightPt, options.printHouse);
      } catch {
        // Print marks are optional; the PDF still exports without them.
      }
    }

    const warnings: string[] = [];
    const droppedWarning = buildDroppedTextWarning(droppedChars);
    if (droppedWarning) warnings.push(droppedWarning);

    onProgress?.({
      currentPage: totalPages,
      totalPages,
      status: 'saving',
      message: 'Finalizing vector PDF...'
    });

    await pauseForUi(signal, 30);

    const pdfBytes = await pdfDoc.save();
    const blob = new Blob([pdfBytes], { type: 'application/pdf' });
    const blobUrl = URL.createObjectURL(blob);
    const filename = sanitizeFilename(title);

    const isIOS =
      typeof navigator !== 'undefined' &&
      (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

    // On iOS (Safari / Brave WebKit), PdfReadyModal offers native Share Sheet ("Save to Files") and View PDF cleanly
    // without triggering background blob navigation quirks.
    if (!isIOS && options?.download !== false) {
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }

    onProgress?.({
      currentPage: totalPages,
      totalPages,
      status: 'done',
      message: 'Vector PDF downloaded!'
    });

    return {
      blob,
      blobUrl,
      filename,
      totalPages,
      warnings
    };
  } catch (vectorErr) {
    if (isPdfExportCancelled(vectorErr)) throw vectorErr;
    console.warn('Vector PDF compiler encountered unexpected issue, engaging raster fallback...', vectorErr);
    return await buildRasterPdf();
  } finally {
    if (printContainer) {
      printContainer.style.transition = prevTransition;
      printContainer.style.transform = prevTransform;
    }
    restoreHidden();
  }
}

/**
 * Exports each selected page as a separate image file (PNG or JPEG).
 * It is a raster export, so text is not searchable in the resulting files.
 */
export async function downloadDirectImages(
  chapterTitle: string | undefined,
  imageFormat: PdfExportImageFormat,
  onProgress?: (progress: PdfExportProgress) => void,
  options?: PdfExportOptions
): Promise<{ filenames: string[] }> {
  const container =
    (options?.containerId ? document.getElementById(options.containerId) : null) ||
    document.getElementById('staging-textbook-sheet') ||
    document.getElementById('manual-textbook-sheet') ||
    document.getElementById('textbook-print-container') ||
    document.body;

  const allSheets = Array.from(container.querySelectorAll<HTMLElement>('.textbook-page-sheet'));
  if (allSheets.length === 0) {
    throw new Error('No textbook pages found to export. Please ensure chapter content is loaded.');
  }

  const pageSelection = parsePageRange(options?.pageRange, allSheets.length);
  const sheets = pageSelection
    ? allSheets.filter((_, index) => pageSelection.has(index))
    : allSheets;

  const base = sanitizeFilename(chapterTitle).replace(/\.pdf$/i, '') || 'Textbook_Chapter';
  const ext = imageFormat === 'png' ? 'png' : 'jpg';
  const filenames: string[] = [];

  for (let i = 0; i < sheets.length; i++) {
    throwIfCancelled(options?.signal);
    onProgress?.({
      currentPage: i + 1,
      totalPages: sheets.length,
      status: 'rendering',
      message: `Rendering page ${i + 1} of ${sheets.length}...`
    });

    const dataUrl = await renderSheetToDataUrlFallback(sheets[i]);
    const blob = await convertDataUrlToImageBlob(dataUrl, imageFormat);
    const filename = `${base}_page_${i + 1}.${ext}`;
    filenames.push(filename);

    if (options?.download !== false) {
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    }
  }

  onProgress?.({
    currentPage: sheets.length,
    totalPages: sheets.length,
    status: 'done',
    message: 'Images exported!'
  });

  return { filenames };
}

async function convertDataUrlToImageBlob(dataUrl: string, format: PdfExportImageFormat): Promise<Blob> {
  if (format === 'jpeg') {
    const base64 = dataUrl.split(',')[1] || '';
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: 'image/jpeg' });
  }
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const context = canvas.getContext('2d');
        if (!context) {
          reject(new Error('Canvas is not available.'));
          return;
        }
        context.drawImage(image, 0, 0);
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Could not build PNG blob.'));
        }, 'image/png');
      } catch (err) {
        reject(err);
      }
    };
    image.onerror = () => reject(new Error('Could not decode image.'));
    image.src = dataUrl;
  });
}

async function drawVectorTextOrSvgSafe(fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
  } catch {
    // Non-fatal decorative layer guard
  }
}

/**
 * Browser Print / Save as Vector PDF dialog trigger.
 */
export function exportVectorPdf(chapterTitle?: string): void {
  // Use the clean print window so the browser prints only the textbook sheets,
  // not the app chrome. Falls back to the main window if the popup is blocked.
  openPrintableVectorWindow(chapterTitle);
}

function collectDocumentStyleTags(): string {
  if (typeof document === 'undefined') return '';
  const tags: string[] = [];
  const headNodes = document.head.querySelectorAll('link[rel="stylesheet"], style');
  headNodes.forEach((node) => {
    if (node.tagName === 'LINK') {
      const href = (node as HTMLLinkElement).href;
      if (href) {
        tags.push(`<link rel="stylesheet" href="${href.replace(/"/g, '&quot;')}">`);
      }
    } else if (node.tagName === 'STYLE') {
      const cssText = node.textContent || '';
      if (cssText.trim()) {
        tags.push(`<style>${cssText}</style>`);
      }
    }
  });
  return tags.join('\n  ');
}

/**
 * Generates clean HTML formatted for browser print/vector PDF preview.
 */
function generatePrintDocumentHtml(
  title: string,
  dims: { width: number; height: number },
  sheetsHtml: string,
  includePreviewHeader: boolean = false
): string {
  const safeTitle = title.replace(/[<>&"]/g, (ch) =>
    ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '&' ? '&amp;' : '&quot;'
  );
  const baseHref = (typeof document !== 'undefined' ? document.baseURI : '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;');
  const compiledStyles = collectDocumentStyleTags();

  const headerHtml = includePreviewHeader
    ? `<div class="no-print" style="position: sticky; top: 0; left: 0; width: 100%; background: #1c1c1a; color: #fff; padding: 10px 16px; display: flex; flex-wrap: wrap; gap: 10px; justify-content: space-between; align-items: center; z-index: 9999; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-size: 13px; box-shadow: 0 2px 8px rgba(0,0,0,0.2);">
    <div>
      <span style="font-weight: 600; color: #f4f4f5;">Vector Print Preview</span>
      <span style="color: #a1a1aa; margin-left: 8px;">— Choose <strong>Save as PDF</strong> in print options</span>
    </div>
    <div style="display: flex; gap: 8px; align-items: center;">
      <button onclick="window.print()" style="background: #2563eb; color: #fff; border: none; padding: 7px 16px; border-radius: 6px; font-weight: 600; font-size: 13px; cursor: pointer;">
        Print / Save PDF
      </button>
      <button onclick="window.close()" style="background: transparent; color: #d4d4f8; border: 1px solid #3f3f46; padding: 6px 12px; border-radius: 6px; font-size: 13px; cursor: pointer;">
        Close
      </button>
    </div>
  </div>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${safeTitle}</title>
  <base href="${baseHref}">
  ${compiledStyles}
  <style>
    @page {
      size: ${dims.width}mm ${dims.height}mm;
      margin: 0;
    }
    *, *::before, *::after {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    html, body {
      margin: 0;
      padding: 0;
      min-height: 0;
      background: #ffffff;
      font-family: 'Newsreader', serif;
      -webkit-font-smoothing: antialiased;
      -webkit-text-size-adjust: none !important;
      text-size-adjust: none !important;
    }
    @media screen {
      body {
        display: flex;
        flex-direction: column;
        align-items: center;
        background: #f5f5f0;
        padding-bottom: 40px;
        overflow-x: auto;
      }
      .textbook-page-sheet {
        margin: 20px auto !important;
        box-shadow: 0 4px 14px rgba(0,0,0,0.12) !important;
        width: ${dims.width}mm !important;
        min-width: ${dims.width}mm !important;
        min-height: ${dims.height}mm !important;
      }
    }
    .textbook-page-sheet {
      width: ${dims.width}mm !important;
      max-width: ${dims.width}mm !important;
      height: ${dims.height}mm !important;
      max-height: ${dims.height}mm !important;
      min-height: ${dims.height}mm !important;
      padding: var(--tb-page-padding, 48px 56px 48px 56px) !important;
      background: var(--tb-page-bg, #ffffff) !important;
      box-sizing: border-box !important;
      margin: 0 auto !important;
      border: none !important;
      box-shadow: none !important;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
      overflow: hidden !important;
      display: flex !important;
      flex-direction: column !important;
      justify-content: space-between !important;
      page-break-after: always !important;
      break-after: page !important;
      -webkit-text-size-adjust: none !important;
      text-size-adjust: none !important;
    }
    .textbook-page-sheet:last-child {
      page-break-after: auto !important;
      break-after: auto !important;
    }
    @media print {
      html, body {
        background: #ffffff !important;
        margin: 0 !important;
        padding: 0 !important;
        width: 100% !important;
        height: auto !important;
        min-height: 0 !important;
        overflow: visible !important;
        -webkit-text-size-adjust: none !important;
        text-size-adjust: none !important;
      }
      .no-print {
        display: none !important;
      }
      .textbook-page-sheet {
        margin: 0 auto !important;
        box-shadow: none !important;
        border: none !important;
        width: ${dims.width}mm !important;
        max-width: ${dims.width}mm !important;
        height: ${dims.height}mm !important;
        max-height: ${dims.height}mm !important;
        min-height: ${dims.height}mm !important;
        padding: var(--tb-page-padding, 48px 56px 48px 56px) !important;
        background: var(--tb-page-bg, #ffffff) !important;
        box-sizing: border-box !important;
        page-break-inside: avoid !important;
        break-inside: avoid !important;
        overflow: hidden !important;
        display: flex !important;
        flex-direction: column !important;
        justify-content: space-between !important;
        page-break-after: always !important;
        break-after: page !important;
        -webkit-text-size-adjust: none !important;
        text-size-adjust: none !important;
      }
      .textbook-page-sheet:last-child {
        page-break-after: auto !important;
        break-after: auto !important;
      }
      .textbook-page-sheet aside {
        display: block !important;
        page-break-inside: avoid !important;
        break-inside: avoid !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
    }
  </style>
  <script>
    (function() {
      var triggered = false;
      function usedFontSpecs(root) {
        var usage = new Map();
        if (!root || typeof document.createTreeWalker !== 'function') return usage;
        var walker = document.createTreeWalker(root, 4);
        var node = walker.nextNode();
        while (node) {
          var text = node.nodeValue || '';
          var parent = node.parentElement;
          if (text && parent) {
            var style = window.getComputedStyle(parent);
            if (style && style.display !== 'none' && style.visibility !== 'hidden' && style.fontFamily) {
              var spec = (style.fontStyle || 'normal') + ' ' + (style.fontWeight || '400') + ' 16px ' + style.fontFamily;
              var chars = usage.get(spec);
              if (!chars) {
                chars = new Set();
                usage.set(spec, chars);
              }
              for (var i = 0; i < text.length; i++) chars.add(text[i]);
            }
          }
          node = walker.nextNode();
        }
        return usage;
      }
      function waitForImages() {
        return Promise.all(Array.prototype.map.call(document.images, function(img) {
          if (img.complete) return Promise.resolve();
          return new Promise(function(resolve) {
            img.addEventListener('load', resolve, { once: true });
            img.addEventListener('error', resolve, { once: true });
          });
        }));
      }
      function loadUsedFonts() {
        if (!document.fonts || typeof document.fonts.load !== 'function') {
          return Promise.resolve();
        }
        var usage = usedFontSpecs(document.body);
        var loads = [];
        usage.forEach(function(chars, spec) {
          loads.push(document.fonts.load(spec, Array.from(chars).join('')));
        });
        return Promise.allSettled(loads).then(function() {
          return document.fonts.ready;
        }).catch(function() {});
      }
      function triggerPrint() {
        if (triggered) return;
        triggered = true;
        try {
          window.focus();
          window.print();
        } catch (e) {}
      }
      function start() {
        Promise.all([loadUsedFonts(), waitForImages()]).then(triggerPrint, triggerPrint);
      }
      if (document.readyState === 'complete') {
        start();
      } else {
        window.addEventListener('load', start, { once: true });
      }
    })();
  </script>
</head>
<body style="margin: 0; padding: 0;">${headerHtml}${sheetsHtml}</body>
</html>`;
}

/**
 * Opens a dedicated standalone printable window with selectable vector text.
 */
export function openPrintableVectorWindow(
  chapterTitle?: string,
  pageFormat: string = 'A4',
  pageOrientation: 'portrait' | 'landscape' = 'portrait',
  options?: { containerId?: string }
): void {
  const customContainer = options?.containerId
    ? document.getElementById(options.containerId)
    : null;
  const container =
    customContainer ||
    document.getElementById('staging-textbook-sheet') ||
    document.getElementById('manual-textbook-sheet') ||
    document.getElementById('textbook-print-container') ||
    document.querySelector<HTMLElement>('.textbook-page-sheet');

  const title = (chapterTitle || 'Textbook Chapter').trim();
  const baseDims = FORMAT_DIMENSIONS_MM[pageFormat] || FORMAT_DIMENSIONS_MM['A4'];
  const dims =
    pageOrientation === 'landscape'
      ? { width: baseDims.height, height: baseDims.width }
      : baseDims;

  if (!container) {
    try {
      window.focus();
      window.print();
    } catch {
      // ignore
    }
    return;
  }

  let printWindow: Window | null = null;
  try {
    printWindow = window.open('', '_blank', 'width=960,height=1100');
  } catch {
    printWindow = null;
  }

  if (!printWindow) {
    try {
      window.focus();
      window.print();
    } catch {
      // ignore
    }
    return;
  }

  const sheets = container.querySelectorAll('.textbook-page-sheet');
  const sheetsHtml =
    sheets.length > 0
      ? Array.from(sheets)
          .map((s) => {
            const clone = s.cloneNode(true) as HTMLElement;
            clone.style.margin = '0 auto';
            clone.style.boxShadow = 'none';
            clone.style.border = 'none';
            clone.style.boxSizing = 'border-box';
            return clone.outerHTML;
          })
          .join('')
      : container.outerHTML;

  const htmlContent = generatePrintDocumentHtml(title, dims, sheetsHtml, true);

  printWindow.document.open();
  printWindow.document.write(htmlContent);
  printWindow.document.close();
}
