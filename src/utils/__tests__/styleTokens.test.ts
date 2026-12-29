import { describe, expect, it } from 'vitest';
import { resolveDocumentStyle } from '../styleTokens';
import { TextbookConfig } from '../../types';

const baseConfig: TextbookConfig = {
  theme: 'oxford-classic',
  pageFormat: 'A4',
  pageOrientation: 'portrait',
  columnLayout: 'single-column',
  fontFamily: 'garamond',
  fontSize: 'base',
  enableDropCap: true,
  enableRunningHeader: true,
  enableRunningFooter: true,
  enableSectionNumbers: true,
  textAlignment: 'justify',
  showDecorators: true
};

describe('resolveDocumentStyle', () => {
  it('resolves theme defaults and page geometry', () => {
    const style = resolveDocumentStyle(baseConfig);
    expect(style.dimensions).toEqual({ width: 794, height: 1123 });
    expect(style.marginsPx).toEqual({ top: 48, right: 56, bottom: 48, left: 56 });
    expect(style.bodyFontSize).toBe(14);
    expect(style.bodyLineHeight).toBe(1.65);
    expect(style.bodyTextColor).toBe('#262626');
    expect(style.chapterTitle.size).toBe(30);
    expect(style.heading2.size).toBe(17);
    expect(style.heading3.size).toBe(13);
    expect(style.header.showPageNumber).toBe(true);
    expect(style.watermark.enabled).toBe(false);
  });

  it('applies style overrides for colors, typography, margins, headings and watermark', () => {
    const style = resolveDocumentStyle({
      ...baseConfig,
      pageOrientation: 'landscape',
      styleOverrides: {
        colors: { primary: '#112233', pageBg: '#fafaf0' },
        bodyFontSize: 17,
        bodyLineHeight: 1.8,
        bodyTextColor: '#333333',
        headingFont: 'grotesk',
        heading2: { size: 20, color: '#aa0000', uppercase: true },
        pageMargin: { top: 20, bottom: 10, left: 25 },
        header: { text: 'Custom Header', fontSize: 12, showPageNumber: false },
        footer: { note: 'Custom Note' },
        watermark: { enabled: true, text: 'CONFIDENTIAL', opacity: 0.9, size: 4, angle: -200 }
      }
    });

    expect(style.dimensions).toEqual({ width: 1123, height: 794 });
    expect(style.theme.primaryColor).toBe('#112233');
    expect(style.pageBg).toBe('#fafaf0');
    expect(style.bodyFontSize).toBe(17);
    expect(style.bodyLineHeight).toBe(1.8);
    expect(style.bodyTextColor).toBe('#333333');
    expect(style.heading2).toMatchObject({ size: 20, color: '#aa0000', uppercase: true });
    // 20mm top => 76px, 10mm bottom => 38px, 25mm left => 94px, right default 14.8mm => 56px
    expect(style.marginsPx).toEqual({ top: 76, right: 56, bottom: 38, left: 94 });
    expect(style.header).toMatchObject({ text: 'Custom Header', fontSize: 12, showPageNumber: false });
    expect(style.footer.note).toBe('Custom Note');
    expect(style.watermark).toMatchObject({
      enabled: true,
      text: 'CONFIDENTIAL',
      opacity: 0.65, // clamped
      size: 18, // clamped
      angle: -90 // clamped
    });
  });

  it('keeps the header and footer height inside the safe range', () => {
    const tall = resolveDocumentStyle({
      ...baseConfig,
      styleOverrides: { header: { height: 999 }, footer: { height: -20 } }
    });
    expect(tall.header.height).toBe(160);
    expect(tall.footer.height).toBe(0);
    const plain = resolveDocumentStyle(baseConfig);
    expect(plain.header.height).toBe(0);
    expect(plain.footer.height).toBe(0);
  });

  it('uses the paper tone unless a custom page background override exists', () => {
    const toneStyle = resolveDocumentStyle({ ...baseConfig, paperTone: 'natural-cream' });
    const overrideStyle = resolveDocumentStyle({
      ...baseConfig,
      paperTone: 'natural-cream',
      styleOverrides: { colors: { pageBg: '#010203' } }
    });
    expect(toneStyle.pageBg).not.toBe('#010203');
    expect(overrideStyle.pageBg).toBe('#010203');
  });
});
