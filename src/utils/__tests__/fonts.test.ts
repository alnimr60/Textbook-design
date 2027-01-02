// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  collectUsedFonts,
  loadFontsForElement,
  sheetFontVariables,
  withScriptFallbacks
} from '../fonts';

describe('withScriptFallbacks', () => {
  it('places Noto script fallbacks before system and generic fallbacks', () => {
    const stack = withScriptFallbacks("'Newsreader', Georgia, serif");
    expect(stack.startsWith("'Newsreader'")).toBe(true);
    expect(stack).toContain("'Noto Sans Arabic'");
    expect(stack).toContain("'Noto Sans Devanagari'");
    expect(stack).toContain("'Noto Emoji'");
    expect(stack).toContain("'Noto Sans SC'");
    expect(stack.indexOf("'Noto Sans Arabic'")).toBeLessThan(stack.indexOf('Georgia'));
    expect(stack.endsWith('serif')).toBe(true);
  });

  it('keeps the original generic family at the end', () => {
    const stack = withScriptFallbacks("'Fira Code', 'Space Mono', monospace");
    expect(stack.startsWith("'Fira Code', 'Space Mono'")).toBe(true);
    expect(stack.endsWith('monospace')).toBe(true);
    expect(stack).not.toContain('sans-serif,');
  });

  it('does not duplicate families already present', () => {
    const stack = withScriptFallbacks("'Newsreader', 'Noto Sans Arabic', Georgia, serif");
    expect(stack.match(/'Noto Sans Arabic'/g)).toHaveLength(1);
  });
});

describe('sheetFontVariables', () => {
  it('points content font utilities at the document fonts', () => {
    const vars = sheetFontVariables({
      bodyFont: "'EB Garamond', Georgia, serif",
      headingFont: "'Cinzel', Georgia, serif"
    });
    expect(vars['--font-serif']).toBe("'EB Garamond', Georgia, serif");
    expect(vars['--tb-body-font']).toBe(vars['--font-serif']);
    expect(vars['--tb-heading-font']).toBe("'Cinzel', Georgia, serif");
    expect(vars['--font-sans']).toContain("'Inter'");
    expect(vars['--font-mono']).toContain("'Fira Code'");
  });
});

describe('used font loading', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  it('loads only used font styles with each unique character once', async () => {
    document.body.innerHTML =
      `<div id="sheet" style="font-family: 'EB Garamond', serif; font-weight: 400">` +
      `<p>Hello hello</p>` +
      `<p style="font-weight: 700; font-style: italic">World</p>` +
      `</div>`;
    const usage = collectUsedFonts(document.getElementById('sheet')!);
    const normal = [...usage.entries()].find(([spec]) => spec.includes('400 16px'))?.[1];
    const boldItalic = [...usage.entries()].find(([spec]) => spec.includes('italic 700 16px'))?.[1];
    expect(normal).toBe('Helo h');
    expect(boldItalic).toBe('World');

    const load = vi.fn(async (_spec: string, _text?: string): Promise<unknown[]> => []);
    (document as any).fonts = { load, ready: Promise.resolve() };
    await loadFontsForElement(document.getElementById('sheet'));
    expect(load).toHaveBeenCalledTimes(2);
    expect(load.mock.calls.some(([spec, text]) => /400 16px/.test(spec) && text === 'Helo h')).toBe(true);
  });
});
