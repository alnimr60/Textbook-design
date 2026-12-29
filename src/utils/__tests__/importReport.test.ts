import { describe, expect, it } from 'vitest';
import { prepareMarkdownForImport, collectMarkdownImages } from '../markdownImport';
import { buildImportReport } from '../importReport';
import { parseTextbookChapter } from '../textbookParser';

describe('markdown import', () => {
  it('prepares markdown markers without changing words', () => {
    const raw = '# Growth\n\nIntro with __bold__ and _italic_ text.\n\n- [x] Done task\n\n## Causes\n\n![Chart](https://example.com/chart.png "Height chart")\n';
    const { text } = prepareMarkdownForImport(raw);
    expect(text).toContain('# Growth');
    expect(text).toContain('Intro with **bold** and *italic* text.');
    expect(text).toContain('- Done task');
    expect(text).not.toContain('http://');
    expect(text).toContain('![Chart](https://example.com/chart.png "Height chart")');
  });

  it('converts setext headings', () => {
    const { text } = prepareMarkdownForImport('Main Title\n==========\n\nBody text.\n');
    expect(text).toContain('# Main Title');
    expect(text).not.toContain('==========');
  });

  it('finds markdown image lines', () => {
    const images = collectMarkdownImages('![Alt](https://example.com/a.png)\nText\n![B](local.png)');
    expect(images).toEqual([
      { alt: 'Alt', src: 'https://example.com/a.png' },
      { alt: 'B', src: 'local.png' }
    ]);
  });

  it('turns an image line into an image block and reports it', () => {
    const raw = '# Growth\n\n## Overview\n\nA paragraph about growth.\n\n![Growth chart](https://example.com/chart.png "Growth chart")\n\n![Local](images/local.png)\n';
    const { text } = prepareMarkdownForImport(raw);
    const { blocks } = parseTextbookChapter(text);
    const images = blocks.filter((b) => b.type === 'image');
    expect(images.length).toBe(2);
    expect(images[0].imageSrc).toBe('https://example.com/chart.png');
    expect(images[0].imageCaption).toBe('Growth chart');

    const report = buildImportReport('growth.md', text, blocks);
    expect(report.imageCount).toBe(2);
    expect(report.totalBlocks).toBe(blocks.length);
    expect(report.warnings.some((w) => w.includes('local file path'))).toBe(true);
  });

  it('reads the alt text from an HTML image tag', () => {
    const { blocks } = parseTextbookChapter(
      '<img src="https://example.com/chart.png" alt="Height chart">'
    );
    const image = blocks.find((b) => b.type === 'image');
    expect(image).toBeDefined();
    expect(image?.imageSrc).toBe('https://example.com/chart.png');
    expect(image?.imageAlt).toBe('Height chart');
    expect(image?.imageCaption).toBe('Height chart');
  });
});
