import { DividerStyle, ParsedBlock, TocEntry } from '../types';
import { collectTocEntries } from './toc';
import { extractReferenceSection, splitReferenceLinks } from './references';
import { dividerPlainText } from './frontMatter';

export interface EpubInput {
  title: string;
  chapterNumber?: string;
  chapterSubtitle?: string;
  author?: string;
  blocks: ParsedBlock[];
  /** Mark used for divider (scene break) blocks. */
  dividerStyle?: DividerStyle;
  /** Optional title page content. */
  titlePage?: { title: string; subtitle?: string; name?: string };
  /** Optional closing page content. */
  backPage?: { title: string; text: string };
}

export interface EpubFile {
  path: string;
  content: string | Uint8Array;
}

const encoder = new TextEncoder();

function escapeXml(value: string): string {
  return (value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toBytes(value: string | Uint8Array): Uint8Array {
  return typeof value === 'string' ? encoder.encode(value) : value;
}

// ---------------------------------------------------------------------------
// Inline text → XHTML
// ---------------------------------------------------------------------------

const INLINE_TOKEN =
  /(\[[^\]\n]+\]\(https?:\/\/[^)\s]+\)|\[\^?\d+(?:[,\-–\s]+\d+)*\]|\*\*[^*\n]+\*\*|\*[^*\n]+\*|`[^`\n]+`|==[^=\n]+==)/g;

/** Converts a small set of inline markers (bold, italic, code, links, citations) to XHTML. */
export function inlineToXhtml(text: string, referenceNumbers?: Set<string>): string {
  if (!text) return '';
  const tokens = text.split(INLINE_TOKEN);
  return tokens
    .map((part) => {
      if (!part) return '';
      const mdLink = part.match(/^\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)$/);
      if (mdLink) {
        return `<a href="${escapeXml(mdLink[2])}">${escapeXml(mdLink[1])}</a>`;
      }
      const cite = part.match(/^\[\^?(\d+(?:[,\-–\s]+\d+)*)\]$/);
      if (cite) {
        const first = cite[1].match(/\d+/)?.[0];
        if (first && referenceNumbers?.has(first)) {
          return `<a href="chapter.xhtml#ref-${first}">[${escapeXml(cite[1])}]</a>`;
        }
        return escapeXml(part);
      }
      if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
        return `<strong>${escapeXml(part.slice(2, -2))}</strong>`;
      }
      if (part.startsWith('*') && part.endsWith('*') && part.length >= 2) {
        return `<em>${escapeXml(part.slice(1, -1))}</em>`;
      }
      if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
        return `<code>${escapeXml(part.slice(1, -1))}</code>`;
      }
      if (part.startsWith('==') && part.endsWith('==') && part.length >= 4) {
        return `<mark>${escapeXml(part.slice(2, -2))}</mark>`;
      }
      return escapeXml(part);
    })
    .join('');
}

function paragraphsFromText(text: string, referenceNumbers?: Set<string>): string {
  return (text || '')
    .split(/\n{2,}/)
    .map((para) => para.trim())
    .filter(Boolean)
    .map((para) => `<p>${inlineToXhtml(para, referenceNumbers).replace(/\n/g, '<br/>')}</p>`)
    .join('\n');
}

function listItemsOf(block: ParsedBlock): string[] {
  if (block.nestedListItems && block.nestedListItems.length > 0) {
    return block.nestedListItems.map((item) => item.text || '');
  }
  if (block.items && block.items.length > 0) return block.items;
  return (block.rawText || '').split('\n').filter(Boolean);
}

function flowNodesToHtml(nodes: Array<{ label?: string; children?: unknown[] }> | undefined): string {
  if (!nodes || nodes.length === 0) return '';
  return `<ul>${nodes
    .map(
      (node) =>
        `<li>${escapeXml(node.label || '')}${flowNodesToHtml(
          node.children as Array<{ label?: string; children?: unknown[] }> | undefined
        )}</li>`
    )
    .join('')}</ul>`;
}

function referenceTextToXhtml(text: string): string {
  return splitReferenceLinks(text)
    .map((part) =>
      part.type === 'link'
        ? `<a href="${escapeXml(part.value)}">${escapeXml(part.value)}</a>`
        : escapeXml(part.value)
    )
    .join('');
}

function blockToXhtml(
  block: ParsedBlock,
  referenceNumbers: Set<string>,
  dividerStyle?: DividerStyle
): string {
  const inline = (text?: string) => inlineToXhtml(text || '', referenceNumbers);
  const headingId = (b: ParsedBlock) => `h-${b.sourceId || b.id}`;
  switch (block.type) {
    case 'heading-1':
    case 'heading-2':
    case 'heading-3': {
      const level = block.type === 'heading-1' ? 2 : block.type === 'heading-2' ? 3 : 4;
      return `<h${level} id="${escapeXml(headingId(block))}">${inline(block.rawText)}</h${level}>`;
    }
    case 'lead-paragraph':
      return `<p class="lead">${inline(block.rawText)}</p>`;
    case 'paragraph':
      return `<p>${inline(block.rawText)}</p>`;
    case 'callout':
      return `<aside class="callout box-${escapeXml(block.calloutType || 'note')}">${
        block.title ? `<p class="callout-title">${escapeXml(block.title)}</p>` : ''
      }${paragraphsFromText(block.rawText || '', referenceNumbers)}</aside>`;
    case 'quote':
      return `<blockquote>${paragraphsFromText(block.rawText || '', referenceNumbers)}${
        block.author ? `<p class="author">— ${escapeXml(block.author)}</p>` : ''
      }</blockquote>`;
    case 'pullquote':
      return `<blockquote class="pullquote">${paragraphsFromText(block.rawText || '', referenceNumbers)}</blockquote>`;
    case 'equation':
    case 'formula-card':
      return `<pre class="equation" data-latex="${escapeXml(block.formulaNotation || block.rawText || '')}">${escapeXml(block.formulaNotation || block.rawText || '')}</pre>${
        block.rawText && block.rawText !== block.formulaNotation
          ? `<p>${inline(block.rawText)}</p>`
          : ''
      }`;
    case 'stat-callout':
      return `<div class="stat"><span class="stat-value">${escapeXml(block.statValue || '')}</span> <span class="stat-label">${inline(block.statLabel || block.rawText)}</span></div>`;
    case 'step-milestone':
      return `<div class="step">${
        block.title || block.stepNumber
          ? `<p class="step-title">${escapeXml(block.stepNumber || '')} ${escapeXml(block.title || '')}</p>`
          : ''
      }${paragraphsFromText(block.rawText || '', referenceNumbers)}</div>`;
    case 'list-unordered':
    case 'list-ordered': {
      const tag = block.type === 'list-ordered' ? 'ol' : 'ul';
      const items = listItemsOf(block);
      if (items.length === 0) return '';
      return `<${tag}>${items.map((item) => `<li>${inline(item)}</li>`).join('')}</${tag}>`;
    }
    case 'table': {
      const table = block.tableData;
      if (!table) return '';
      const headers = table.headers || [];
      const rows = table.rows || [];
      const head = headers.length
        ? `<thead><tr>${headers.map((cell) => `<th>${inline(cell)}</th>`).join('')}</tr></thead>`
        : '';
      const body = `<tbody>${rows
        .map((row) => `<tr>${row.map((cell) => `<td>${inline(String(cell ?? ''))}</td>`).join('')}</tr>`)
        .join('')}</tbody>`;
      return `<table>${table.caption ? `<caption>${inline(table.caption)}</caption>` : ''}${head}${body}</table>`;
    }
    case 'question-mcq': {
      const options = block.options || [];
      return `<div class="question">${
        block.questionNumber ? `<p class="question-number">${escapeXml(block.questionNumber)}</p>` : ''
      }<p>${inline(block.questionText || block.rawText)}</p>${
        options.length > 0
          ? `<ol class="options" type="A">${options
              .map((option) => `<li>${inline(option.text)}${option.isCorrect ? ' ✓' : ''}</li>`)
              .join('')}</ol>`
          : ''
      }${
        block.correctAnswer
          ? `<p class="answer"><strong>Answer:</strong> ${inline(block.correctAnswer)}</p>`
          : ''
      }${block.explanation ? `<p class="explanation">${inline(block.explanation)}</p>` : ''}</div>`;
    }
    case 'question-open':
      return `<div class="question">${
        block.questionNumber ? `<p class="question-number">${escapeXml(block.questionNumber)}</p>` : ''
      }<p>${inline(block.questionText || block.rawText)}</p>${
        block.hintOrAnswer ? `<p class="answer">${inline(block.hintOrAnswer)}</p>` : ''
      }</div>`;
    case 'question-matching': {
      const data = block.matchingData;
      if (!data) return '';
      const left = (data.leftItems || []).map((item) => `<li>${inline(item.text)}</li>`).join('');
      const right = (data.rightItems || []).map((item) => `<li>${inline(item.text)}</li>`).join('');
      return `<div class="question">${
        data.title ? `<p class="question-number">${escapeXml(data.title)}</p>` : ''
      }${data.instruction ? `<p>${inline(data.instruction)}</p>` : ''}<div class="columns"><ol>${left}</ol><ol type="A">${right}</ol></div>${
        data.explanation ? `<p class="explanation">${inline(data.explanation)}</p>` : ''
      }</div>`;
    }
    case 'answer-key-entry':
      return `<div class="answer-key"><p>${inline(block.rawText)}</p>${
        block.explanation ? `<p class="explanation">${inline(block.explanation)}</p>` : ''
      }</div>`;
    case 'hierarchy-tree':
      return block.treeData
        ? `<div class="tree"><p class="tree-root">${escapeXml(block.treeData.rootLabel || '')}</p>${flowNodesToHtml(
            block.treeData.branches
          )}</div>`
        : '';
    case 'flow-chart':
      return block.flowChartData
        ? `<div class="flow"><p class="tree-root">${escapeXml(block.flowChartData.rootLabel || '')}</p>${flowNodesToHtml(
            block.flowChartData.branches
          )}</div>`
        : '';
    case 'divider': {
      if (dividerStyle === 'rule') return '<hr class="divider"/>';
      const mark = dividerPlainText(dividerStyle);
      if (!mark) return '<div class="divider blank"></div>';
      return `<p class="divider ornament">${escapeXml(mark)}</p>`;
    }
    case 'code':
      return `<pre><code>${escapeXml(block.rawText || '')}</code></pre>`;
    case 'footnote':
      return `<p class="footnote">${inline(block.rawText)}</p>`;
    case 'references': {
      const items = block.items || [];
      const entries = items
        .map((item) => {
          const match = item.match(/^\[([^\]]+)\]\s*([\s\S]*)$/);
          const label = match ? match[1] : '';
          const body = match ? match[2] : item;
          return `<li id="ref-${escapeXml(label)}">${referenceTextToXhtml(body)}</li>`;
        })
        .join('');
      return `<section class="references" aria-label="${escapeXml(block.title || 'References')}">${
        block.title ? `<h2>${escapeXml(block.title)}</h2>` : ''
      }<ol class="reference-list">${entries}</ol></section>`;
    }
    case 'image': {
      if (!block.imageSrc) return '';
      const caption = block.imageCaption || block.imageAlt;
      return `<figure>${
        /^(https?:|data:image\/)/i.test(block.imageSrc)
          ? `<img src="${escapeXml(block.imageSrc)}" alt="${escapeXml(block.imageAlt || '')}"/>`
          : ''
      }${caption ? `<figcaption>${escapeXml(caption)}</figcaption>` : ''}</figure>`;
    }
    default:
      return block.rawText ? `<p>${inline(block.rawText)}</p>` : '';
  }
}

// ---------------------------------------------------------------------------
// Package documents
// ---------------------------------------------------------------------------

/** Flat table-of-contents list; heading levels are shown by indentation in the CSS. */
function tocNavList(entries: TocEntry[]): string {
  const items = entries
    .map((entry) => {
      const level = Math.min(3, Math.max(1, entry.level));
      return `<li class="toc-level-${level}"><a href="chapter.xhtml#${escapeXml(`h-${entry.blockId}`)}">${escapeXml(entry.label)}</a></li>`;
    })
    .join('\n');
  return `<ol class="toc-list">\n${items}\n</ol>`;
}

function stableIdentifier(title: string): string {
  let hash = 2166136261;
  const input = `pixelhint:${title || 'chapter'}`;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `urn:pixelhint:chapter:${(hash >>> 0).toString(16)}`;
}

const EPUB_CSS = `body { font-family: Georgia, "Times New Roman", serif; line-height: 1.5; margin: 0 5%; color: #1a1a1a; }
h1, h2, h3, h4 { font-family: Georgia, serif; line-height: 1.25; }
.chapter-header { text-align: center; margin: 2em 0 1.5em; }
.chapter-number { text-transform: uppercase; letter-spacing: 0.2em; font-size: 0.75em; font-weight: bold; }
.chapter-subtitle { font-style: italic; color: #555; }
p { margin: 0 0 0.8em; }
.lead { font-style: italic; font-weight: bold; }
.callout, .question, .stat, .step, .answer-key, .tree, .flow { border: 1px solid #d4d4cc; border-radius: 4px; padding: 0.7em 0.9em; margin: 1em 0; background: #faf9f6; }
.callout-title, .step-title, .question-number, .tree-root { font-weight: bold; text-transform: uppercase; letter-spacing: 0.08em; font-size: 0.8em; margin: 0 0 0.4em; }
blockquote { border-left: 3px solid #999; margin: 1em 0; padding: 0.2em 1em; font-style: italic; }
blockquote .author { text-align: right; font-style: normal; font-size: 0.85em; }
.pullquote { text-align: center; }
.equation { font-family: "Courier New", monospace; text-align: center; background: #f4f3ef; padding: 0.7em; border: 1px solid #ddd; white-space: pre-wrap; }
table { border-collapse: collapse; width: 100%; margin: 1em 0; font-size: 0.9em; }
caption { font-weight: bold; margin-bottom: 0.4em; text-align: left; }
th, td { border: 1px solid #ccc; padding: 4px 6px; text-align: left; vertical-align: top; }
th { background: #f0efea; }
ul, ol { margin: 0.6em 0; padding-left: 1.5em; }
.toc-list { list-style: none; padding-left: 0; }
.toc-level-2 { margin-left: 1em; }
.toc-level-3 { margin-left: 2em; }
.references .reference-list { padding-left: 1.6em; font-size: 0.92em; }
.references li { margin-bottom: 0.5em; }
figure { margin: 1em 0; text-align: center; }
figure img { max-width: 100%; }
figcaption, .footnote { font-size: 0.85em; color: #555; }
.divider { border: none; border-top: 1px solid #ccc; margin: 1.2em auto; width: 40%; }
.divider.ornament { border: none; text-align: center; letter-spacing: 0.35em; color: #888; }
.divider.blank { height: 1.2em; }
.title-page { text-align: center; margin: 3em 0; }
.title-page h1 { font-size: 1.8em; }
.title-page-name { margin-top: 2em; text-transform: uppercase; letter-spacing: 0.15em; font-size: 0.9em; }
.back-page { margin-top: 3em; }
.columns { display: flex; gap: 1em; }
.answer, .explanation { font-size: 0.9em; }
`;

/** Builds every file of an EPUB 3 book (pure function, no DOM needed). */
export function buildEpubFiles(input: EpubInput, modifiedIso?: string): EpubFile[] {
  const title = (input.title || 'Untitled chapter').trim();
  const withRefs = extractReferenceSection(input.blocks || []);
  const referenceNumbers = new Set(withRefs.entries.map((entry) => entry.number));
  const tocEntries = collectTocEntries(withRefs.blocks);
  const body = withRefs.blocks
    .map((block) => blockToXhtml(block, referenceNumbers, input.dividerStyle))
    .filter(Boolean)
    .join('\n');

  const chapterTitle = escapeXml(title);
  const numberLine = input.chapterNumber
    ? `<p class="chapter-number">${escapeXml(input.chapterNumber)}</p>`
    : '';
  const subtitleLine = input.chapterSubtitle
    ? `<p class="chapter-subtitle">${escapeXml(input.chapterSubtitle)}</p>`
    : '';

  const titlePageXhtml = input.titlePage
    ? `<section class="title-page">
${input.titlePage.title ? `<h1>${escapeXml(input.titlePage.title)}</h1>` : ''}
${input.titlePage.subtitle ? `<p class="chapter-subtitle">${escapeXml(input.titlePage.subtitle)}</p>` : ''}
${input.titlePage.name ? `<p class="title-page-name">${escapeXml(input.titlePage.name)}</p>` : ''}
</section>`
    : '';
  const backPageXhtml = input.backPage
    ? `<section class="back-page">
<h2>${escapeXml(input.backPage.title)}</h2>
${paragraphsFromText(input.backPage.text || '')}
</section>`
    : '';

  const chapterXhtml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en" xml:lang="en">
<head>
<meta charset="utf-8"/>
<title>${chapterTitle}</title>
<link rel="stylesheet" type="text/css" href="style.css"/>
</head>
<body>
${titlePageXhtml}
<section class="chapter">
<header class="chapter-header">
${numberLine}
<h1>${chapterTitle}</h1>
${subtitleLine}
</header>
${body}
</section>
${backPageXhtml}
</body>
</html>
`;

  const navList =
    tocEntries.length > 0
      ? tocNavList(tocEntries)
      : `<ol class="toc-list"><li><a href="chapter.xhtml">${chapterTitle}</a></li></ol>`;

  const navXhtml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en" xml:lang="en">
<head>
<meta charset="utf-8"/>
<title>Contents</title>
<link rel="stylesheet" type="text/css" href="style.css"/>
</head>
<body>
<nav epub:type="toc" id="toc">
<h1>Contents</h1>
${navList}
</nav>
</body>
</html>
`;

  const modified = modifiedIso || new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const creatorLine = input.author ? `\n    <dc:creator>${escapeXml(input.author)}</dc:creator>` : '';
  const opf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="pub-id" xml:lang="en">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="pub-id">${stableIdentifier(title)}</dc:identifier>
    <dc:title>${chapterTitle}</dc:title>
    <dc:language>en</dc:language>${creatorLine}
    <meta property="dcterms:modified">${modified}</meta>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="chapter" href="chapter.xhtml" media-type="application/xhtml+xml"/>
    <item id="css" href="style.css" media-type="text/css"/>
  </manifest>
  <spine>
    <itemref idref="chapter"/>
  </spine>
</package>
`;

  const containerXml = `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>
`;

  return [
    { path: 'mimetype', content: 'application/epub+zip' },
    { path: 'META-INF/container.xml', content: containerXml },
    { path: 'OEBPS/content.opf', content: opf },
    { path: 'OEBPS/nav.xhtml', content: navXhtml },
    { path: 'OEBPS/chapter.xhtml', content: chapterXhtml },
    { path: 'OEBPS/style.css', content: EPUB_CSS }
  ];
}

// ---------------------------------------------------------------------------
// Small ZIP writer (files are stored, not compressed: every EPUB reader accepts it)
// ---------------------------------------------------------------------------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** Builds a ZIP archive with the "stored" method (no compression). */
export function createStoredZip(files: Array<{ path: string; content: string | Uint8Array }>): Uint8Array {
  const entries = files.map((file) => ({
    nameBytes: encoder.encode(file.path),
    data: toBytes(file.content)
  }));

  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;
  // Fixed timestamp (2026-01-01 00:00) keeps the archive stable.
  const dosTime = 0;
  const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;

  for (const entry of entries) {
    const crc = crc32(entry.data);
    const local = new Uint8Array(30 + entry.nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, entry.data.length, true);
    lv.setUint32(22, entry.data.length, true);
    lv.setUint16(26, entry.nameBytes.length, true);
    lv.setUint16(28, 0, true);
    local.set(entry.nameBytes, 30);
    localParts.push(local, entry.data);

    const central = new Uint8Array(46 + entry.nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, entry.data.length, true);
    cv.setUint32(24, entry.data.length, true);
    cv.setUint16(28, entry.nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    central.set(entry.nameBytes, 46);
    centralParts.push(central);

    offset += local.length + entry.data.length;
  }

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const total = offset + centralSize + eocd.length;
  const out = new Uint8Array(total);
  let cursor = 0;
  for (const part of localParts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  for (const part of centralParts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  out.set(eocd, cursor);
  return out;
}

export function sanitizeEpubFilename(title?: string): string {
  const cleaned = (title || '')
    .replace(/["'“”‘’]/g, '')
    .replace(/[:\\/*?<>|]/g, ' ')
    .trim()
    .replace(/\s+/g, '_');
  return (cleaned || 'Textbook_Chapter') + '.epub';
}

export function buildEpubBlob(input: EpubInput): Blob {
  const bytes = createStoredZip(buildEpubFiles(input));
  return new Blob([bytes.buffer as ArrayBuffer], { type: 'application/epub+zip' });
}

/** Builds the EPUB and starts a browser download. Returns the file name. */
export function downloadEpub(input: EpubInput): string {
  const blob = buildEpubBlob(input);
  const url = URL.createObjectURL(blob);
  const filename = sanitizeEpubFilename(input.title);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
  return filename;
}
