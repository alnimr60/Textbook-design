import { ParsedBlock } from '../types';

export interface ReferenceEntry {
  /** Label shown in the list, without brackets. */
  number: string;
  text: string;
}

export interface ReferenceSectionResult {
  /** Blocks with the references section replaced by one `references` block. */
  blocks: ParsedBlock[];
  entries: ReferenceEntry[];
}

export interface ReferenceTextPart {
  type: 'text' | 'link';
  value: string;
}

const REFERENCE_HEADINGS = new Set([
  'references',
  'reference',
  'reference list',
  'bibliography',
  'works cited',
  'literature cited',
  'sources',
  'further reading',
  'recommended reading'
]);

const ENTRY_BLOCK_TYPES = new Set(['paragraph', 'footnote', 'list-ordered', 'list-unordered']);

function normalizeHeadingText(text: string): string {
  return (text || '')
    .replace(/^\s*#{1,6}\s*/, '')
    .replace(/[*_`]/g, '')
    .replace(/^\s*(?:section|part|chapter)\s+[\dIVXLC]+\s*[:.\-–—]?\s*/i, '')
    .replace(/^\s*\d+(?:\.\d+)*[.)]?\s+/, '')
    .replace(/[:：]\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function isReferenceHeading(text: string): boolean {
  return REFERENCE_HEADINGS.has(normalizeHeadingText(text));
}

function cleanHeadingTitle(text: string): string {
  return (text || '')
    .replace(/^\s*#{1,6}\s*/, '')
    .replace(/^\s*(?:section|part|chapter)\s+[\dIVXLC]+\s*[:.\-–—]?\s*/i, '')
    .replace(/^\s*\d+(?:\.\d+)*[.)]?\s+/, '')
    .replace(/[:：]\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isReferenceHeadingBlock(block: ParsedBlock): boolean {
  if (
    block.type !== 'paragraph' &&
    block.type !== 'heading-1' &&
    block.type !== 'heading-2' &&
    block.type !== 'heading-3'
  ) {
    return false;
  }
  return isReferenceHeading(block.rawText || '');
}

function rawEntriesFromBlock(block: ParsedBlock): string[] {
  if (block.type === 'footnote') {
    const text = (block.rawText || '').trim();
    return text ? [text] : [];
  }
  if (block.type === 'list-ordered' || block.type === 'list-unordered') {
    const nested = block.nestedListItems;
    const items =
      nested && nested.length > 0
        ? nested.map((item) => item.text)
        : block.items && block.items.length > 0
        ? block.items
        : (block.rawText || '').split('\n');
    return items.map((item) => item.trim()).filter(Boolean);
  }
  if (block.type === 'paragraph') {
    const text = (block.rawText || '').replace(/\s+/g, ' ').trim();
    return text ? [text] : [];
  }
  return [];
}

/** Splits a leading entry label (`[1]`, `(1)`, `1.`, `1)`, bullet) from the entry text. */
function parseRawEntry(raw: string): { number?: string; text: string } {
  let text = (raw || '').replace(/\s+/g, ' ').trim();
  let number: string | undefined;
  let match = text.match(/^\[(\^?\d+)\]\s*/);
  if (match) {
    number = match[1].replace(/^\^/, '');
    text = text.slice(match[0].length);
  } else if ((match = text.match(/^\((\d+)\)\s+/))) {
    number = match[1];
    text = text.slice(match[0].length);
  } else if ((match = text.match(/^(\d+)[.)]\s+/))) {
    number = match[1];
    text = text.slice(match[0].length);
  } else if ((match = text.match(/^[•\-*]\s+/))) {
    text = text.slice(match[0].length);
  }
  return { number, text: text.trim() };
}

/**
 * Finds the references section at the end of a chapter and turns it into one
 * `references` block. Entries get a stable label so citations can link to them.
 * When there is no section, the input blocks are returned unchanged.
 */
export function extractReferenceSection(blocks: ParsedBlock[]): ReferenceSectionResult {
  for (let i = 0; i < blocks.length; i++) {
    if (!isReferenceHeadingBlock(blocks[i])) continue;

    const entries: ReferenceEntry[] = [];
    const used = new Set<string>();
    let auto = 1;
    const nextAuto = (): string => {
      while (used.has(String(auto))) auto += 1;
      const value = String(auto);
      used.add(value);
      auto += 1;
      return value;
    };

    let j = i + 1;
    for (; j < blocks.length; j++) {
      const block = blocks[j];
      if (!ENTRY_BLOCK_TYPES.has(block.type)) break;
      if (isReferenceHeadingBlock(block)) break;
      const rawEntries = rawEntriesFromBlock(block);
      if (rawEntries.length === 0) break;
      for (const raw of rawEntries) {
        const parsed = parseRawEntry(raw);
        if (!parsed.text) continue;
        let number = parsed.number;
        if (number && !used.has(number)) {
          used.add(number);
        } else {
          number = nextAuto();
        }
        entries.push({ number, text: parsed.text });
      }
    }

    if (entries.length === 0) continue;

    const items = entries.map((entry) => `[${entry.number}] ${entry.text}`);
    const referencesBlock: ParsedBlock = {
      id: 'references-section',
      type: 'references',
      rawText: items.join('\n'),
      title: cleanHeadingTitle(blocks[i].rawText) || 'References',
      items
    };

    return {
      blocks: [...blocks.slice(0, i), referencesBlock, ...blocks.slice(j)],
      entries
    };
  }

  return { blocks, entries: [] };
}

/** Splits reference text into plain text and clickable web links. */
export function splitReferenceLinks(text: string): ReferenceTextPart[] {
  const input = text || '';
  const parts: ReferenceTextPart[] = [];
  const pushText = (value: string) => {
    if (value) parts.push({ type: 'text', value });
  };
  const urlPattern = /https?:\/\/[^\s<>"']+/g;
  let last = 0;
  let match: RegExpExecArray | null;

  while ((match = urlPattern.exec(input)) !== null) {
    const rawUrl = match[0];
    const trailing = rawUrl.match(/[.,;:)\]]+$/);
    const tail = trailing ? trailing[0] : '';
    const url = tail ? rawUrl.slice(0, -tail.length) : rawUrl;
    if (!url) continue;
    pushText(input.slice(last, match.index));
    parts.push({ type: 'link', value: url });
    pushText(tail);
    last = match.index + rawUrl.length;
  }
  pushText(input.slice(last));
  return parts;
}
