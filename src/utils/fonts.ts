/**
 * Font stacks and font loading shared by the preview, the clean export staging
 * renderer and the print window.
 *
 * The families listed here are packed into /fonts by
 * `scripts/download-local-fonts.mjs`, so preview and export never depend on
 * Google Fonts or system font substitutions.
 */

const SCRIPT_FONT_FAMILIES = [
  "'Noto Sans Arabic'",
  "'Noto Sans Devanagari'",
  "'Noto Emoji'",
  "'Noto Sans'",
  "'Noto Sans Math'",
  "'Noto Sans Symbols 2'",
  "'Noto Sans SC'"
];

// Families that should stay at the very end so a Noto fallback wins for
// scripts the theme Latin fonts do not cover. This mirrors PDF export.
const SYSTEM_AND_GENERIC_FAMILIES = new Set([
  'georgia',
  'cambria',
  'times',
  'times new roman',
  'arial',
  'helvetica',
  'system-ui',
  '-apple-system',
  'blinkmacsystemfont',
  'segoe ui',
  'roboto',
  'ui-serif',
  'ui-sans-serif',
  'ui-monospace',
  'monospace',
  'sans-serif',
  'serif',
  'cursive',
  'fantasy'
]);

const EMOJI_SYSTEM_FALLBACKS = ["'Segoe UI Emoji'", "'Apple Color Emoji'"];

/** UI labels inside a sheet (badges, headers, captions). */
export const UI_SANS_FONT = [
  "'Inter'",
  ...SCRIPT_FONT_FAMILIES,
  ...EMOJI_SYSTEM_FALLBACKS,
  'system-ui',
  '-apple-system',
  'BlinkMacSystemFont',
  "'Segoe UI'",
  'sans-serif'
].join(', ');

/** Code, page numbers and small technical labels inside a sheet. */
export const CODE_FONT = [
  "'Fira Code'",
  "'Space Mono'",
  ...SCRIPT_FONT_FAMILIES,
  ...EMOJI_SYSTEM_FALLBACKS,
  'ui-monospace',
  'SFMono-Regular',
  'Menlo',
  'Consolas',
  'monospace'
].join(', ');

function splitFontStack(stack: string): string[] {
  const parts: string[] = [];
  let current = '';
  let quote: string | null = null;
  for (const char of stack) {
    if (quote) {
      current += char;
      if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      current += char;
      continue;
    }
    if (char === ',') {
      if (current.trim()) parts.push(current.trim());
      current = '';
      continue;
    }
    current += char;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function familyKey(family: string): string {
  return family
    .trim()
    .replace(/^['"]|['"]$/g, '')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/**
 * Builds the content font stack in the same order as PDF export:
 * theme font(s), then Noto script fallbacks, then system/generic fallbacks.
 */
export function withScriptFallbacks(primaryStack: string): string {
  const parts = splitFontStack(primaryStack);
  const named: string[] = [];
  const tail: string[] = [];
  for (const part of parts) {
    if (SYSTEM_AND_GENERIC_FAMILIES.has(familyKey(part))) {
      tail.push(part);
    } else {
      named.push(part);
    }
  }

  const ordered: string[] = [];
  const seen = new Set<string>();
  for (const family of [...named, ...SCRIPT_FONT_FAMILIES, ...EMOJI_SYSTEM_FALLBACKS, ...tail]) {
    const key = familyKey(family);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    ordered.push(family);
  }
  return ordered.join(', ');
}

/** CSS variables that point Tailwind's font utilities at the document fonts. */
export function sheetFontVariables(style: { bodyFont: string; headingFont: string }): Record<string, string> {
  return {
    '--tb-body-font': style.bodyFont,
    '--tb-heading-font': style.headingFont,
    '--tb-ui-font': UI_SANS_FONT,
    '--tb-mono-font': CODE_FONT,
    // Tailwind's font-serif / font-sans / font-mono utilities read these.
    '--font-serif': style.bodyFont,
    '--font-sans': UI_SANS_FONT,
    '--font-mono': CODE_FONT
  };
}

/**
 * Collects only the font styles and characters actually used under `root`.
 * Keeping unique characters per font spec keeps document.fonts.load small.
 */
export function collectUsedFonts(root: Element): Map<string, string> {
  const usage = new Map<string, Set<string>>();
  if (typeof document === 'undefined') return new Map();

  const ownerDoc = root.ownerDocument || document;
  const view = ownerDoc.defaultView || (typeof window !== 'undefined' ? window : null);
  if (!view) return new Map();

  const addText = (parent: Element | null, text: string) => {
    if (!parent || !text) return;
    const style = view.getComputedStyle(parent);
    if (!style || style.display === 'none' || style.visibility === 'hidden') return;
    if (!style.fontFamily) return;
    const spec = `${style.fontStyle || 'normal'} ${style.fontWeight || '400'} 16px ${style.fontFamily}`;
    let chars = usage.get(spec);
    if (!chars) {
      chars = new Set<string>();
      usage.set(spec, chars);
    }
    for (const char of text) chars.add(char);
  };

  const walker =
    typeof ownerDoc.createTreeWalker === 'function'
      ? ownerDoc.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */)
      : null;
  if (walker) {
    let node: Node | null = walker.nextNode();
    while (node) {
      addText(node.parentElement, node.nodeValue || '');
      node = walker.nextNode();
    }
  } else {
    addText(root, root.textContent || '');
  }
  // Inputs and textareas do not expose their value as a text node.
  root.querySelectorAll?.('input, textarea, select').forEach((el) => {
    const field = el as HTMLInputElement;
    addText(el, field.value || field.placeholder || '');
  });

  const result = new Map<string, string>();
  usage.forEach((chars, spec) => result.set(spec, Array.from(chars).join('')));
  return result;
}

/**
 * Loads every font face used inside `root` (including fallback fonts for
 * non-Latin scripts), then waits for the font set to settle.
 */
export async function loadFontsForElement(root: Element | null | undefined): Promise<void> {
  if (typeof document === 'undefined') return;
  const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
  if (!fonts) return;

  const target = root || document.body;
  try {
    if (target && typeof fonts.load === 'function') {
      const used = collectUsedFonts(target);
      const loads: Array<Promise<unknown>> = [];
      used.forEach((text, spec) => {
        if (text) loads.push(fonts.load(spec, text));
      });
      if (loads.length > 0) await Promise.allSettled(loads);
    }
    if (fonts.ready) {
      try {
        await fonts.ready;
      } catch {
        // Proceed with whatever fonts are available.
      }
    }
  } catch {
    // Missing or unsupported font loading never blocks rendering or export.
  }
}
