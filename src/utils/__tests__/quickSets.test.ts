import { describe, expect, it } from 'vitest';
import { createDefaultConfig } from '../chapterStorage';
import {
  applyQuickSet,
  createQuickSet,
  doesSetMatchLook,
  summarizeQuickSet
} from '../quickSets';

describe('quick sets', () => {
  it('replaces only the saved part and clears old overrides in that part', () => {
    const base = createDefaultConfig();
    const saved = {
      ...base,
      styleOverrides: { bodyFont: 'sans' as const }
    };
    const set = createQuickSet(saved, [], 'text');

    const current = {
      ...base,
      styleOverrides: {
        bodyFont: 'monospace' as const,
        heading1: { size: 40 }
      }
    };
    const next = applyQuickSet(current, set);

    expect(next.styleOverrides?.heading1).toEqual({ size: 40 });
    expect(next.styleOverrides?.bodyFont).toBe('sans');
    expect(doesSetMatchLook(next, set)).toBe(true);
  });

  it('clears an old heading override when the saved heading has none', () => {
    const base = createDefaultConfig();
    const set = createQuickSet(base, [], 'heading2');
    expect(set.config).toEqual({});

    const current = {
      ...base,
      styleOverrides: { heading2: { color: '#ff0000' } }
    };
    const next = applyQuickSet(current, set);
    expect(next.styleOverrides?.heading2).toBeUndefined();
    expect(doesSetMatchLook(next, set)).toBe(true);
  });

  it('gives a new id when two saves share the same time', () => {
    const config = createDefaultConfig();
    const first = createQuickSet(config, [], 'all', 1000);
    const second = createQuickSet(config, [first], 'all', 1000);
    expect(second.id).not.toBe(first.id);
  });

  it('summarizes a scoped page set', () => {
    const config = createDefaultConfig();
    const set = createQuickSet(config, [], 'page');
    expect(summarizeQuickSet(set)).toContain('A4');
    expect(summarizeQuickSet(set)).not.toContain('% fill');
  });

  it('keeps page breaks and header/footer in their own scopes', () => {
    const base = createDefaultConfig();
    const saved = {
      ...base,
      layout: { ...base.layout!, pageFillPercent: 70, splitTables: false },
      styleOverrides: { header: { height: 50, fontSize: 12 } }
    };
    const layoutSet = createQuickSet(saved, [], 'layout');
    const headerSet = createQuickSet(saved, [], 'headerFooter');
    expect(layoutSet.config.pageFormat).toBeUndefined();
    expect(layoutSet.config.layout?.pageFillPercent).toBe(70);
    expect(layoutSet.config.layout?.splitTables).toBe(false);
    expect(headerSet.config.styleOverrides?.header?.height).toBe(50);
    expect(summarizeQuickSet(layoutSet)).toContain('70% fill');
    expect(summarizeQuickSet(headerSet)).toContain('Header');

    // Applying the layout part changes only page breaks, not the header or page size.
    const current = {
      ...base,
      pageFormat: 'Letter' as const,
      styleOverrides: { header: { height: 20 } }
    };
    const next = applyQuickSet(current, layoutSet);
    expect(next.pageFormat).toBe('Letter');
    expect(next.styleOverrides?.header?.height).toBe(20);
    expect(next.layout?.pageFillPercent).toBe(70);

    // An old header override is cleared when the saved header part has none.
    const emptyHeaderSet = createQuickSet(base, [], 'headerFooter');
    const cleared = applyQuickSet(current, emptyHeaderSet);
    expect(cleared.styleOverrides?.header).toBeUndefined();
  });
});
