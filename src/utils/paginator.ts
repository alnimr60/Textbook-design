import { ParsedBlock, TextbookConfig, NestedListItem, FlowChartNode, LayoutSettings } from '../types';
import { getPageDimensionsPx } from './pageSizes';
import { resolvePageMarginsPx } from './styleTokens';
import { resolveLayoutSettings } from './layoutRules';

export interface PageData {
  pageNumber: number;
  isFirstPage: boolean;
  blocks: ParsedBlock[];
  /** Extra height (in page pixels) that is cut off at the bottom of this page. 0 or missing means the page fits. */
  overflowPx?: number;
  /** Text shown in the running bars instead of the page number (for example i, ii or 1). */
  pageLabel?: string;
  /** An empty page added so a chapter starts on a right-hand page. */
  isBlank?: boolean;
  /** A page before the chapter body (title page or table of contents). */
  isFrontMatter?: boolean;
}

export interface MeasuredLayoutMetrics {
  headerHeight?: number;
  innerPageHeight?: number;
  blockHeights: Record<string, number>;
  listItemHeights?: Record<string, number[]>;
}

/**
 * Fallback height estimator used before off-screen DOM measurement completes
 * or when paginating outside a DOM environment.
 */
export function estimateBlockHeight(
  block: ParsedBlock,
  isTwoColumn: boolean,
  fontSize: string
): number {
  const charsPerLine = isTwoColumn
    ? fontSize === 'lg' ? 40 : fontSize === 'sm' ? 56 : 46
    : fontSize === 'lg' ? 92 : fontSize === 'sm' ? 122 : 102;

  const lineMultiplier = fontSize === 'lg' ? 25 : fontSize === 'sm' ? 19 : 22;

  switch (block.type) {
    case 'heading-1':
      return 58;
    case 'heading-2':
      return 48;
    case 'heading-3':
      return 36;

    case 'paragraph': {
      const textLen = (block.rawText || '').trim().length || 1;
      const numLines = Math.max(1, Math.ceil(textLen / charsPerLine));
      return numLines * (lineMultiplier + 1) + 12; // mb-3 margin
    }

    case 'lead-paragraph': {
      const textLen = (block.rawText || '').trim().length || 1;
      const numLines = Math.max(1, Math.ceil(textLen / (charsPerLine - 6)));
      return 48 + numLines * (lineMultiplier + 3);
    }

    case 'stat-callout': {
      const labelLen = (block.statLabel || block.rawText || '').length;
      const numLines = Math.max(1, Math.ceil(labelLen / (charsPerLine - 8)));
      return 68 + numLines * lineMultiplier;
    }

    case 'pullquote': {
      const textLen = (block.rawText || '').length || 1;
      const numLines = Math.max(1, Math.ceil(textLen / (charsPerLine - 6)));
      return 64 + numLines * (lineMultiplier + 2) + (block.author ? 20 : 0);
    }

    case 'step-milestone': {
      const textLen = (block.rawText || '').length || 1;
      const numLines = Math.max(1, Math.ceil(textLen / (charsPerLine - 8)));
      return 48 + numLines * lineMultiplier;
    }

    case 'equation':
      return 72;

    case 'formula-card': {
      const descLen = (block.rawText || '').length;
      const hasDesc = block.rawText && block.rawText !== block.formulaNotation;
      const numLines = hasDesc ? Math.max(1, Math.ceil(descLen / (charsPerLine - 4))) : 0;
      return 76 + (hasDesc ? numLines * lineMultiplier : 0);
    }

    case 'question-mcq': {
      const stemLen = (block.questionText || block.rawText || '').length;
      const stemLines = Math.max(1, Math.ceil(stemLen / (charsPerLine - 4)));
      const options = block.options || [];
      let optionsHeight = 0;
      const optCharsPerLine = isTwoColumn ? Math.max(22, charsPerLine - 8) : charsPerLine - 10;

      for (const opt of options) {
        const optLines = Math.max(1, Math.ceil((opt.text || '').length / optCharsPerLine));
        optionsHeight += optLines * lineMultiplier + 14;
      }
      if (options.length === 0) optionsHeight = 4 * 28;

      let expHeight = 0;
      if (block.explanation || block.correctAnswer) {
        const expLen = (block.explanation || '').length;
        const expLines = expLen > 0 ? Math.max(1, Math.ceil(expLen / (charsPerLine - 6))) : 0;
        expHeight = 34 + expLines * lineMultiplier;
      }

      return 46 + stemLines * lineMultiplier + optionsHeight + expHeight;
    }

    case 'question-open': {
      const stemLen = (block.questionText || block.rawText || '').length;
      const stemLines = Math.max(1, Math.ceil(stemLen / (charsPerLine - 4)));
      let hintHeight = 0;
      if (block.hintOrAnswer) {
        const hintLines = Math.max(1, Math.ceil(block.hintOrAnswer.length / (charsPerLine - 6)));
        hintHeight = 28 + hintLines * lineMultiplier;
      }
      return 46 + stemLines * lineMultiplier + hintHeight;
    }

    case 'answer-key-entry': {
      const ansLen = (block.rawText || '').length;
      const expLen = (block.explanation || '').length;
      const ansLines = Math.max(1, Math.ceil(ansLen / (charsPerLine - 8)));
      const expLines = expLen > 0 ? Math.max(1, Math.ceil(expLen / (charsPerLine - 6))) : 0;
      return 34 + ansLines * lineMultiplier + expLines * lineMultiplier;
    }

    case 'table': {
      const headers = block.tableData?.headers || [];
      const rows = block.tableData?.rows || [];
      const colCount = Math.max(1, headers.length, rows[0]?.length || 1);
      const cellCharsPerLine = Math.max(12, Math.floor(charsPerLine / colCount));

      let totalRowsHeight = 0;
      for (const row of rows) {
        let maxRowLines = 1;
        for (const cell of row) {
          const lines = Math.max(1, Math.ceil((cell || '').length / cellCharsPerLine));
          if (lines > maxRowLines) maxRowLines = lines;
        }
        totalRowsHeight += maxRowLines * lineMultiplier + 12;
      }

      if (rows.length === 0) totalRowsHeight = 3 * 28;
      const captionHeight = block.tableData?.caption || block.title ? 26 : 0;
      return 42 + captionHeight + totalRowsHeight;
    }

    case 'question-matching': {
      const leftItems = block.matchingData?.leftItems || [];
      const rightItems = block.matchingData?.rightItems || [];
      const maxItems = Math.max(leftItems.length, rightItems.length, 1);
      const itemChars = isTwoColumn ? Math.max(18, Math.floor(charsPerLine / 2) - 4) : Math.max(26, Math.floor(charsPerLine / 2) - 6);

      let itemsHeight = 0;
      for (let i = 0; i < maxItems; i++) {
        const leftLen = (leftItems[i]?.text || '').length;
        const rightLen = (rightItems[i]?.text || '').length;
        const leftLines = Math.max(1, Math.ceil(leftLen / itemChars));
        const rightLines = Math.max(1, Math.ceil(rightLen / itemChars));
        const itemLines = Math.max(leftLines, rightLines);
        itemsHeight += itemLines * lineMultiplier + 18;
      }

      const instructionLen = (block.matchingData?.instruction || block.questionText || '').length;
      const instLines = instructionLen > 0 ? Math.max(1, Math.ceil(instructionLen / charsPerLine)) : 0;
      let expHeight = 0;
      if (block.matchingData?.explanation) {
        const expLines = Math.max(1, Math.ceil(block.matchingData.explanation.length / (charsPerLine - 6)));
        expHeight = 30 + expLines * lineMultiplier;
      }
      const keyHeight = (block.matchingData?.solutions?.length || 0) > 0 ? 30 : 0;

      return 48 + instLines * lineMultiplier + itemsHeight + expHeight + keyHeight;
    }

    case 'callout': {
      const textLen = (block.rawText || '').length || 1;
      const numLines = Math.max(1, Math.ceil(textLen / (charsPerLine - 6)));
      return 48 + numLines * lineMultiplier;
    }

    case 'quote': {
      const textLen = (block.rawText || '').length || 1;
      const numLines = Math.max(1, Math.ceil(textLen / (charsPerLine - 4)));
      return 36 + numLines * lineMultiplier + (block.author ? 20 : 0);
    }

    case 'list-unordered':
    case 'list-ordered': {
      const items = block.nestedListItems
        ? block.nestedListItems.map((i) => i.text)
        : (block.items || block.rawText.split('\n').filter(Boolean));
      let total = 20; // my-2.5 margin
      for (const item of items) {
        const itemLines = Math.max(1, Math.ceil(item.length / charsPerLine));
        total += itemLines * (lineMultiplier + 1) + 4;
      }
      return total;
    }

    case 'hierarchy-tree': {
      const branches = block.treeData?.branches || [];
      let total = 54; // Root header + card padding
      const countNodeHeight = (node: { label: string; children?: any[] }, depth: number): number => {
        const nodeLines = Math.max(1, Math.ceil((node.label || '').length / Math.max(22, charsPerLine - depth * 6)));
        let h = nodeLines * lineMultiplier + (depth === 1 ? 10 : 5);
        if (node.children && node.children.length > 0) {
          const allPureLeaves = node.children.every((c) => !c.children || c.children.length === 0);
          const avgLen = node.children.reduce((s, c) => s + (c.label || '').length, 0) / node.children.length;
          if (allPureLeaves && node.children.length >= 4 && avgLen <= 28 && !isTwoColumn) {
            const rows = Math.ceil(node.children.length / 2);
            h += rows * (lineMultiplier + 4) + 6;
          } else {
            for (const child of node.children) {
              h += countNodeHeight(child, depth + 1);
            }
          }
        }
        return h;
      };
      for (const b of branches) {
        total += countNodeHeight(b, 1);
      }
      return total;
    }

    case 'flow-chart': {
      const branches = block.flowChartData?.branches || [];
      const lineStep = fontSize === 'lg' ? 86 : fontSize === 'sm' ? 66 : 76;
      const estimateFlowNodeHeight = (node: FlowChartNode): number => {
        if (
          node.type === 'decision' &&
          node.arrow !== '↓' &&
          node.arrow !== '↑' &&
          node.children?.some((c) => c.type === 'column')
        ) {
          const questionH = node.label && node.label !== 'fork' ? 42 : 16;
          const subMax = node.children.reduce((m, c) => Math.max(m, estimateFlowNodeHeight(c)), 0);
          return questionH + 22 + subMax;
        }
        if (node.type === 'decision' && (node.arrow === '↓' || node.arrow === '↑')) {
          return 40 + (node.children?.length || 1) * 24;
        }
        const ownH = node.label ? 56 : 0;
        const children = node.children || [];
        if (children.length === 0) return ownH || lineStep;
        if (children.some((c) => c.arrow === '↓' || c.arrow === '↑')) {
          return ownH + 64 + Math.max(...children.map(estimateFlowNodeHeight), 48);
        }
        return ownH + children.reduce((sum, c) => sum + 14 + estimateFlowNodeHeight(c), 0);
      };
      const maxTreeH = branches.reduce((max, b) => Math.max(max, estimateFlowNodeHeight(b)), lineStep);
      return Math.max(180, 115 + maxTreeH);
    }

    case 'references':
    case 'toc': {
      const items = block.items || [];
      let total = block.title ? 44 : 10;
      for (const item of items) {
        const itemLines = Math.max(1, Math.ceil(item.length / Math.max(20, charsPerLine - 8)));
        total += itemLines * (lineMultiplier + 1) + 4;
      }
      return total;
    }

    case 'code': {
      const codeLines = (block.rawText || '').split('\n');
      const codeCharsPerLine = Math.max(20, Math.floor(charsPerLine * 0.65));
      let total = 30;
      for (const l of codeLines) {
        const n = Math.max(1, Math.ceil(l.length / codeCharsPerLine));
        total += n * Math.max(12, lineMultiplier - 4);
      }
      return total;
    }

    case 'divider':
      return 32;

    case 'title-page':
    case 'back-page':
      return 10000;

    case 'footnote':
      return 28;

    case 'image':
      return 240;

    default:
      return 28;
  }
}

function getBlockHeight(
  block: ParsedBlock,
  isTwoColumn: boolean,
  fontSize: string,
  measuredMetrics?: MeasuredLayoutMetrics
): number {
  if (block.measuredHeightOverride !== undefined) {
    return block.measuredHeightOverride;
  }
  const measured = measuredMetrics?.blockHeights?.[block.id];
  if (measured !== undefined && measured > 0) {
    return measured;
  }
  return estimateBlockHeight(block, isTwoColumn, fontSize);
}

function trySplitHierarchyTree(
  block: ParsedBlock,
  availableHeight: number,
  isTwoColumn: boolean,
  fontSize: string
): { part1: ParsedBlock; part2: ParsedBlock } | null {
  if (block.type !== 'hierarchy-tree' || !block.treeData) {
    return null;
  }

  const branches = block.treeData.branches || [];
  if (branches.length < 2) {
    return null;
  }

  let splitIndex = -1;
  for (let i = 0; i < branches.length; i++) {
    const candidateBranches = branches.slice(0, i + 1);
    const candidateBlock: ParsedBlock = {
      ...block,
      treeData: {
        ...block.treeData,
        branches: candidateBranches
      }
    };
    const h = estimateBlockHeight(candidateBlock, isTwoColumn, fontSize);
    if (h <= availableHeight) {
      splitIndex = i + 1;
    } else {
      break;
    }
  }

  if (splitIndex >= 1 && splitIndex < branches.length) {
    const part1Branches = branches.slice(0, splitIndex);
    const part2Branches = branches.slice(splitIndex);
    const baseRoot = block.treeData.rootLabel.replace(/\s*\(Continued\)$/i, '');

    const part1: ParsedBlock = {
      ...block,
      id: `${block.id || 'tree'}-1`,
      treeData: {
        rootLabel: block.treeData.rootLabel,
        branches: part1Branches
      }
    };

    const part2: ParsedBlock = {
      ...block,
      id: `${block.id || 'tree'}-2`,
      title: `${baseRoot} (Continued)`,
      treeData: {
        rootLabel: `${baseRoot} (Continued)`,
        branches: part2Branches
      }
    };

    return { part1, part2 };
  }

  return null;
}

/**
 * Splits a list block (unordered or ordered) strictly in linear order across page breaks.
 * Respects parent-child hierarchy so a depth-0 parent bullet is never stranded from its depth>=1 children.
 */
function trySplitList(
  block: ParsedBlock,
  availableHeight: number,
  isTwoColumn: boolean,
  fontSize: string,
  measuredMetrics?: MeasuredLayoutMetrics
): { part1: ParsedBlock; part2: ParsedBlock } | null {
  if (block.type !== 'list-unordered' && block.type !== 'list-ordered') {
    return null;
  }

  const isNested = Boolean(block.nestedListItems && block.nestedListItems.length > 0);
  const rawItems: NestedListItem[] = isNested
    ? block.nestedListItems!
    : (block.items || block.rawText.split('\n').filter(Boolean)).map((t) => ({ text: t, depth: 0 }));

  if (rawItems.length < 2) {
    return null;
  }

  const sourceId = block.sourceId || block.id;
  const offset = block.sourceItemOffset || 0;
  const allMeasuredItems = measuredMetrics?.listItemHeights?.[sourceId];
  const measuredItems = allMeasuredItems ? allMeasuredItems.slice(offset) : undefined;

  const getItemHeight = (idx: number): number => {
    if (measuredItems && measuredItems[idx] !== undefined && measuredItems[idx] > 0) {
      return measuredItems[idx];
    }
    const itemBlock: ParsedBlock = {
      ...block,
      nestedListItems: [rawItems[idx]],
      items: [rawItems[idx].text],
      rawText: rawItems[idx].text
    };
    return Math.max(18, estimateBlockHeight(itemBlock, isTwoColumn, fontSize) - 20);
  };

  let accumulatedHeight = 20; // my-2.5 container top + bottom margins
  let splitIndex = -1;

  for (let i = 0; i < rawItems.length; i++) {
    const itemHeight = getItemHeight(i);

    if (accumulatedHeight + itemHeight <= availableHeight) {
      accumulatedHeight += itemHeight;
      splitIndex = i + 1;
    } else {
      break;
    }
  }

  // Parent-child integrity guard: never orphan a top-level bullet from its nested child items
  if (splitIndex >= 1 && splitIndex < rawItems.length) {
    if ((rawItems[splitIndex - 1].depth || 0) === 0 && (rawItems[splitIndex].depth || 0) > 0) {
      splitIndex--;
    }
  }

  if (splitIndex >= 1 && splitIndex < rawItems.length) {
    const part1Items = rawItems.slice(0, splitIndex);
    const part2Items = rawItems.slice(splitIndex);

    let part1Height = 20;
    let part2Height = 20;
    for (let i = 0; i < rawItems.length; i++) {
      const h = getItemHeight(i);
      if (i < splitIndex) part1Height += h;
      else part2Height += h;
    }

    // Count only depth-0 items for ordered list numbering continuity
    const topLevelItemsInPart1 = part1Items.filter((item) => (item.depth || 0) === 0).length;
    const initialStart = block.startIndex !== undefined ? block.startIndex : 1;

    const part1: ParsedBlock = {
      ...block,
      id: `${block.id || 'list'}-1`,
      sourceId,
      sourceItemOffset: offset,
      measuredHeightOverride: measuredItems ? part1Height : undefined,
      nestedListItems: part1Items,
      items: part1Items.map((i) => i.text),
      rawText: part1Items.map((i) => i.text).join('\n')
    };

    const part2: ParsedBlock = {
      ...block,
      id: `${block.id || 'list'}-2`,
      sourceId,
      sourceItemOffset: offset + splitIndex,
      measuredHeightOverride: measuredItems ? part2Height : undefined,
      startIndex: initialStart + topLevelItemsInPart1,
      nestedListItems: part2Items,
      items: part2Items.map((i) => i.text),
      rawText: part2Items.map((i) => i.text).join('\n')
    };

    return { part1, part2 };
  }

  return null;
}

/**
 * Splits a references list across page breaks. Every entry stays whole, and the
 * heading stays only on the first part.
 */
function trySplitReferences(
  block: ParsedBlock,
  availableHeight: number,
  isTwoColumn: boolean,
  fontSize: string,
  measuredMetrics?: MeasuredLayoutMetrics
): { part1: ParsedBlock; part2: ParsedBlock } | null {
  if (block.type !== 'references' && block.type !== 'toc') return null;
  const items = block.items || [];
  if (items.length < 2) return null;

  const sourceId = block.sourceId || block.id;
  const offset = block.sourceItemOffset || 0;
  const allMeasured = measuredMetrics?.listItemHeights?.[sourceId];
  const measuredItems = allMeasured ? allMeasured.slice(offset) : undefined;

  const getItemHeight = (idx: number): number => {
    if (measuredItems && measuredItems[idx] !== undefined && measuredItems[idx] > 0) {
      return measuredItems[idx];
    }
    const itemBlock: ParsedBlock = { ...block, title: '', items: [items[idx]], rawText: items[idx] };
    return Math.max(18, estimateBlockHeight(itemBlock, isTwoColumn, fontSize) - 10);
  };
  const headerHeight = block.title
    ? estimateBlockHeight({ ...block, items: [] }, isTwoColumn, fontSize)
    : 10;

  let accumulatedHeight = headerHeight;
  let splitIndex = -1;
  for (let i = 0; i < items.length; i++) {
    const itemHeight = getItemHeight(i);
    if (accumulatedHeight + itemHeight <= availableHeight) {
      accumulatedHeight += itemHeight;
      splitIndex = i + 1;
    } else {
      break;
    }
  }

  if (splitIndex >= 1 && splitIndex < items.length) {
    const part1Items = items.slice(0, splitIndex);
    const part2Items = items.slice(splitIndex);

    const part1: ParsedBlock = {
      ...block,
      id: `${block.id || 'refs'}-a`,
      sourceId,
      sourceItemOffset: offset,
      measuredHeightOverride: measuredItems ? accumulatedHeight : undefined,
      items: part1Items,
      rawText: part1Items.join('\n'),
      tocEntries: block.tocEntries ? block.tocEntries.slice(0, splitIndex) : undefined
    };
    const part2: ParsedBlock = {
      ...block,
      id: `${block.id || 'refs'}-b`,
      sourceId,
      sourceItemOffset: offset + splitIndex,
      title: '',
      items: part2Items,
      rawText: part2Items.join('\n'),
      tocEntries: block.tocEntries ? block.tocEntries.slice(splitIndex) : undefined
    };
    if (measuredItems) {
      let part2Height = 10;
      for (let i = splitIndex; i < items.length; i++) part2Height += getItemHeight(i);
      part2.measuredHeightOverride = part2Height;
    }
    return { part1, part2 };
  }

  return null;
}

/**
 * Splits a paragraph strictly in linear word sequence across page breaks.
 * Preserves 100% of characters and words in exact original order.
 */
function trySplitParagraph(
  block: ParsedBlock,
  availableHeight: number,
  isTwoColumn: boolean,
  fontSize: string,
  measuredMetrics?: MeasuredLayoutMetrics,
  avoidWidows = true
): { part1: ParsedBlock; part2: ParsedBlock } | null {
  if (block.type !== 'paragraph' && block.type !== 'lead-paragraph') {
    return null;
  }

  const text = (block.rawText || '').trim();
  if (!text || text.length < 30) {
    return null;
  }

  const words = text.split(/(\s+)/); // preserves words and exact spaces
  if (words.length < 4) {
    return null;
  }

  const hasMeasuredFull =
    block.measuredHeightOverride !== undefined ||
    (measuredMetrics?.blockHeights?.[block.id] !== undefined && measuredMetrics.blockHeights[block.id] > 0);
  const measuredFullHeight = hasMeasuredFull
    ? getBlockHeight(block, isTwoColumn, fontSize, measuredMetrics)
    : undefined;
  const marginPx = block.type === 'lead-paragraph' ? 48 : 12;
  const splitBudget = hasMeasuredFull ? Math.max(20, availableHeight - 8) : availableHeight;

  let bestSplitWordIndex = -1;
  let accText = '';

  for (let w = 0; w < words.length; w++) {
    const candidate = accText + words[w];
    const trimmedCandidate = candidate.trim();
    let h: number;

    if (measuredFullHeight !== undefined) {
      const ratio = trimmedCandidate.length / Math.max(1, text.length);
      h = marginPx + Math.max(0, measuredFullHeight - marginPx) * ratio;
    } else {
      const testBlock: ParsedBlock = { ...block, rawText: trimmedCandidate };
      h = estimateBlockHeight(testBlock, isTwoColumn, fontSize);
    }

    if (h <= splitBudget) {
      accText = candidate;
      if (words[w].trim() !== '') {
        bestSplitWordIndex = w;
      }
    } else {
      break;
    }
  }

  if (bestSplitWordIndex >= 0) {
    // Widow and orphan control: a split paragraph keeps at least two lines on each page.
    // A paragraph with fewer than four lines is never split; it moves to the next page whole.
    const charsPerLine = isTwoColumn
      ? fontSize === 'lg' ? 40 : fontSize === 'sm' ? 56 : 46
      : fontSize === 'lg' ? 92 : fontSize === 'sm' ? 122 : 102;
    const lineChars = block.type === 'lead-paragraph' ? Math.max(20, charsPerLine - 6) : charsPerLine;
    const countLines = (value: string) => Math.max(1, Math.ceil(value.length / lineChars));
    if (avoidWidows) {
      if (countLines(text) < 4) return null;
      // Pull words back to the current page until the part on the next page has two lines.
      while (bestSplitWordIndex > 0) {
        const rest = words.slice(bestSplitWordIndex + 1).join('').trim();
        if (countLines(rest) >= 2) break;
        let next = bestSplitWordIndex - 1;
        while (next > 0 && words[next].trim() === '') next--;
        bestSplitWordIndex = next;
      }
      const first = words.slice(0, bestSplitWordIndex + 1).join('').trim();
      if (countLines(first) < 2) return null;
    }
    const part1Text = words.slice(0, bestSplitWordIndex + 1).join('').trim();
    const part2Text = words.slice(bestSplitWordIndex + 1).join('').trim();

    if (part1Text.length >= 20 && part2Text.length >= 15) {
      const part1Override =
        measuredFullHeight !== undefined
          ? marginPx + Math.max(0, measuredFullHeight - marginPx) * (part1Text.length / Math.max(1, text.length))
          : undefined;
      const part2Override =
        measuredFullHeight !== undefined
          ? marginPx + Math.max(0, measuredFullHeight - marginPx) * (part2Text.length / Math.max(1, text.length))
          : undefined;

      const part1: ParsedBlock = {
        ...block,
        id: `${block.id || 'p'}-a`,
        sourceId: block.sourceId || block.id,
        measuredHeightOverride: part1Override,
        rawText: part1Text
      };
      const part2: ParsedBlock = {
        ...block,
        id: `${block.id || 'p'}-b`,
        sourceId: block.sourceId || block.id,
        measuredHeightOverride: part2Override,
        rawText: part2Text
      };
      return { part1, part2 };
    }
  }

  return null;
}

/**
 * Computes minimum vertical space needed immediately after a heading
 * so a heading is never stranded alone at the bottom of a page.
 */
function getMinFollowUpHeight(
  queue: ParsedBlock[],
  capacity: number,
  isTwoColumn: boolean,
  fontSize: string,
  measuredMetrics?: MeasuredLayoutMetrics
): number {
  // Title and closing pages stand alone, so a heading before them is not an orphan.
  const nextBlock = queue.find(
    (b) => b.type !== 'divider' && b.type !== 'title-page' && b.type !== 'back-page'
  );
  if (!nextBlock) return 0;

  const nextHeight = getBlockHeight(nextBlock, isTwoColumn, fontSize, measuredMetrics);

  if (nextBlock.type === 'paragraph' || nextBlock.type === 'lead-paragraph') {
    return Math.min(nextHeight, 60);
  }

  if (nextBlock.type === 'list-unordered' || nextBlock.type === 'list-ordered') {
    const sourceId = nextBlock.sourceId || nextBlock.id;
    const offset = nextBlock.sourceItemOffset || 0;
    const measuredItems = measuredMetrics?.listItemHeights?.[sourceId]?.slice(offset);
    const items =
      nextBlock.nestedListItems ||
      (nextBlock.items || nextBlock.rawText.split('\n').filter(Boolean)).map((t) => ({ text: t, depth: 0 }));

    let firstUnit = 20;
    if (items.length > 0) {
      const item0H =
        measuredItems && measuredItems[0] !== undefined
          ? measuredItems[0]
          : 26;
      firstUnit += item0H;
      if (items.length > 1 && (items[0].depth || 0) === 0 && (items[1].depth || 0) > 0) {
        const item1H =
          measuredItems && measuredItems[1] !== undefined
            ? measuredItems[1]
            : 24;
        firstUnit += item1H;
      }
    }
    return Math.min(nextHeight, firstUnit);
  }

  if (nextBlock.type === 'heading-1' || nextBlock.type === 'heading-2' || nextBlock.type === 'heading-3') {
    return nextHeight + 56;
  }

  // Keep headings attached to following callouts, tables, quotes, or cards unless the card itself exceeds 65% of a page
  if (nextHeight <= capacity * 0.65) {
    return nextHeight;
  }
  return Math.min(nextHeight, 120);
}

/**
 * Splits a text value at a word boundary using measured or estimated height.
 * The two parts together hold every word of the original text.
 */
function trySplitTextBlock(
  block: ParsedBlock,
  text: string,
  makePartBlocks: (firstText: string, secondText: string) => { part1: ParsedBlock; part2: ParsedBlock },
  makeCandidate: (candidateText: string) => ParsedBlock,
  availableHeight: number,
  isTwoColumn: boolean,
  fontSize: string,
  measuredMetrics: MeasuredLayoutMetrics | undefined,
  marginPx: number
): { part1: ParsedBlock; part2: ParsedBlock } | null {
  const fullText = (text || '').trim();
  if (fullText.length < 40) return null;
  const words = fullText.split(/(\s+)/);
  if (words.length < 6) return null;

  const measuredFull = measuredMetrics?.blockHeights?.[block.id];
  const hasMeasured =
    block.measuredHeightOverride !== undefined || (measuredFull !== undefined && measuredFull > 0);
  const fullHeight = hasMeasured
    ? getBlockHeight(block, isTwoColumn, fontSize, measuredMetrics)
    : undefined;
  const budget = hasMeasured ? Math.max(20, availableHeight - 8) : availableHeight;

  let bestIndex = -1;
  let acc = '';
  for (let w = 0; w < words.length; w++) {
    const candidate = acc + words[w];
    const trimmed = candidate.trim();
    let h: number;
    if (fullHeight !== undefined) {
      const ratio = trimmed.length / Math.max(1, fullText.length);
      h = marginPx + Math.max(0, fullHeight - marginPx) * ratio;
    } else {
      h = estimateBlockHeight(makeCandidate(trimmed), isTwoColumn, fontSize);
    }
    if (h <= budget) {
      acc = candidate;
      if (words[w].trim() !== '') bestIndex = w;
    } else {
      break;
    }
  }

  if (bestIndex < 0) return null;
  const firstText = words.slice(0, bestIndex + 1).join('').trim();
  const secondText = words.slice(bestIndex + 1).join('').trim();
  if (firstText.length < 20 || secondText.length < 15) return null;

  const parts = makePartBlocks(firstText, secondText);
  if (fullHeight !== undefined) {
    const ratio1 = firstText.length / Math.max(1, fullText.length);
    const ratio2 = secondText.length / Math.max(1, fullText.length);
    parts.part1.measuredHeightOverride = marginPx + Math.max(0, fullHeight - marginPx) * ratio1;
    parts.part2.measuredHeightOverride = marginPx + Math.max(0, fullHeight - marginPx) * ratio2;
  }
  return parts;
}

/** Splits a long box (callout or quote) into two parts. */
function trySplitBox(
  block: ParsedBlock,
  availableHeight: number,
  isTwoColumn: boolean,
  fontSize: string,
  measuredMetrics?: MeasuredLayoutMetrics
): { part1: ParsedBlock; part2: ParsedBlock } | null {
  if (block.type !== 'callout' && block.type !== 'quote') return null;
  const sourceId = block.sourceId || block.id;
  const make = (t: string): ParsedBlock => ({ ...block, rawText: t, sourceId });
  return trySplitTextBlock(
    block,
    block.rawText,
    (a, b) => ({
      part1: { ...make(a), id: `${block.id || 'box'}-a` },
      part2: { ...make(b), id: `${block.id || 'box'}-b` }
    }),
    make,
    availableHeight,
    isTwoColumn,
    fontSize,
    measuredMetrics,
    block.type === 'quote' ? 36 : 48
  );
}

/** Splits a long card (stat, step, formula) into two parts. */
function trySplitCard(
  block: ParsedBlock,
  availableHeight: number,
  isTwoColumn: boolean,
  fontSize: string,
  measuredMetrics?: MeasuredLayoutMetrics
): { part1: ParsedBlock; part2: ParsedBlock } | null {
  const sourceId = block.sourceId || block.id;
  if (block.type === 'stat-callout') {
    const text = block.statLabel || block.rawText || '';
    const make = (t: string): ParsedBlock => ({ ...block, statLabel: t, rawText: t, sourceId });
    return trySplitTextBlock(
      block,
      text,
      (a, b) => ({
        part1: { ...make(a), id: `${block.id || 'stat'}-a` },
        part2: { ...make(b), id: `${block.id || 'stat'}-b` }
      }),
      make,
      availableHeight,
      isTwoColumn,
      fontSize,
      measuredMetrics,
      68
    );
  }
  if (block.type === 'step-milestone') {
    const make = (t: string): ParsedBlock => ({ ...block, rawText: t, sourceId });
    return trySplitTextBlock(
      block,
      block.rawText,
      (a, b) => ({
        part1: { ...make(a), id: `${block.id || 'step'}-a` },
        part2: { ...make(b), id: `${block.id || 'step'}-b` }
      }),
      make,
      availableHeight,
      isTwoColumn,
      fontSize,
      measuredMetrics,
      48
    );
  }
  if (block.type === 'formula-card') {
    if (block.subtitle === 'compact') return null;
    if (!block.rawText || block.rawText === block.formulaNotation) return null;
    const make = (t: string): ParsedBlock => ({ ...block, rawText: t, sourceId });
    return trySplitTextBlock(
      block,
      block.rawText,
      (a, b) => ({
        part1: { ...make(a), id: `${block.id || 'formula'}-a` },
        part2: { ...make(b), id: `${block.id || 'formula'}-b` }
      }),
      make,
      availableHeight,
      isTwoColumn,
      fontSize,
      measuredMetrics,
      76
    );
  }
  return null;
}

/** Splits a long question into two parts: options or items continue on the next page. */
function trySplitQuestion(
  block: ParsedBlock,
  availableHeight: number,
  isTwoColumn: boolean,
  fontSize: string,
  measuredMetrics?: MeasuredLayoutMetrics
): { part1: ParsedBlock; part2: ParsedBlock } | null {
  const sourceId = block.sourceId || block.id;

  if (block.type === 'question-open') {
    const text = block.questionText || block.rawText || '';
    const make = (t: string): ParsedBlock => ({ ...block, questionText: t, rawText: t, sourceId });
    return trySplitTextBlock(
      block,
      text,
      (a, b) => ({
        // The answer hint stays with the start of the question, never on the continued part.
        part1: { ...make(a), id: `${block.id || 'open'}-a` },
        part2: {
          ...make(b),
          id: `${block.id || 'open'}-b`,
          questionNumber: `${block.questionNumber || 'Question'} (continued)`,
          hintOrAnswer: undefined
        }
      }),
      make,
      availableHeight,
      isTwoColumn,
      fontSize,
      measuredMetrics,
      46
    );
  }

  const hasMeasured =
    block.measuredHeightOverride !== undefined ||
    (measuredMetrics?.blockHeights?.[block.id] !== undefined && measuredMetrics.blockHeights[block.id] > 0);
  const fullHeight = hasMeasured
    ? getBlockHeight(block, isTwoColumn, fontSize, measuredMetrics)
    : undefined;
  const baseEstimate = estimateBlockHeight(block, isTwoColumn, fontSize);
  const scale = fullHeight !== undefined && baseEstimate > 0 ? fullHeight / baseEstimate : 1;
  const budget = Math.max(20, availableHeight - 8);

  if (block.type === 'question-mcq') {
    const options = block.options || [];
    if (options.length < 2) return null;
    let splitIndex = -1;
    for (let i = 1; i < options.length; i++) {
      const candidate: ParsedBlock = {
        ...block,
        options: options.slice(0, i),
        correctAnswer: undefined,
        explanation: undefined
      };
      const h = estimateBlockHeight(candidate, isTwoColumn, fontSize) * scale;
      if (h <= budget) splitIndex = i;
      else break;
    }
    if (splitIndex < 1 || splitIndex >= options.length) return null;
    return {
      part1: {
        ...block,
        id: `${block.id || 'mcq'}-a`,
        sourceId,
        options: options.slice(0, splitIndex),
        correctAnswer: undefined,
        explanation: undefined
      },
      part2: {
        ...block,
        id: `${block.id || 'mcq'}-b`,
        sourceId,
        questionText: '',
        rawText: '',
        questionNumber: `${block.questionNumber || 'MCQ'} (continued)`,
        options: options.slice(splitIndex)
      }
    };
  }

  if (block.type === 'question-matching') {
    const data = block.matchingData;
    if (!data) return null;
    const left = data.leftItems || [];
    const right = data.rightItems || [];
    if (left.length < 2 || right.length < 2) return null;
    const solutions = data.solutions || [];
    const solutionByLeft = new Map(solutions.map((s) => [s.leftId, s.rightId]));

    // Left items split in list order. The right items that pair with them (by the answer key)
    // move to the same page, so every pair stays whole. Without an answer key, keep column order.
    const partition = (count: number) => {
      const firstLeft = left.slice(0, count);
      const firstRightIds = new Set(
        firstLeft
          .map((item) => solutionByLeft.get(item.id))
          .filter((id): id is string => Boolean(id))
      );
      if (firstRightIds.size > 0) {
        return {
          firstLeft,
          restLeft: left.slice(count),
          firstRight: right.filter((item) => firstRightIds.has(item.id)),
          restRight: right.filter((item) => !firstRightIds.has(item.id))
        };
      }
      return {
        firstLeft,
        restLeft: left.slice(count),
        firstRight: right.slice(0, count),
        restRight: right.slice(count)
      };
    };

    let splitIndex = -1;
    for (let i = 1; i < left.length; i++) {
      const part = partition(i);
      const candidate: ParsedBlock = {
        ...block,
        matchingData: {
          ...data,
          leftItems: part.firstLeft,
          rightItems: part.firstRight,
          explanation: undefined
        }
      };
      const h = estimateBlockHeight(candidate, isTwoColumn, fontSize) * scale;
      if (h <= budget) splitIndex = i;
      else break;
    }
    if (splitIndex < 1) return null;
    const { firstLeft, restLeft, firstRight, restRight } = partition(splitIndex);
    const firstIds = new Set(firstLeft.map((item) => item.id));
    return {
      part1: {
        ...block,
        id: `${block.id || 'match'}-a`,
        sourceId,
        matchingData: {
          ...data,
          leftItems: firstLeft,
          rightItems: firstRight,
          solutions: solutions.filter((s) => firstIds.has(s.leftId)),
          explanation: undefined
        }
      },
      part2: {
        ...block,
        id: `${block.id || 'match'}-b`,
        sourceId,
        matchingData: {
          ...data,
          title: data.title ? `${data.title} (continued)` : undefined,
          instruction: undefined,
          leftItems: restLeft,
          rightItems: restRight,
          solutions: solutions.filter((s) => !firstIds.has(s.leftId))
        }
      }
    };
  }

  return null;
}

/** Splits a long table across pages and repeats the header row on the next page. */
function trySplitTable(
  block: ParsedBlock,
  availableHeight: number,
  isTwoColumn: boolean,
  fontSize: string,
  measuredMetrics?: MeasuredLayoutMetrics
): { part1: ParsedBlock; part2: ParsedBlock } | null {
  const data = block.tableData;
  const rows = data?.rows || [];
  if (!data || rows.length < 2) return null;

  const hasMeasured =
    block.measuredHeightOverride !== undefined ||
    (measuredMetrics?.blockHeights?.[block.id] !== undefined && measuredMetrics.blockHeights[block.id] > 0);
  const fullHeight = hasMeasured
    ? getBlockHeight(block, isTwoColumn, fontSize, measuredMetrics)
    : undefined;
  const baseEstimate = estimateBlockHeight(block, isTwoColumn, fontSize);
  const scale = fullHeight !== undefined && baseEstimate > 0 ? fullHeight / baseEstimate : 1;
  const budget = Math.max(20, availableHeight - 8);

  let splitIndex = -1;
  for (let i = 1; i < rows.length; i++) {
    const candidate: ParsedBlock = {
      ...block,
      tableData: { ...data, rows: rows.slice(0, i) }
    };
    const h = estimateBlockHeight(candidate, isTwoColumn, fontSize) * scale;
    if (h <= budget) splitIndex = i;
    else break;
  }
  if (splitIndex < 1 || splitIndex >= rows.length) return null;

  const sourceId = block.sourceId || block.id;
  const caption = data.caption || block.title;
  return {
    part1: {
      ...block,
      id: `${block.id || 'table'}-a`,
      sourceId,
      tableData: { ...data, rows: rows.slice(0, splitIndex) }
    },
    part2: {
      ...block,
      id: `${block.id || 'table'}-b`,
      sourceId,
      title: block.title ? `${block.title} (continued)` : block.title,
      tableData: {
        ...data,
        caption: caption ? `${caption.replace(/\s*\(continued\)$/i, '')} (continued)` : caption,
        rows: rows.slice(splitIndex)
      }
    }
  };
}

/** Uses the layout rules the user set in the Page tab to split one block that does not fit. */
function splitBlockOnce(
  block: ParsedBlock,
  availableHeight: number,
  isTwoColumn: boolean,
  fontSize: string,
  measuredMetrics: MeasuredLayoutMetrics | undefined,
  layoutSettings: LayoutSettings
): { part1: ParsedBlock; part2: ParsedBlock } | null {
  if (
    (block.type === 'references' || block.type === 'toc') &&
    layoutSettings.splitLists &&
    availableHeight >= 36
  ) {
    return trySplitReferences(block, availableHeight, isTwoColumn, fontSize, measuredMetrics);
  }
  if (block.type === 'hierarchy-tree' && layoutSettings.splitTrees && availableHeight >= 90) {
    return trySplitHierarchyTree(block, availableHeight, isTwoColumn, fontSize);
  }
  if (
    (block.type === 'list-unordered' || block.type === 'list-ordered') &&
    layoutSettings.splitLists &&
    availableHeight >= 36
  ) {
    return trySplitList(block, availableHeight, isTwoColumn, fontSize, measuredMetrics);
  }
  if (
    (block.type === 'paragraph' || block.type === 'lead-paragraph') &&
    layoutSettings.splitParagraphs &&
    availableHeight >= 32
  ) {
    return trySplitParagraph(block, availableHeight, isTwoColumn, fontSize, measuredMetrics, layoutSettings.avoidWidows);
  }
  if (availableHeight < 80) return null;
  if ((block.type === 'callout' || block.type === 'quote') && layoutSettings.splitBoxes) {
    return trySplitBox(block, availableHeight, isTwoColumn, fontSize, measuredMetrics);
  }
  if (block.type === 'table' && layoutSettings.splitTables) {
    return trySplitTable(block, availableHeight, isTwoColumn, fontSize, measuredMetrics);
  }
  if (
    (block.type === 'question-mcq' || block.type === 'question-open' || block.type === 'question-matching') &&
    layoutSettings.splitQuestions
  ) {
    return trySplitQuestion(block, availableHeight, isTwoColumn, fontSize, measuredMetrics);
  }
  if (
    (block.type === 'stat-callout' || block.type === 'step-milestone' || block.type === 'formula-card') &&
    layoutSettings.splitCards
  ) {
    return trySplitCard(block, availableHeight, isTwoColumn, fontSize, measuredMetrics);
  }
  return null;
}

/** Wraps splitBlockOnce: the continued part never starts a new page by itself (it already does). */
function trySplitForPage(
  block: ParsedBlock,
  availableHeight: number,
  isTwoColumn: boolean,
  fontSize: string,
  measuredMetrics: MeasuredLayoutMetrics | undefined,
  layoutSettings: LayoutSettings
): { part1: ParsedBlock; part2: ParsedBlock } | null {
  const split = splitBlockOnce(
    block,
    availableHeight,
    isTwoColumn,
    fontSize,
    measuredMetrics,
    layoutSettings
  );
  if (!split) return null;
  return {
    part1: split.part1,
    part2: { ...split.part2, pageBreakBefore: undefined }
  };
}

function finalizePageBlocks(pageBlocks: ParsedBlock[]): ParsedBlock[] {
  const result = [...pageBlocks];
  while (result.length > 0 && result[result.length - 1].type === 'divider') {
    result.pop();
  }
  return result;
}

/**
 * Strictly sequential linear paginator.
 * Preserves 100% of the input text order, words, and structure without reordering or dropping content.
 */
/** Roman number for 1..3999, lower case (i, ii, iii, iv, ...). */
export function toRoman(value: number): string {
  let n = Math.max(1, Math.min(3999, Math.floor(value || 1)));
  const table: Array<[number, string]> = [
    [1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'],
    [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']
  ];
  let out = '';
  for (const [num, sym] of table) {
    while (n >= num) {
      out += sym;
      n -= num;
    }
  }
  return out;
}

function isFrontMatterPage(page: PageData): boolean {
  if (page.isBlank || page.blocks.length === 0) return false;
  return page.blocks.every((b) => b.type === 'title-page' || b.type === 'toc');
}

/**
 * Front matter pages (title page, table of contents) get i, ii, iii.
 * The chapter body starts again at 1. Blank pages stay unnumbered.
 */
export function labelFrontMatterPages(pages: PageData[]): PageData[] {
  let frontCount = 0;
  let bodyCount = 0;
  let inFront = true;
  return pages.map((page) => {
    if (inFront && (isFrontMatterPage(page) || page.isBlank)) {
      if (page.isBlank) return { ...page, pageLabel: '' };
      frontCount += 1;
      return { ...page, isFrontMatter: true, pageLabel: toRoman(frontCount) };
    }
    inFront = false;
    if (page.isBlank) return { ...page, pageLabel: '' };
    bodyCount += 1;
    return { ...page, pageLabel: String(bodyCount) };
  });
}

export function paginateBlocks(
  blocks: ParsedBlock[],
  config: TextbookConfig,
  hasSubtitle: boolean,
  hasEpigraph: boolean,
  measuredMetrics?: MeasuredLayoutMetrics,
  /** First page number of this chapter in the book (1 for a chapter on its own). */
  startPageNumber: number = 1,
  /** Preview: add a blank page before the chapter without changing its page numbers. */
  prependBlankPage: boolean = false
): PageData[] {
  // Filter out any ghost/empty blocks that have zero printable content
  const validBlocks = blocks.filter((b) => {
    if (!b) return false;
    if (b.type === 'paragraph' || b.type === 'lead-paragraph' || b.type === 'quote') {
      return Boolean((b.rawText || '').trim()) || Boolean(b.keepEmpty);
    }
    if (b.type === 'heading-1' || b.type === 'heading-2' || b.type === 'heading-3') {
      return Boolean((b.rawText || '').trim()) || Boolean(b.keepEmpty);
    }
    if (b.type === 'callout') {
      return Boolean((b.rawText || '').trim() || (b.title || '').trim());
    }
    if (b.type === 'list-unordered' || b.type === 'list-ordered') {
      const items = b.nestedListItems || b.items;
      return items && items.length > 0;
    }
    if (b.type === 'references' || b.type === 'toc') {
      return Boolean(b.items && b.items.length > 0);
    }
    return true;
  });

  const firstPage = Number.isFinite(startPageNumber) ? Math.max(1, Math.floor(startPageNumber)) : 1;

  if (validBlocks.length === 0) {
    return [{ pageNumber: firstPage, isFirstPage: true, blocks: [] }];
  }

  const isTwoColumn = config.columnLayout === 'two-column';
  const dimensions = getPageDimensionsPx(config.pageFormat, config.pageOrientation);
  const totalSheetHeight = dimensions.height;
  const margins = resolvePageMarginsPx(config);

  // Real publication inner height: token page margins minus running header & footer.
  // A fixed bar height from the Header tab also counts in this fallback estimate.
  const headerHeightSetting = config.styleOverrides?.header?.height;
  const footerHeightSetting = config.styleOverrides?.footer?.height;
  const headerOverhead = config.enableRunningHeader
    ? Math.max(42, typeof headerHeightSetting === 'number' ? headerHeightSetting : 0)
    : 0;
  const footerOverhead = config.enableRunningFooter
    ? Math.max(28, typeof footerHeightSetting === 'number' ? footerHeightSetting : 0)
    : 0;
  const verticalPadding = margins.top + margins.bottom;
  const fallbackInnerHeight = Math.max(
    320,
    totalSheetHeight - verticalPadding - headerOverhead - footerOverhead
  );
  const trueInnerHeight =
    measuredMetrics?.innerPageHeight && measuredMetrics.innerPageHeight > 200
      ? measuredMetrics.innerPageHeight
      : fallbackInnerHeight;

  // First page chapter opener calculation (badge, h1 title, subtitle, divider, epigraph):
  let fallbackHeaderHeight = 135;
  if (hasSubtitle) fallbackHeaderHeight += 36;
  if (hasEpigraph) fallbackHeaderHeight += 120;

  const page1HeaderHeight =
    measuredMetrics?.headerHeight !== undefined
      ? measuredMetrics.headerHeight
      : fallbackHeaderHeight;

  const page1UsableHeight = Math.max(240, trueInnerHeight - page1HeaderHeight);

  // Page fill comes from the user's Page tab setting (default 85%), so the
  // bottom breathing space is under the user's control.
  const layoutSettings = resolveLayoutSettings(config);
  const fillRatio = Math.min(1, Math.max(0.6, layoutSettings.pageFillPercent / 100));
  const singleColumnFillRatio = fillRatio;
  const twoColumnFillRatio = 1.66 * (fillRatio / 0.85);
  const page1Capacity = isTwoColumn
    ? page1UsableHeight * twoColumnFillRatio
    : page1UsableHeight * singleColumnFillRatio;
  const subsequentCapacity = isTwoColumn
    ? trueInnerHeight * twoColumnFillRatio
    : trueInnerHeight * singleColumnFillRatio;

  const pages: PageData[] = [];
  // A chapter must start on a right-hand (odd) page. If the book reaches this
  // chapter on an even page, add a blank page first.
  if (prependBlankPage || (config.chapterStartsRecto && firstPage % 2 === 0)) {
    const blankNumber = prependBlankPage && firstPage % 2 === 1 ? 0 : firstPage;
    pages.push({ pageNumber: blankNumber, isFirstPage: false, isBlank: true, blocks: [] });
  }
  let currentPageBlocks: ParsedBlock[] = [];
  let currentUsedHeight = 0;
  let isFirst = true;
  let currentCapacity = page1Capacity;

  const pushPage = () => {
    const overflow = Math.round(currentUsedHeight - currentCapacity);
    pages.push({
      pageNumber: firstPage + pages.length,
      isFirstPage: isFirst,
      blocks: finalizePageBlocks(currentPageBlocks),
      ...(overflow > 1 ? { overflowPx: overflow } : {})
    });
  };

  // Queue maintains 100% strict linear sequential order of input blocks
  const blockQueue = [...validBlocks];

  while (blockQueue.length > 0) {
    const block = blockQueue.shift()!;

    // Never place a decorative divider at the very top of a page
    if (currentPageBlocks.length === 0 && block.type === 'divider') {
      continue;
    }

    // The title page and the closing page take one sheet each, with no running bars.
    // They do not count as the chapter opener, so the first chapter page keeps its header.
    if (block.type === 'title-page' || block.type === 'back-page') {
      if (currentPageBlocks.length > 0) {
        pushPage();
        currentPageBlocks = [];
        currentUsedHeight = 0;
        isFirst = false;
        currentCapacity = subsequentCapacity;
      }
      pages.push({ pageNumber: firstPage + pages.length, isFirstPage: false, blocks: [block] });
      continue;
    }

    // A manual "Page break before this block" starts a new page right here.
    // The preview shows this new page directly, and the export copies the same pages.
    if (block.pageBreakBefore && currentPageBlocks.length > 0) {
      pushPage();
      currentPageBlocks = [];
      currentUsedHeight = 0;
      isFirst = false;
      currentCapacity = subsequentCapacity;
    }

    const blockHeight = getBlockHeight(block, isTwoColumn, config.fontSize, measuredMetrics);
    const capacity = isFirst ? page1Capacity : subsequentCapacity;
    const remainingCapacity = capacity - currentUsedHeight;

    const isHeading =
      block.type === 'heading-1' ||
      block.type === 'heading-2' ||
      block.type === 'heading-3';
    const keepWithNext = block.keepWithNext === true;
    const shouldKeepWithNext =
      keepWithNext || (isHeading && layoutSettings.keepHeadingsWithNext);

    // Lookahead check: keep a heading (or a block marked "Keep with next") with the block that follows it
    const minFollowUpHeight = shouldKeepWithNext
      ? getMinFollowUpHeight(blockQueue, capacity, isTwoColumn, config.fontSize, measuredMetrics)
      : 0;
    const isOrphanHeading =
      shouldKeepWithNext &&
      currentPageBlocks.length > 0 &&
      currentUsedHeight + blockHeight + minFollowUpHeight > capacity;

    const wouldExceed = currentUsedHeight + blockHeight > capacity;

    if (currentPageBlocks.length > 0 && (wouldExceed || isOrphanHeading)) {
      // Try the split rules from the Page tab (trees, lists, paragraphs, boxes, tables, questions, cards)
      if (!isOrphanHeading) {
        const split = trySplitForPage(
          block,
          remainingCapacity,
          isTwoColumn,
          config.fontSize,
          measuredMetrics,
          layoutSettings
        );
        if (split) {
          currentPageBlocks.push(split.part1);
          pushPage();

          currentPageBlocks = [];
          currentUsedHeight = 0;
          isFirst = false;
          currentCapacity = subsequentCapacity;

          blockQueue.unshift(split.part2);
          continue;
        }
      }

      // Finish current page (stripping any trailing divider) and move current block to next page
      pushPage();

      currentPageBlocks = [];
      currentUsedHeight = 0;
      isFirst = false;
      currentCapacity = subsequentCapacity;

      blockQueue.unshift(block);
    } else if (currentPageBlocks.length === 0 && wouldExceed) {
      // A block taller than a full page: use the split rules, or place it as it is
      const split = trySplitForPage(
        block,
        capacity,
        isTwoColumn,
        config.fontSize,
        measuredMetrics,
        layoutSettings
      );
      if (split) {
        currentPageBlocks.push(split.part1);
        pushPage();
        currentPageBlocks = [];
        currentUsedHeight = 0;
        isFirst = false;
        currentCapacity = subsequentCapacity;
        blockQueue.unshift(split.part2);
      } else {
        currentPageBlocks.push(block);
        currentUsedHeight += blockHeight;
      }
    } else {
      currentPageBlocks.push(block);
      currentUsedHeight += blockHeight;
    }
  }

  if (currentPageBlocks.length > 0 || pages.length === 0) {
    pushPage();
  }

  // Filter out any completely empty pages that have no readable content
  const cleanedPages = pages.filter((p, idx) => {
    if (idx === 0) return true;
    return p.blocks.length > 0 && p.blocks.some((b) => b.type !== 'divider');
  });

  // Re-number remaining pages sequentially from the chapter's first page.
  // A preview blank page stays unnumbered so the chapter numbers match the export.
  const numbered = cleanedPages.map((p, i) => {
    if (prependBlankPage && p.isBlank) {
      return { ...p, pageNumber: 0, isFirstPage: false };
    }
    return {
      ...p,
      pageNumber: prependBlankPage ? firstPage + i - 1 : firstPage + i,
      isFirstPage: i === 0
    };
  });
  return config.frontMatterRoman ? labelFrontMatterPages(numbered) : numbered;
}

