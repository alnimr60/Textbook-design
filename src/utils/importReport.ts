import { BlockType, ParsedBlock, StructureDetection } from '../types';

export interface ImportReportCount {
  label: string;
  count: number;
}

/** One uncertain block shown in the "Needs review" list after an import. */
export interface ImportReviewItem {
  id: string;
  blockId: string;
  overrideKey?: string;
  text: string;
  line?: number;
  currentType: BlockType;
  /** Why this block needs a check, for example "Heading guessed from title case". */
  reason: string;
}

export interface ImportReport {
  fileName: string;
  totalBlocks: number;
  counts: ImportReportCount[];
  imageCount: number;
  warnings: string[];
  /** Low-confidence blocks that the user can fix with one click. */
  review: ImportReviewItem[];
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

const DETECTION_REASONS: Record<StructureDetection['reason'], string> = {
  'heading-numbered': 'Heading guessed from a number',
  'heading-known': 'Heading matched a common section name',
  'heading-caps': 'Heading guessed from capital letters',
  'heading-standalone': 'Heading guessed from a short standalone line',
  'pasted-format': 'Heading came from the file format'
};

export function isRemoteOrInlineImage(src: string): boolean {
  return /^(https?:|data:image\/)/i.test(src || '');
}

function normalizeForMatch(text: string): string {
  return (text || '').replace(/\*\*|__|\*|_/g, '').replace(/\s+/g, ' ').trim();
}

/** Short text shown in the review list. */
function shortLabel(text: string, max = 70): string {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trim()}…` : clean;
}

/** Short summary shown after a file is imported. */
export function buildImportReport(
  fileName: string,
  rawText: string,
  blocks: ParsedBlock[],
  detections: StructureDetection[] = []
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

  // Low-confidence blocks: headings the analyzer guessed with medium confidence.
  const review: ImportReviewItem[] = [];
  const usedBlockIds = new Set<string>();
  detections
    .filter((d) => d.confidence === 'medium')
    .forEach((detection, index) => {
      const wanted = normalizeForMatch(detection.text);
      const block = blocks.find(
        (b) =>
          !usedBlockIds.has(b.id) &&
          (b.overrideKey || b.id) &&
          normalizeForMatch(b.rawText) === wanted &&
          (b.type.startsWith('heading-') || b.type === 'paragraph' || b.type === 'callout')
      );
      if (!block) return;
      usedBlockIds.add(block.id);
      review.push({
        id: `review-${index}`,
        blockId: block.id,
        overrideKey: block.overrideKey,
        text: shortLabel(detection.text),
        line: detection.line,
        currentType: block.type,
        reason: DETECTION_REASONS[detection.reason] || 'Check the block type'
      });
    });

  const orderedCounts = Array.from(counts.entries())
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count);

  return {
    fileName,
    totalBlocks: blocks.length,
    counts: orderedCounts,
    imageCount: images.length,
    warnings,
    review
  };
}
