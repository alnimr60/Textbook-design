export interface FindOptions {
  caseSensitive?: boolean;
  wholeWord?: boolean;
}

export interface FindMatch {
  /** Index of the first character in the text. */
  start: number;
  /** Index after the last character. */
  end: number;
  /** 1-based line number. */
  line: number;
  /** The matched words. */
  text: string;
}

function isWordChar(ch: string | undefined): boolean {
  return Boolean(ch && /[A-Za-z0-9_]/.test(ch));
}

/** Finds every literal match of `query` in `text`, in reading order. */
export function findMatches(text: string, query: string, options: FindOptions = {}): FindMatch[] {
  const src = text || '';
  const needle = query || '';
  if (!needle) return [];
  const caseSensitive = Boolean(options.caseSensitive);
  const haystack = caseSensitive ? src : src.toLowerCase();
  const target = caseSensitive ? needle : needle.toLowerCase();
  const matches: FindMatch[] = [];
  let from = 0;
  while (from <= haystack.length - target.length) {
    const at = haystack.indexOf(target, from);
    if (at === -1) break;
    const end = at + target.length;
    const wholeWordOk =
      !options.wholeWord || (!isWordChar(src[at - 1]) && !isWordChar(src[end]));
    if (wholeWordOk) {
      let line = 1;
      for (let i = 0; i < at; i++) if (src[i] === '\n') line++;
      matches.push({ start: at, end, line, text: src.slice(at, end) });
    }
    from = at + Math.max(1, target.length);
  }
  return matches;
}

/** Replaces one match (the match is checked again against the text). */
export function replaceMatchAt(text: string, match: Pick<FindMatch, 'start' | 'end' | 'text'>, replacement: string): string {
  const src = text || '';
  if (match.start < 0 || match.end > src.length || match.start >= match.end) return src;
  if (src.slice(match.start, match.end) !== match.text) return src;
  return src.slice(0, match.start) + replacement + src.slice(match.end);
}

/** Replaces every match of `query`. */
export function replaceAllMatches(
  text: string,
  query: string,
  replacement: string,
  options: FindOptions = {}
): { text: string; count: number } {
  const matches = findMatches(text, query, options);
  if (matches.length === 0) return { text: text || '', count: 0 };
  let out = '';
  let last = 0;
  for (const match of matches) {
    out += (text || '').slice(last, match.start) + replacement;
    last = match.end;
  }
  out += (text || '').slice(last);
  return { text: out, count: matches.length };
}

/** Wraps the given slice with bold or italic markers, or removes them when already wrapped. */
export function toggleEmphasis(text: string, start: number, end: number, kind: 'bold' | 'italic'): { text: string; start: number; end: number } {
  const src = text || '';
  const safeStart = Math.max(0, Math.min(src.length, start));
  const safeEnd = Math.max(safeStart, Math.min(src.length, end));
  const marker = kind === 'bold' ? '**' : '*';
  const selected = src.slice(safeStart, safeEnd);
  if (!selected) return { text: src, start: safeStart, end: safeEnd };
  // Already wrapped just outside the selection: remove the markers.
  const before = src.slice(Math.max(0, safeStart - marker.length), safeStart);
  const after = src.slice(safeEnd, safeEnd + marker.length);
  if (before === marker && after === marker && !selected.startsWith(marker) && !selected.endsWith(marker)) {
    return {
      text: src.slice(0, safeStart - marker.length) + selected + src.slice(safeEnd + marker.length),
      start: safeStart - marker.length,
      end: safeEnd - marker.length
    };
  }
  if (selected.length >= marker.length * 2 && selected.startsWith(marker) && selected.endsWith(marker) && !selected.slice(marker.length, -marker.length).includes(marker)) {
    const inner = selected.slice(marker.length, -marker.length);
    return {
      text: src.slice(0, safeStart) + inner + src.slice(safeEnd),
      start: safeStart,
      end: safeStart + inner.length
    };
  }
  return {
    text: src.slice(0, safeStart) + marker + selected + marker + src.slice(safeEnd),
    start: safeStart + marker.length,
    end: safeEnd + marker.length
  };
}
