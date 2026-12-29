import { describe, expect, it } from 'vitest';
import { ParsedBlock } from '../../types';
import { parseTextbookChapter } from '../textbookParser';
import {
  buildEpubFiles,
  createStoredZip,
  inlineToXhtml,
  sanitizeEpubFilename
} from '../epubExport';

function fileText(files: Array<{ path: string; content: string | Uint8Array }>, path: string): string {
  const file = files.find((f) => f.path === path);
  expect(file).toBeDefined();
  return typeof file!.content === 'string'
    ? file!.content
    : new TextDecoder().decode(file!.content);
}

describe('EPUB export', () => {
  it('builds the required files of an EPUB 3 book', () => {
    const { blocks } = parseTextbookChapter(
      [
        'Growth Assessment',
        '',
        '## Key points',
        '',
        'Growth is a key measure [1]. Weight matters.',
        '',
        '- Weight',
        '- Length',
        '',
        'References',
        '',
        '[1] Smith J. Growth charts. 2020.'
      ].join('\n')
    );
    const files = buildEpubFiles(
      { title: 'Growth Assessment', chapterNumber: 'Chapter 1', blocks },
      '2026-12-29T00:00:00Z'
    );
    const paths = files.map((file) => file.path);
    expect(paths[0]).toBe('mimetype');
    expect(paths).toContain('META-INF/container.xml');
    expect(paths).toContain('OEBPS/content.opf');
    expect(paths).toContain('OEBPS/nav.xhtml');
    expect(paths).toContain('OEBPS/chapter.xhtml');
    expect(paths).toContain('OEBPS/style.css');
    expect(fileText(files, 'mimetype')).toBe('application/epub+zip');

    const opf = fileText(files, 'OEBPS/content.opf');
    expect(opf).toContain('<dc:title>Growth Assessment</dc:title>');
    expect(opf).toContain('properties="nav"');
    expect(opf).toContain('dcterms:modified">2026-12-29T00:00:00Z<');

    const chapter = fileText(files, 'OEBPS/chapter.xhtml');
    expect(chapter).toContain('<h1>Growth Assessment</h1>');
    expect(chapter).toContain('<h3 id="h-');
    expect(chapter).toContain('Key points');
    expect(chapter).toContain('<a href="chapter.xhtml#ref-1">[1]</a>');
    expect(chapter).toContain('<li id="ref-1">Smith J. Growth charts. 2020.</li>');
    expect(chapter).toContain('<li>Weight</li>');

    const nav = fileText(files, 'OEBPS/nav.xhtml');
    expect(nav).toContain('epub:type="toc"');
    expect(nav).toContain('Key points');
    expect(nav).toContain('chapter.xhtml#h-');
  });

  it('escapes XML and renders inline marks', () => {
    expect(inlineToXhtml('A < B & **bold** and *soft* with `x < 1`.')).toBe(
      'A &lt; B &amp; <strong>bold</strong> and <em>soft</em> with <code>x &lt; 1</code>.'
    );
  });

  it('uses the chapter title as a nav entry when there are no headings', () => {
    const blocks: ParsedBlock[] = [{ id: 'p', type: 'paragraph', rawText: 'Plain text.' }];
    const files = buildEpubFiles({ title: 'Plain chapter', blocks });
    const nav = fileText(files, 'OEBPS/nav.xhtml');
    expect(nav).toContain('<a href="chapter.xhtml">Plain chapter</a>');
  });

  it('writes a readable stored ZIP around the files', () => {
    const zip = createStoredZip([{ path: 'mimetype', content: 'application/epub+zip' }]);
    const view = new DataView(zip.buffer);
    // Local file header, then EOCD at the end.
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    expect(view.getUint32(zip.length - 22, true)).toBe(0x06054b50);
    expect(view.getUint16(zip.length - 12, true)).toBe(1); // one entry
    const name = new TextDecoder().decode(zip.slice(30, 38));
    expect(name).toBe('mimetype');
    const data = new TextDecoder().decode(zip.slice(38, 38 + 20));
    expect(data).toBe('application/epub+zip');
  });

  it('makes a safe .epub file name', () => {
    expect(sanitizeEpubFilename('Growth: A "Guide"')).toBe('Growth_A_Guide.epub');
    expect(sanitizeEpubFilename('')).toBe('Textbook_Chapter.epub');
  });
});
