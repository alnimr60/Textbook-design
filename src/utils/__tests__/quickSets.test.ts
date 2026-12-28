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
    expect(summarizeQuickSet(set)).toContain('85% fill');
  });
});
