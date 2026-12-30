import { BlockType, PasteHint } from '../types';

interface MammothLike {
  convertToHtml: (input: { arrayBuffer: ArrayBuffer }) => Promise<{ value: string }>;
}

export interface RichImportResult {
  /** Plain, human-readable text for the editor textarea. */
  plainText: string;
  /** Hidden formatting hints the structure analyzer applies without changing editor text. */
  hints: PasteHint[];
}

function collapseWhitespace(text: string): string {
  return (text || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Reads inline text and keeps bold (**) and italic (*) markers for the parser. */
function inlineText(el: Element): string {
  const walk = (node: Node): string => {
    if (node.nodeType === 3) return (node.textContent || '').replace(/\u00a0/g, ' ');
    if (node.nodeType !== 1) return '';
    const element = node as Element;
    const tag = element.tagName.toLowerCase();
    const inner = Array.from(element.childNodes).map(walk).join('');
    if (tag === 'br') return ' ';
    if (tag === 'strong' || tag === 'b') {
      const text = collapseWhitespace(inner);
      return text ? `**${text}**` : '';
    }
    if (tag === 'em' || tag === 'i') {
      const text = collapseWhitespace(inner);
      return text ? `*${text}*` : '';
    }
    return inner;
  };
  return collapseWhitespace(Array.from(el.childNodes).map(walk).join(''));
}

const WORD_BULLET_REGEX = /^\s*[·•▪◦‣●○]\s+/;

/** Turns Word list paragraphs into Markdown list lines. */
function listParagraphText(el: Element, text: string): string {
  const cls = el.getAttribute('class') || '';
  const style = el.getAttribute('style') || '';
  const isWordList = /MsoListParagraph/i.test(cls) || /mso-list\s*:/i.test(style) || /mso-list\s*:/i.test(cls);
  if (WORD_BULLET_REGEX.test(text)) {
    return `- ${text.replace(WORD_BULLET_REGEX, '').trim()}`;
  }
  if (isWordList && !/^\d+[.)]\s+/.test(text)) {
    return `- ${text}`;
  }
  return text;
}

function markdownImageLine(alt: string, src: string, caption: string): string {
  const safeAlt = collapseWhitespace(alt).replace(/[\[\]]/g, ' ').trim();
  const safeCaption = collapseWhitespace(caption).replace(/"/g, "'").trim();
  const safeSrc = (src || '').trim();
  if (!safeSrc) return '';
  return `![${safeAlt}](${safeSrc}${safeCaption ? ` "${safeCaption}"` : ''})`;
}

function collectListLines(listEl: Element, depth: number, out: string[]): void {
  const ordered = listEl.tagName.toLowerCase() === 'ol';
  const items = Array.from(listEl.children).filter((el) => el.tagName.toLowerCase() === 'li');
  const startAttr = Number(listEl.getAttribute('start') || '1');
  let n = ordered && Number.isFinite(startAttr) && startAttr > 0 ? startAttr - 1 : 0;
  for (const li of items) {
    n++;
    const clone = li.cloneNode(true) as Element;
    clone.querySelectorAll('ul, ol').forEach((nested) => nested.remove());
    const text = inlineText(clone);
    const indent = '  '.repeat(Math.min(depth, 2));
    if (text) out.push(`${indent}${ordered ? `${n}.` : '-'} ${text}`);
    for (const child of Array.from(li.children)) {
      const tag = child.tagName.toLowerCase();
      if (tag === 'ul' || tag === 'ol') collectListLines(child, depth + 1, out);
    }
  }
}

function tableToMarkdown(tableEl: Element): string {
  const rows = Array.from(tableEl.querySelectorAll('tr'))
    .map((tr) =>
      Array.from(tr.children)
        .filter((cell) => /^(td|th)$/i.test(cell.tagName))
        .map((cell) => inlineText(cell).replace(/\|/g, '/'))
    )
    .filter((row) => row.length > 0 && row.some((cell) => cell.length > 0));
  if (rows.length === 0) return '';
  const width = Math.max(...rows.map((row) => row.length));
  const normalize = (row: string[]) => {
    const padded = [...row];
    while (padded.length < width) padded.push('');
    return `| ${padded.join(' | ')} |`;
  };
  const lines = [
    normalize(rows[0]),
    `| ${Array.from({ length: width }, () => '---').join(' | ')} |`,
    ...rows.slice(1).map(normalize)
  ];
  return lines.join('\n');
}

function collectQuoteTexts(el: Element): string[] {
  const blocks = Array.from(el.querySelectorAll('p, li'));
  if (blocks.length === 0) {
    const text = collapseWhitespace(el.textContent || '');
    return text ? [text] : [];
  }
  return blocks.map((b) => inlineText(b)).filter(Boolean);
}

/**
 * Converts pasted/imported rich HTML into plain, readable text plus paste hints.
 * Lists and tables keep their plain markers so the editor text remains readable;
 * headings and quotes stay plain in the editor and are only marked at parse time.
 */
export function htmlToPlainTextAndHints(html: string): RichImportResult {
  const source = (html || '').trim();
  if (!source) return { plainText: '', hints: [] };

  if (typeof DOMParser === 'undefined') {
    const fallback = collapseWhitespace(source.replace(/<[^>]+>/g, ' '));
    return { plainText: fallback, hints: [] };
  }

  const doc = new DOMParser().parseFromString(source, 'text/html');
  const out: string[] = [];
  const hints: PasteHint[] = [];

  const pushBlock = (text: string) => {
    if (text) out.push(text);
  };

  const addHeading = (text: string, tag: string) => {
    if (!text) return;
    const blockType: BlockType = tag === 'h1' || tag === 'h2' ? 'heading-2' : 'heading-3';
    const marker = blockType === 'heading-2' ? '##' : '###';
    hints.push({
      plainText: text,
      formattedText: `${marker} ${text}`,
      blockType
    });
    pushBlock(text);
  };

  const processElement = (el: Element): void => {
    const tag = el.tagName.toLowerCase();

    if (/^h[1-6]$/.test(tag)) {
      addHeading(inlineText(el), tag);
      return;
    }

    if (tag === 'p') {
      const img = el.querySelector('img');
      if (img) {
        const line = markdownImageLine(
          img.getAttribute('alt') || '',
          img.getAttribute('src') || '',
          ''
        );
        if (line) pushBlock(line);
        const clone = el.cloneNode(true) as Element;
        clone.querySelectorAll('img').forEach((node) => node.remove());
        const rest = inlineText(clone);
        if (rest) pushBlock(listParagraphText(el, rest));
        return;
      }
      const text = listParagraphText(el, inlineText(el));
      pushBlock(text);
      return;
    }

    if (tag === 'ul' || tag === 'ol') {
      const lines: string[] = [];
      collectListLines(el, 0, lines);
      const listText = lines.join('\n');
      if (listText) {
        // List lines keep their own markers, numbers and indentation in the editor text.
        pushBlock(listText);
      }
      return;
    }

    if (tag === 'figure') {
      const img = el.querySelector('img');
      const caption = collapseWhitespace(el.querySelector('figcaption')?.textContent || '');
      const line = img
        ? markdownImageLine(img.getAttribute('alt') || caption, img.getAttribute('src') || '', caption)
        : '';
      if (line) {
        pushBlock(line);
        return;
      }
    }

    if (tag === 'img') {
      const line = markdownImageLine(
        el.getAttribute('alt') || '',
        el.getAttribute('src') || '',
        ''
      );
      if (line) pushBlock(line);
      return;
    }

    if (tag === 'blockquote') {
      for (const text of collectQuoteTexts(el)) {
        hints.push({ plainText: text, formattedText: `> ${text}`, blockType: 'quote' });
        pushBlock(text);
      }
      return;
    }

    if (tag === 'table') {
      pushBlock(tableToMarkdown(el));
      return;
    }

    if (tag === 'pre') {
      const code = (el.textContent || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
      if (code) pushBlock(`\`\`\`\n${code}\n\`\`\``);
      return;
    }

    if (tag === 'hr' || tag === 'br' || tag === 'script' || tag === 'style' || tag === 'figcaption') {
      return;
    }

    if (
      tag === 'div' ||
      tag === 'section' ||
      tag === 'article' ||
      tag === 'main' ||
      tag === 'header' ||
      tag === 'footer' ||
      tag === 'aside' ||
      tag === 'body' ||
      tag === 'figure' ||
      tag === 'figcaption' ||
      tag === 'dl' ||
      tag === 'center'
    ) {
      processContainer(el);
      return;
    }

    if (tag === 'li') {
      pushBlock(`- ${inlineText(el)}`);
      return;
    }

    // Inline elements sitting directly at block level (span, strong, a, ...)
    const text = collapseWhitespace(inlineText(el));
    pushBlock(text);
  };

  const processContainer = (parent: Element): void => {
    for (const node of Array.from(parent.childNodes)) {
      if (node.nodeType === 3) {
        const text = collapseWhitespace(node.textContent || '');
        pushBlock(text);
      } else if (node.nodeType === 1) {
        processElement(node as Element);
      }
    }
  };

  processContainer(doc.body);

  // Consecutive list blocks join with one newline so they stay one list.
  const mergedOut: string[] = [];
  const isListBlock = (value: string) =>
    /^(?:- |\d+[.)] )/.test(value.split('\n').filter(Boolean).pop() || '');
  for (const block of out) {
    const lastIdx = mergedOut.length - 1;
    if (lastIdx >= 0 && isListBlock(mergedOut[lastIdx]) && /^(?:- |\d+[.)] )/.test(block)) {
      mergedOut[lastIdx] += `\n${block}`;
    } else {
      mergedOut.push(block);
    }
  }

  const plainText = mergedOut
    .join('\n\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { plainText, hints };
}

/**
 * Reads a Word .docx file entirely in the browser (mammoth.js), then converts
 * the resulting HTML into plain editor text plus structure hints.
 */
export async function convertDocxFileToRichText(file: File): Promise<RichImportResult> {
  const arrayBuffer = await file.arrayBuffer();
  // Load mammoth on demand so the main app bundle stays lean until a DOCX is imported.
  const mod = (await import('mammoth')) as unknown as MammothLike & { default?: MammothLike };
  const mammoth = mod.default ?? mod;
  const result = await mammoth.convertToHtml({ arrayBuffer });
  return htmlToPlainTextAndHints(result.value || '');
}
