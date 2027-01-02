/**
 * Parses a 1-based page selection such as "1-3,5" into 0-based page indexes.
 * Returns null when every page is selected (or the input is empty/invalid).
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
