/**
 * Prepares a Markdown file for the normal textbook parser.
 * Words are never changed: only markup that the parser already understands is kept,
 * and a few common Markdown forms are rewritten into that same form.
 */
export interface MarkdownPrepareResult {
  text: string;
  notes: string[];
}

export interface MarkdownImageLine {
  alt: string;
  src: string;
}

const IMAGE_LINE_RE = /^!\[([^\]]*)\]\(\s*([^)\s]+)(?:\s+["']([^"']*)["'])?\s*\)$/;

export function collectMarkdownImages(text: string): MarkdownImageLine[] {
  const images: MarkdownImageLine[] = [];
  for (const line of (text || '').replace(/\r\n?/g, '\n').split('\n')) {
    const match = line.trim().match(IMAGE_LINE_RE);
    if (match) images.push({ alt: match[1], src: match[2] });
  }
  return images;
}

export function prepareMarkdownForImport(raw: string): MarkdownPrepareResult {
  const notes: string[] = [];
  let text = (raw || '').replace(/\r\n?/g, '\n');

  const beforeComments = text;
  text = text.replace(/<!--[\s\S]*?-->/g, '');
  if (text !== beforeComments) notes.push('Removed HTML comments.');

  text = text.replace(/<br\s*\/?>/gi, '\n');

  // Task lists: "- [ ] item" and "- [x] item" become normal bullets.
  text = text.replace(/^(\s*[-*+])\s+\[[ xX]\]\s+/gm, '$1 ');

  // Markdown underline emphasis becomes the asterisk emphasis the renderer uses.
  text = text.replace(/(^|[^\w])__([^_\n]+)__(?!\w)/g, '$1**$2**');
  text = text.replace(/(^|[^\w])_([^_\n]+)_(?!\w)/g, '$1*$2*');

  // Setext headings ("Title" then "===" or "---") become hash headings.
  const lines = text.split('\n');
  const out: string[] = [];
  let convertedSetext = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const next = lines[i + 1];
    if (line.trim() && next !== undefined && /^\s*(=+|-+)\s*$/.test(next)) {
      const marker = next.trim().startsWith('=') ? '# ' : '## ';
      out.push(`${marker}${line.trim()}`);
      i += 1;
      convertedSetext += 1;
      continue;
    }
    out.push(line);
  }
  if (convertedSetext > 0) notes.push(`Converted ${convertedSetext} underline heading${convertedSetext === 1 ? '' : 's'}.`);
  text = out.join('\n');

  // Normalise blank lines around image lines so each image becomes its own block.
  text = text.replace(/\n{3,}/g, '\n\n');

  return { text, notes };
}
