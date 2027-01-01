import { describe, expect, it } from 'vitest';
import {
  buildDroppedTextWarning,
  containsDevanagari,
  containsRtlText,
  formatCodePoint,
  shouldSubsetFontFamily,
} from '../pdfExport';

describe('shouldSubsetFontFamily', () => {
  it('keeps complex Noto fonts fully embedded', () => {
    expect(shouldSubsetFontFamily('Noto Sans Arabic')).toBe(false);
    expect(shouldSubsetFontFamily('Noto Sans Devanagari')).toBe(false);
    expect(shouldSubsetFontFamily('Noto Sans SC')).toBe(false);
    expect(shouldSubsetFontFamily('Noto Emoji')).toBe(false);
    expect(shouldSubsetFontFamily('Noto Sans Math')).toBe(false);
    expect(shouldSubsetFontFamily('Noto Sans Symbols 2')).toBe(false);
  });

  it('keeps fonts whole when pdf-lib subsetting breaks their glyphs', () => {
    expect(shouldSubsetFontFamily('Inter')).toBe(false);
    expect(shouldSubsetFontFamily('EB Garamond')).toBe(false);
    expect(shouldSubsetFontFamily('Cormorant Garamond')).toBe(false);
  });

  it('subsets the other Latin and theme fonts', () => {
    expect(shouldSubsetFontFamily('Newsreader')).toBe(true);
    expect(shouldSubsetFontFamily('Crimson Pro')).toBe(true);
    expect(shouldSubsetFontFamily('Fira Code')).toBe(true);
    expect(shouldSubsetFontFamily('Plus Jakarta Sans')).toBe(true);
  });
});

describe('formatCodePoint', () => {
  it('formats a code point as U+XXXX', () => {
    expect(formatCodePoint(0x0645)).toBe('U+0645');
    expect(formatCodePoint(0x1f600)).toBe('U+1F600');
  });
});

describe('buildDroppedTextWarning', () => {
  it('returns null when nothing was dropped', () => {
    expect(buildDroppedTextWarning(new Set())).toBeNull();
  });

  it('lists dropped characters with code points', () => {
    const warning = buildDroppedTextWarning(new Set(['😀']));
    expect(warning).toContain('😀 (U+1F600)');
    expect(warning).toContain('left out');
  });

  it('summarises when more than twelve characters are dropped', () => {
    const chars = Array.from({ length: 15 }, (_, i) => String.fromCodePoint(0xe000 + i));
    const warning = buildDroppedTextWarning(new Set(chars));
    expect(warning).toContain('and 3 more');
  });
});

describe('script detection helpers', () => {
  it('detects Devanagari', () => {
    expect(containsDevanagari('नमस्ते')).toBe(true);
    expect(containsDevanagari('hello')).toBe(false);
  });

  it('detects RTL text', () => {
    expect(containsRtlText('مرحبا')).toBe(true);
    expect(containsRtlText('hello')).toBe(false);
  });
});
