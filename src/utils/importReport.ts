import { BlockType, ParsedBlock } from '../types';

export interface ImportReportCount {
  label: string;
  count: number;
}

export interface ImportReport {
  fileName: string;
  totalBlocks: number;
  counts: ImportReportCount[];
  imageCount: number;
  warnings: string[];
}

const BLOCK_LABELS: Partial<Record<BlockType, string>> = {
  'chapter-header': 'Chapter header',
  epigraph: 'Epigraph',
  'heading-1': 'Heading 1',
  'heading-2': 'Heading 2',
  'heading-3': 'Heading 3',
  paragraph: 'Paragraph',
  'lead-paragraph': 'Lead paragraph',
  callout: 'Box',
  quote: 'Quote',
  pullquote: 'Pull quote',
  'stat-callout': 'Stat card',
  'step-milestone': 'Step card',
  'formula-card': 'Formula card',
  equation: 'Equation',
  table: 'Table',
  'question-matching': 'Matching question',
  'question-mcq': 'Multiple-choice question',
  'question-open': 'Open question',
  'answer-key-entry': 'Answer key entry',
  'list-unordered': 'Bulleted list',
  'list-ordered': 'Numbered list',
  'hierarchy-tree': 'Hierarchy tree',
  'flow-chart': 'Flow chart',
  divider: 'Divider',
  code: 'Code block',
  footnote: 'Footnote',
  references: 'References',
  toc: 'Table of contents',
  'title-page': 'Title page',
  'back-page': 'Back page',
  image: 'Image'
};

export function isRemoteOrInlineImage(src: string): boolean {
  return /^(https?:|data:image\/)/i.test(src || '');
}

/** Short summary shown after a file is imported. */
export function buildImportReport(
  fileName: string,
  rawText: string,
  blocks: ParsedBlock[]
): ImportReport {
  const counts = new Map<string, number>();
  const images: ParsedBlock[] = [];

  for (const block of blocks) {
    const label = BLOCK_LABELS[block.type] || block.type;
    counts.set(label, (counts.get(label) || 0) + 1);
    if (block.type === 'image') images.push(block);
  }

  const warnings: string[] = [];
  const words = (rawText || '').trim().split(/\s+/).filter(Boolean).length;
  if (words === 0) warnings.push('The file has no words.');

  if (blocks.length > 0 && !blocks.some((b) => b.type.startsWith('heading-') || b.type === 'chapter-header')) {
    warnings.push('No headings were found. Add headings in the text to make an outline.');
  }

  for (const image of images) {
    const src = image.imageSrc || '';
    if (!isRemoteOrInlineImage(src)) {
      warnings.push(`Image "${image.imageAlt || src}" uses a local file path. It cannot load in the browser. Use a full web link (https://…) or paste the image as a data link.`);
    }
  }

  for (const block of blocks) {
    if (block.type === 'table' && !(block.tableData?.rows || []).length) {
      warnings.push('A table has no rows. Check its Markdown table lines.');
    }
  }

  const orderedCounts = Array.from(counts.entries())
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count);

  return {
    fileName,
    totalBlocks: blocks.length,
    counts: orderedCounts,
    imageCount: images.length,
    warnings
  };
}
