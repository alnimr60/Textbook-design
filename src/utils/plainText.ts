/**
 * Text helpers that remove presentation markers without changing any words.
 */

/** Removes inline Markdown markers (bold, code, heading hashes) for display inside editors. */
export function toEditablePlain(text: string): string {
  return (text || '')
    .replace(/\r\n?/g, '\n')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\\([.\\\-()#*_])/g, '$1');
}

/** One-line label for outlines and menus. */
export function toPlainLabel(text: string): string {
  return toEditablePlain(text).replace(/\s+/g, ' ').trim();
}
