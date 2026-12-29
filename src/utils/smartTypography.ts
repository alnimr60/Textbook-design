import { BlockEditMap, NestedListItem, ParsedBlock } from '../types';

const OPENERS = new Set(['', ' ', '\t', '\n', '(', '[', '{', '—', '–', '"', '“', '/', '-']);

/** Reads past an inline code span or display math span that starts at `start`. */
function protectedSpanEnd(text: string, start: number): number {
  if (text.startsWith('$$', start)) {
    const end = text.indexOf('$$', start + 2);
    return end === -1 ? text.length : end + 2;
  }
  if (text.startsWith('\\[', start)) {
    const end = text.indexOf('\\]', start + 2);
    return end === -1 ? text.length : end + 2;
  }
  const ch = text[start];
  if (ch === '`') {
    const end = text.indexOf('`', start + 1);
    return end === -1 ? text.length : end + 1;
  }
  return -1;
}

/** Markdown lines whose punctuation has a meaning and must stay as written. */
function isProtectedLine(line: string): boolean {
  if (/^\s*(```|~~~)/.test(line)) return true; // code fence
  if (/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(line)) return true; // horizontal rule
  if (line.includes('-') && /^\s*\|?[\s:|-]+\|?\s*$/.test(line)) return true; // table separator row
  return false;
}

/**
 * Turns straight quotes into curly quotes, `...` into an ellipsis and `--` / `---`
 * into en / em dashes. Code spans, display math, link targets and Markdown
 * structure lines stay unchanged.
 */
export function applySmartQuotes(input: string): string {
  const lines = (input || '').split('\n');
  let inFence = false;
  let changed = false;
  const outLines = lines.map((line) => {
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      return line;
    }
    if (inFence || isProtectedLine(line)) return line;
    const next = smartQuotesInLine(line);
    if (next !== line) changed = true;
    return next;
  });
  return changed ? outLines.join('\n') : input || '';
}

function smartQuotesInLine(input: string): string {
  const text = input;
  let out = '';
  let i = 0;
  while (i < text.length) {
    const protectedEnd = protectedSpanEnd(text, i);
    if (protectedEnd !== -1) {
      out += text.slice(i, protectedEnd);
      i = protectedEnd;
      continue;
    }
    // Keep markdown link targets such as (https://...) unchanged.
    if (text.startsWith('](', i)) {
      const close = text.indexOf(')', i + 2);
      if (close !== -1) {
        out += text.slice(i, close + 1);
        i = close + 1;
        continue;
      }
    }
    const ch = text[i];
    if (ch === '$' && text[i + 1] && text[i + 1] !== ' ' && text[i + 1] !== '=') {
      // Inline math like $x = a' + b$ stays as written.
      const end = text.indexOf('$', i + 1);
      if (end !== -1 && !/\s{2}/.test(text.slice(i + 1, end))) {
        out += text.slice(i, end + 1);
        i = end + 1;
        continue;
      }
    }
    if (ch === '`') {
      // Unmatched backtick: keep it as written.
      out += ch;
      i += 1;
      continue;
    }
    if (ch === '\n') {
      out += ch;
      i += 1;
      continue;
    }
    if (text.startsWith('---', i)) {
      out += '—';
      i += 3;
      continue;
    }
    if (text.startsWith('--', i)) {
      out += '–';
      i += 2;
      continue;
    }
    if (text.startsWith('...', i)) {
      out += '…';
      i += 3;
      continue;
    }
    if (ch === '"') {
      const prev = out.length > 0 ? out[out.length - 1] : '';
      out += OPENERS.has(prev) ? '“' : '”';
      i += 1;
      continue;
    }
    if (ch === "'") {
      const prev = out.length > 0 ? out[out.length - 1] : '';
      const next = text[i + 1] || '';
      const afterLetter = /[\p{L}\p{N}]/u.test(prev) && /[\p{L}\p{N}]/u.test(next);
      if (afterLetter) {
        out += '’';
      } else {
        out += OPENERS.has(prev) ? '‘' : '’';
      }
      i += 1;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

function mapString(value: string | undefined, fn: (text: string) => string): string | undefined {
  return typeof value === 'string' ? fn(value) : value;
}

function mapNestedList(
  items: NestedListItem[] | undefined,
  fn: (text: string) => string
): NestedListItem[] | undefined {
  if (!items) return items;
  return items.map((item) => ({ ...item, text: fn(item.text || '') }));
}

interface FlowLike {
  label?: string;
  children?: FlowLike[];
}
function mapFlowNodes<T extends FlowLike>(nodes: T[] | undefined, fn: (text: string) => string): T[] | undefined {
  if (!nodes) return nodes;
  return nodes.map((node) => ({
    ...node,
    label: typeof node.label === 'string' ? fn(node.label) : node.label,
    children: mapFlowNodes(node.children, fn)
  }));
}

/** Applies a text function to every user-visible text field of a block or a block edit patch. */
export function mapBlockTextFields<T extends Partial<ParsedBlock>>(
  block: T,
  fn: (text: string) => string
): T {
  const next: T = { ...block };
  const simpleFields = [
    'rawText',
    'title',
    'subtitle',
    'statLabel',
    'author',
    'questionText',
    'explanation',
    'hintOrAnswer',
    'correctAnswer',
    'imageAlt',
    'imageCaption',
    'formulaNotation'
  ] as const;
  for (const field of simpleFields) {
    if (typeof next[field] === 'string') {
      (next as Record<string, unknown>)[field] = fn(next[field] as string);
    }
  }
  if (Array.isArray(next.items)) {
    next.items = next.items.map((item) => fn(item));
  }
  if (next.nestedListItems) {
    next.nestedListItems = mapNestedList(next.nestedListItems, fn);
  }
  if (next.options) {
    next.options = next.options.map((option) => ({ ...option, text: fn(option.text || '') }));
  }
  if (next.tableData) {
    next.tableData = {
      ...next.tableData,
      caption: mapString(next.tableData.caption, fn),
      headers: next.tableData.headers?.map((cell) => fn(cell)),
      rows: next.tableData.rows?.map((row) => row.map((cell) => fn(String(cell ?? ''))))
    };
  }
  if (next.matchingData) {
    const data = next.matchingData;
    next.matchingData = {
      ...data,
      title: mapString(data.title, fn),
      instruction: mapString(data.instruction, fn),
      leftColumnTitle: mapString(data.leftColumnTitle, fn),
      rightColumnTitle: mapString(data.rightColumnTitle, fn),
      explanation: mapString(data.explanation, fn),
      leftItems: data.leftItems?.map((item) => ({ ...item, text: fn(item.text || '') })),
      rightItems: data.rightItems?.map((item) => ({ ...item, text: fn(item.text || '') }))
    };
  }
  if (next.treeData) {
    next.treeData = {
      rootLabel: fn(next.treeData.rootLabel || ''),
      branches: mapFlowNodes(next.treeData.branches, fn) || []
    };
  }
  if (next.flowChartData) {
    next.flowChartData = {
      rootLabel: fn(next.flowChartData.rootLabel || ''),
      branches: mapFlowNodes(next.flowChartData.branches, fn) || []
    };
  }
  if (next.tocEntries) {
    next.tocEntries = next.tocEntries.map((entry) => ({ ...entry, label: fn(entry.label) }));
  }
  return next;
}

/** Smart quotes for the whole working document: raw text, added blocks and block edits. */
export function applySmartTypographyToDoc<
  T extends { rawText: string; blockEdits: BlockEditMap; extraBlocks: ParsedBlock[] }
>(doc: T): T {
  const rawText = applySmartQuotes(doc.rawText);
  let changed = rawText !== doc.rawText;
  const extraBlocks = doc.extraBlocks.map((block) => {
    const next = mapBlockTextFields(block, applySmartQuotes);
    if (JSON.stringify(next) !== JSON.stringify(block)) changed = true;
    return next;
  });
  const blockEdits: BlockEditMap = {};
  for (const [id, patch] of Object.entries(doc.blockEdits)) {
    const next = mapBlockTextFields(patch, applySmartQuotes);
    if (JSON.stringify(next) !== JSON.stringify(patch)) changed = true;
    blockEdits[id] = next;
  }
  if (!changed) return doc;
  return { ...doc, rawText, extraBlocks, blockEdits };
}
