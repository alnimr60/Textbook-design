import {
  ParsedBlock,
  BlockType,
  CalloutType,
  ChapterMetadata,
  TableData,
  MatchingData,
  MatchingItem,
  MatchingSolution,
  NestedListItem,
  HierarchyTreeNode,
  HierarchyTreeData,
  FlowChartNode,
  FlowChartData
} from '../types';
import { sanitizeInlineText, isTrailingAiOfferLine } from './textSanitize';
import { stripMathDelimiters } from './mathNotation';
import { assignOverrideKeys } from './blockKeys';
import {
  lineLooksLikeAnyCalloutLabel,
  matchCalloutLine,
  ResolvedCalloutConfig,
  resolveCalloutConfig
} from './calloutRules';
import {
  extractSmartTitle,
  toAcademicTitleCase,
  isConversationalOrMetaLine,
  cleanSourceFilename,
  hasLeadingNumbering,
  isChapterBadgeOnly
} from './smartTitleExtractor';

export { extractSmartTitle, toAcademicTitleCase, isConversationalOrMetaLine, cleanSourceFilename };

function cleanHeadingText(text: string): string {
  return toAcademicTitleCase(text);
}

function isPotentialSubtitle(line: string): boolean {
  const t = line.trim();
  if (!t || t.length > 110 || t.length < 3) return false;
  if (isConversationalOrMetaLine(t) || isChapterBadgeOnly(t) || hasLeadingNumbering(t)) return false;
  if (/^(?:Part|Section|Module|Lesson|Chapter)\s+\d+(?:\s*(?:of|\/)\s*\d+)?\s+completed\.?$/i.test(t)) return false;
  if (/^(?:Progress|Next)\s*[:\-–]/i.test(t)) return false;
  if (t.startsWith('>') || t.startsWith('#') || t.startsWith('-') || t.startsWith('*') || t.startsWith('|')) return false;
  if (isCalloutHeader(t) || t.startsWith('MCQ') || t.startsWith('STAT:') || t.startsWith('STEP:') || t.startsWith('TABLE')) return false;
  // If line ends with a period or has multiple sentences, it is a content paragraph, not a subtitle
  if (t.endsWith('.') || /[.!?]\s+[A-Z]/.test(t)) return false;
  const wordCount = t.split(/\s+/).length;
  if (wordCount > 14) return false;
  return true;
}

function isPotentialTitleLine(line: string): boolean {
  const t = line.trim();
  if (!t || t.length > 110 || t.length < 3) return false;
  if (isConversationalOrMetaLine(t)) return false;
  if (t.startsWith('>') || t.startsWith('-') || t.startsWith('*') || t.startsWith('|') || t.startsWith('+') || t.startsWith('`')) return false;
  if (isCalloutHeader(t) || t.startsWith('STAT:') || t.startsWith('STEP:') || t.startsWith('MCQ') || t.startsWith('MATCHING:') || t.startsWith('TABLE')) return false;
  const wordCount = t.split(/\s+/).length;
  if (wordCount > 12 && t.endsWith('.')) return false;
  return true;
}

export interface ParseResult {
  metadata: ChapterMetadata;
  blocks: ParsedBlock[];
}

export interface ParseOptions {
  /** Label rules for callouts; defaults to general labels with unknown-label boxing on. */
  callouts?: ResolvedCalloutConfig;
}

let activeCalloutConfig: ResolvedCalloutConfig = resolveCalloutConfig(undefined);

function tokenizeFlattenedBoxFlowchart(line: string): string[] | null {
  const tokenRegex =
    /([┌├└][─┬┼┴═]+[┐┤┘]|(?:\+[=\-:]{2,})+\+|│[^│┌┐└┘├┤┬┴┼▼▲↓↑▽△\n]*│|[▼▲↓↑▽△](?:\s+[▼▲↓↑▽△])*|│)/g;

  const tokens: { kind: 'top' | 'mid' | 'bot' | 'arrow' | 'cell' | 'stem'; text: string }[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(line)) !== null) {
    const gap = line.slice(lastIndex, match.index).trim();
    if (gap) {
      // Unrecognized free text between box structures -> don't force flowchart tokenization
      return null;
    }
    const rawTok = match[1].trim();
    if (/^[┌├└][─┬┼┴═]+[┐┤┘]$/.test(rawTok)) {
      if (rawTok.startsWith('┌')) tokens.push({ kind: 'top', text: rawTok });
      else if (rawTok.startsWith('└')) tokens.push({ kind: 'bot', text: rawTok });
      else tokens.push({ kind: 'mid', text: rawTok });
    } else if (/^(?:\+[=\-:]{2,})+\+$/.test(rawTok)) {
      tokens.push({ kind: 'mid', text: rawTok });
    } else if (/^[▼▲↓↑▽△\s]+$/.test(rawTok)) {
      tokens.push({ kind: 'arrow', text: rawTok });
    } else if (rawTok === '│') {
      tokens.push({ kind: 'stem', text: '│' });
    } else if (rawTok.startsWith('│') && rawTok.endsWith('│')) {
      tokens.push({ kind: 'cell', text: rawTok });
    }
    lastIndex = tokenRegex.lastIndex;
  }

  if (line.slice(lastIndex).trim() || tokens.length < 3) {
    return null;
  }

  const linesOut: string[] = [];
  let activeBoxCount = 1;
  let idx = 0;

  while (idx < tokens.length) {
    const tok = tokens[idx];

    if (tok.kind === 'top') {
      const run: string[] = [];
      while (idx < tokens.length && tokens[idx].kind === 'top') {
        run.push(tokens[idx].text);
        idx++;
      }
      activeBoxCount = run.length;
      linesOut.push(run.join(' '));
      continue;
    }

    if (tok.kind === 'bot') {
      const run: string[] = [];
      while (idx < tokens.length && tokens[idx].kind === 'bot') {
        run.push(tokens[idx].text);
        idx++;
      }
      activeBoxCount = 0;
      linesOut.push(run.join(' '));
      continue;
    }

    if (tok.kind === 'mid') {
      const run: string[] = [];
      while (idx < tokens.length && tokens[idx].kind === 'mid') {
        run.push(tokens[idx].text);
        idx++;
      }
      linesOut.push(run.join(' '));
      continue;
    }

    if (tok.kind === 'cell') {
      const groupSize = Math.max(1, activeBoxCount);
      const cellRun: string[] = [];
      while (idx < tokens.length && tokens[idx].kind === 'cell') {
        cellRun.push(tokens[idx].text);
        idx++;
      }
      for (let c = 0; c < cellRun.length; c += groupSize) {
        linesOut.push(cellRun.slice(c, c + groupSize).join(' '));
      }
      continue;
    }

    if (tok.kind === 'stem') {
      const stemRun: string[] = [];
      while (idx < tokens.length && tokens[idx].kind === 'stem') {
        stemRun.push(tokens[idx].text);
        idx++;
      }
      linesOut.push(stemRun.join(' '));
      continue;
    }

    linesOut.push(tok.text);
    idx++;
  }

  return linesOut;
}

function expandFlattenedUnboxedFlowchart(line: string): string[] | null {
  const trimmed = (line || '').trim();
  if (!trimmed) return null;

  // Must contain a downward/upward horizontal fork bar (e.g. ┌───┴───┐ or ┌───┬───┐) and NOT be an ASCII +---+ or mid-border ├───┤ table
  const hasForkBar = /┌[─═]*[┴┼][─═]*┐/.test(trimmed) || (/┌[─═]*┬[─═]*┐/.test(trimmed) && /[▼▲↓↑▽△]/.test(trimmed));
  const hasMidTableBorder = /├[─┬┼┴═]+┤/.test(trimmed);
  if (!hasForkBar || hasMidTableBorder) {
    return null;
  }

  // Split cleanly around fork bars, standalone vertical stems (│ or │ │), and triangle/arrow rows (▼ or ▼ ▼)
  const expanded = trimmed
    .replace(
      /([┌├└][─┬┼┴═]{2,}[┐┤┘]|(?:^|\s)│(?:\s+│)*(?=\s|$)|(?:^|\s)[▼▲↓↑▽△](?:\s+[▼▲↓↑▽△])*(?=\s|$))/g,
      '\n$1\n'
    )
    .split('\n')
    .map((part) => part.trim())
    .filter(Boolean);

  return expanded.length >= 3 ? expanded : null;
}

function expandInlineBoxTables(rawText: string): string {
  const normalized = (rawText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  return normalized
    .split('\n')
    .map((line) => {
      const trimmed = line.trim();
      const hasBoxBorder =
        /(?:\+[=\-:]{3,})+\+/.test(trimmed) ||
        /[┌├└][─┬┼┴═]{2,}[┐┤┘]/.test(trimmed);
      const isPureBorder =
        /^(?:(?:\+[=\-:]{2,})+\+|[┌├└][─┬┼┴═]{2,}[┐┤┘])(?:\s+(?:(?:\+[=\-:]{2,})+\+|[┌├└][─┬┼┴═]{2,}[┐┤┘]))*$/.test(
          trimmed
        );

      if (!hasBoxBorder || isPureBorder) {
        return line;
      }

      // Check if this single line is a flattened boxed flowchart (e.g. root box -> connectors -> multi-box row)
      const isBoxFlowchartLine =
        /[▼▲↓↑▽△]/.test(trimmed) ||
        /└[^└┘\n]*┬[^└┘\n]*┘/.test(trimmed) ||
        /[┌└][─┬┼┴═]{2,}[┐┘]\s+[┌└][─┬┼┴═]{2,}[┐┘]/.test(trimmed);

      if (isBoxFlowchartLine) {
        const expandedFlowLines = tokenizeFlattenedBoxFlowchart(trimmed);
        if (expandedFlowLines && expandedFlowLines.length >= 3) {
          return expandedFlowLines.join('\n');
        }
      }

      // Check if this single line is a flattened unboxed decision flowchart (e.g. Root │ ┌───┴───┐ ...)
      const expandedUnboxedFlow = expandFlattenedUnboxedFlowchart(trimmed);
      if (expandedUnboxedFlow) {
        return expandedUnboxedFlow.join('\n');
      }

      // Break flattened single-line ASCII/Unicode box tables into clean multi-line box rows
      return line
        .replace(/(?:\+[=\-:]{3,})+\+/g, '\n$&\n')
        .replace(/[┌├└][─┬┼┴═]{2,}[┐┤┘]/g, '\n$&\n')
        .replace(/(\|)\s+(\|)/g, '$1\n$2')
        .replace(/(│)\s+(│)/g, '$1\n$2')
        .split('\n')
        .map((part) => part.trim())
        .filter(Boolean)
        .join('\n');
    })
    .join('\n');
}

function isStandaloneDocumentTitleLine(lines: string[], index: number): boolean {
  const t = (lines[index] || '').trim();
  if (!t || t.length < 4 || t.length > 140) return false;
  if (isConversationalOrMetaLine(t) || isChapterBadgeOnly(t) || hasLeadingNumbering(t)) return false;
  if (isHeadingLine(t) || isSpecialBlockBoundary(t)) return false;
  if (t.endsWith('.') || t.endsWith('?') || /[.!?]\s+[A-Z]/.test(t)) return false;

  // Check next non-empty line: a standalone document title is typically separated by a blank line
  // or immediately followed by a section heading (e.g. Part 1: ...) or question block
  const hasFollowingBlank = index + 1 < lines.length && lines[index + 1].trim() === '';
  let nextIdx = index + 1;
  while (nextIdx < lines.length && (lines[nextIdx].trim() === '' || isConversationalOrMetaLine(lines[nextIdx]))) {
    nextIdx++;
  }
  if (nextIdx >= lines.length) return false;
  const nextLine = lines[nextIdx].trim();
  if (matchOptionLine(nextLine) || matchAnswerLine(nextLine) || matchExplanationLine(nextLine)) return false;
  return hasFollowingBlank || isHeadingLine(nextLine) || matchQuestionHeader(nextLine) !== null;
}

function isUiIconTokenLine(line: string): boolean {
  const cleaned = (line || '').trim().replace(/\\_/g, '_').toLowerCase();
  return /^(?:cards_star|stacked_bar_chart|flowchart|tablet|quiz|auto_awesome|style|menu_book|article|mindmap|slideshow|psychology|school|fact_check|smart_toy|thumb_up|thumb_down|content_copy|volume_up|share|more_vert|bookmark_border)$/.test(
    cleaned
  );
}

function isRecommendedPromoLine(line: string): boolean {
  const t = (line || '').trim();
  return /^Recommended\s*[·•\-–|]\s*(?:Flashcards?|Infographic|Mind\s*Map|Slide\s*Deck|Quiz|Audio\s*Overview|Study\s*Guide|Video|Briefing\s*Doc|Timeline|Report)\b/i.test(
    t
  );
}

function isPastedQuizChromeLine(line: string): boolean {
  const t = (line || '').trim();
  if (!t) return false;
  const plain = t.replace(/\*\*/g, '').replace(/__/g, '').trim();
  return /^(?:\d+\s*\/\s*\d+\s+answered|Submit\s+answers|Retry|Check\s+answers|Score:\s*\d+\s*\/\s*\d+|\d+(?:\s+[a-z]+){0,2}\s+MCQs?|(?:Part|Section|Module|Lesson|Chapter)\s+\d+(?:\s*(?:of|\/)\s*\d+)?\s+completed\.?|(?:Progress\s*[:\-–]\s*)?\d+\s*\/\s*\d+\s+parts?\s+completed\.?)$/i.test(
    plain
  );
}

function isPastedChatImageLinkLine(line: string): boolean {
  const t = (line || '').trim();
  if (!t) return false;
  if (/^\[[^\]\n]+\]\(https?:\/\/images\.openai\.com\/static-rsc-\d+\/[^)]+\)$/i.test(t)) {
    return true;
  }
  if (/^\[[a-z0-9.-]+\.[a-z]{2,}\]\(https?:\/\/[^)]*utm_source=chatgpt\.com[^)]*\)$/i.test(t)) {
    return true;
  }
  return false;
}

function trySkipPastedUiWidget(
  lines: string[],
  startIndex: number
): { nextIndex: number; removedText: string; kind: 'promo' | 'icon' | 'quiz-ui' | 'image-link' } | null {
  const trimmed = (lines[startIndex] || '').trim();
  if (isPastedQuizChromeLine(trimmed)) {
    return {
      nextIndex: startIndex + 1,
      removedText: trimmed.replace(/\*\*/g, ''),
      kind: 'quiz-ui'
    };
  }
  if (isPastedChatImageLinkLine(trimmed)) {
    const labelMatch = trimmed.match(/^\[([^\]]+)\]/);
    return {
      nextIndex: startIndex + 1,
      removedText: labelMatch ? `[${labelMatch[1]}](...)` : trimmed,
      kind: 'image-link'
    };
  }

  const startsWithIcon = isUiIconTokenLine(trimmed);
  const startsWithRec = isRecommendedPromoLine(trimmed);

  if (!startsWithIcon && !startsWithRec) {
    return null;
  }

  const removedParts: string[] = [trimmed.replace(/\\_/g, '_')];
  let idx = startIndex + 1;
  while (idx < lines.length && lines[idx].trim() === '') {
    idx++;
  }

  // If line was an icon token followed by "Recommended · <Format>", consume the promo block too
  let sawRecommended = startsWithRec;
  if (startsWithIcon && idx < lines.length && isRecommendedPromoLine(lines[idx].trim())) {
    sawRecommended = true;
    removedParts.push(lines[idx].trim());
    idx++;
    while (idx < lines.length && lines[idx].trim() === '') {
      idx++;
    }
  }

  if (sawRecommended) {
    // Consume promo card heading (e.g. "### ... Flashcards / Infographic / Mind Map / Slide Deck")
    if (
      idx < lines.length &&
      /^#{1,4}\s+.*(?:Flashcards?|Infographic|Mind\s*Map|Slide\s*Deck|Study\s*Guide|Audio\s*Overview)\b/i.test(
        lines[idx].trim()
      )
    ) {
      removedParts.push(lines[idx].trim().replace(/^#{1,4}\s+/, ''));
      idx++;
      while (idx < lines.length && lines[idx].trim() === '') {
        idx++;
      }
      // Consume 1-line promo description immediately below the promo heading
      if (
        idx < lines.length &&
        !isHeadingLine(lines[idx].trim()) &&
        !isSpecialBlockBoundary(lines[idx].trim()) &&
        /\b(?:flashcard\s+deck|visual\s+chart|branching\s+diagram|slide\s+presentation|interactive\s+deck|study\s+guide|audio\s+overview)\b/i.test(
          lines[idx].trim()
        )
      ) {
        removedParts.push(lines[idx].trim());
        idx++;
      }
    }
    return {
      nextIndex: idx,
      removedText: removedParts.join(' · '),
      kind: 'promo'
    };
  }

  // Standalone UI icon token (e.g. "quiz" at bottom, or "cards\_star" without promo card)
  return {
    nextIndex: startIndex + 1,
    removedText: trimmed.replace(/\\_/g, '_'),
    kind: 'icon'
  };
}

export function parseTextbookChapter(rawText: string, options?: ParseOptions): ParseResult {
  // Callout rules are fixed for the whole synchronous parse. Helpers below read this.
  activeCalloutConfig = options?.callouts ?? resolveCalloutConfig(undefined);
  // The parser is always text-preserving: it may classify blocks, never rewrite user wording.
  const isVerbatim = true;
  // Kept as a no-op hook for the many legacy classification sites; no adaptation report is exposed.
  const recordAdaptation = (..._args: unknown[]) => {};

  // Normalize line endings and expand flattened ASCII/Unicode box tables before parsing
  const normalizedText = expandInlineBoxTables(rawText);
  const lines = normalizedText.split('\n');
  let lineIndex = 0;

  const formatHeading = (text: string): string => text.trim();

  // Run Smart Title Extractor across natural language content
  const smart = extractSmartTitle(normalizedText);

  const isQuestionBank =
    /\b(?:Question\s+\d+|MCQ|Question\s+Bank|Answer\s+Key)\b/i.test(normalizedText);

  // "TOPIC" is only a generic heuristic label; in verbatim mode prefer a neutral chapter badge.
  let chapterNumber =
    (smart.badge && smart.badge !== 'TOPIC' ? smart.badge : '') ||
    (isQuestionBank ? 'QUESTION BANK' : 'CHAPTER 1');
  // In verbatim mode the chapter title/subtitle are only taken from explicit markup,
  // a "CHAPTER N" opener, or the literal first line — never title-cased by heuristics.
  let chapterTitle = 'Untitled Chapter';
  let chapterSubtitle = '';
  const blocks: ParsedBlock[] = [];

  // In Smart Adapted mode, skip leading conversational AI preamble / meta chatter
  while (
    lineIndex < lines.length &&
    (lines[lineIndex].trim() === '' || (!isVerbatim && isConversationalOrMetaLine(lines[lineIndex])))
  ) {
    if (!isVerbatim && isConversationalOrMetaLine(lines[lineIndex])) {
      recordAdaptation('cleanup', 'Removed AI preamble / meta line', lines[lineIndex].trim(), '(Removed from lesson)');
    }
    lineIndex++;
  }

  // If the top line was an explicit structural header (e.g. "# Title", "CHAPTER 7: Title", or standalone document title), consume it into the Chapter Opener
  if (lineIndex < lines.length) {
    const rawFirst = lines[lineIndex].trim();
    const explicitPrefixMatch = rawFirst.match(/^(?:#+\s*)?(?:\*\*|__|\*)?\s*(CHAPTER|LECTURE|TOPIC|LESSON|MODULE|UNIT|WEEK|SESSION|CLASS|PAPER|GUIDE|SUBJECT|COURSE|TITLE|PART|SECTION)\s*(\d+(?:\.\d+)*|[IVXLC]+)?(?:\s+of\s+\d+|\/\d+)?(?:\s*[:\-–|—]\s*(.*))?(?:\*\*|__|\*)?$/i);
    const explicitHeadingMatch = rawFirst.match(/^(#{1,4})\s+(.*?)$/);

    const normHdrKey = (s: string) =>
      cleanHeadingText(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const normTitleKey = chapterTitle.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

    if (explicitPrefixMatch && !hasLeadingNumbering(rawFirst)) {
      const rawPrefixTitle = (explicitPrefixMatch[3] || '').replace(/(?:\*\*|__|\*)$/, '').trim();
      if (isVerbatim && explicitPrefixMatch[3]) {
        chapterTitle = rawPrefixTitle;
        chapterNumber = `${explicitPrefixMatch[1].toUpperCase()}${explicitPrefixMatch[2] ? ` ${explicitPrefixMatch[2].toUpperCase()}` : ''}`.trim();
      } else if (!isVerbatim && rawPrefixTitle && rawPrefixTitle !== chapterTitle) {
        recordAdaptation('headings', 'Refined chapter opener title', rawFirst, `${chapterNumber} · ${chapterTitle}`);
      }
      lineIndex++;
      let nextIdx = lineIndex;
      while (
        nextIdx < lines.length &&
        (lines[nextIdx].trim() === '' || (!isVerbatim && isConversationalOrMetaLine(lines[nextIdx])))
      ) {
        nextIdx++;
      }

      // Handle two-line "CHAPTER 7" followed by Title line followed by optional Subtitle line
      if (!explicitPrefixMatch[3] && nextIdx < lines.length) {
        const nextRaw = lines[nextIdx].trim();
        if (isVerbatim) {
          chapterTitle = nextRaw;
          lineIndex = nextIdx + 1;
          nextIdx = lineIndex;
          while (nextIdx < lines.length && lines[nextIdx].trim() === '') {
            nextIdx++;
          }
        } else if (normHdrKey(nextRaw) === normTitleKey) {
          if (nextRaw !== chapterTitle) {
            recordAdaptation('headings', 'Refined chapter opener title', nextRaw, chapterTitle);
          }
          lineIndex = nextIdx + 1;
          nextIdx = lineIndex;
          while (
            nextIdx < lines.length &&
            (lines[nextIdx].trim() === '' || isConversationalOrMetaLine(lines[nextIdx]))
          ) {
            nextIdx++;
          }
        }
      }

      if (nextIdx < lines.length) {
        const subRaw = lines[nextIdx].trim();
        if (isPotentialSubtitle(subRaw)) {
          if (!chapterSubtitle) chapterSubtitle = isVerbatim ? subRaw : cleanHeadingText(subRaw);
          if (!isVerbatim && chapterSubtitle !== subRaw) {
            recordAdaptation('headings', 'Refined chapter subtitle', subRaw, chapterSubtitle);
          }
          lineIndex = nextIdx + 1;
        }
      }
    } else if (
      explicitHeadingMatch &&
      !hasLeadingNumbering(rawFirst) &&
      !hasLeadingNumbering(explicitHeadingMatch[2]) &&
      (isVerbatim
        ? explicitHeadingMatch[1] === '#' ||
          !/^(?:introduction|overview|background|summary|conclusion)$/i.test(
            explicitHeadingMatch[2].replace(/^\*\*+(.*?)\*\*+$/, '$1').trim()
          )
        : normHdrKey(explicitHeadingMatch[2]) === normTitleKey)
    ) {
      const rawHeadingBody = explicitHeadingMatch[2].replace(/^\*\*+(.*?)\*\*+$/, '$1').trim();
      if (isVerbatim) {
        chapterTitle = rawHeadingBody;
      } else if (rawHeadingBody !== chapterTitle) {
        recordAdaptation('headings', 'Refined chapter opener title', rawFirst, chapterTitle);
      }
      lineIndex++;
      let nextIdx = lineIndex;
      while (
        nextIdx < lines.length &&
        (lines[nextIdx].trim() === '' || (!isVerbatim && isConversationalOrMetaLine(lines[nextIdx])))
      ) {
        nextIdx++;
      }
      if (nextIdx < lines.length) {
        const nextRaw = lines[nextIdx].trim();
        if (isPotentialSubtitle(nextRaw)) {
          if (!chapterSubtitle) chapterSubtitle = isVerbatim ? nextRaw : cleanHeadingText(nextRaw);
          if (!isVerbatim && chapterSubtitle !== nextRaw) {
            recordAdaptation('headings', 'Refined chapter subtitle', nextRaw, chapterSubtitle);
          }
          lineIndex = nextIdx + 1;
        }
      }
    } else if (isStandaloneDocumentTitleLine(lines, lineIndex)) {
      if (isVerbatim) {
        chapterTitle = rawFirst;
        chapterSubtitle = '';
        chapterNumber = isQuestionBank ? 'QUESTION BANK' : 'CHAPTER 1';
      } else {
        const colonSplit = rawFirst.match(/^(.{15,}?)\s*[:—]\s+(.{6,75})$/);
        if (colonSplit) {
          chapterTitle = colonSplit[1].trim();
          chapterSubtitle = colonSplit[2].trim();
          recordAdaptation(
            'headings',
            'Split title & subtitle for opener',
            rawFirst,
            `${chapterTitle} — ${chapterSubtitle}`
          );
        } else {
          chapterTitle = rawFirst;
        }
        chapterNumber = isQuestionBank ? 'QUESTION BANK' : (smart.badge || 'CHAPTER 1');
      }
      lineIndex++;
    }
  }

  let blockCounter = 1;
  let isNextParagraphFirst = true;

  // Process remaining lines chunk by chunk
  while (lineIndex < lines.length) {
    const loopStartIndex = lineIndex;
    const line = lines[lineIndex];
    const trimmed = line.trim();

    if (trimmed === '' || /^#{1,6}\s*$/.test(trimmed)) {
      lineIndex++;
      continue;
    }

    // Fenced code block: keep spaces and line breaks, skip all other block rules.
    if (/^(?:```|~~~)/.test(trimmed)) {
      const fence = trimmed.slice(0, 3);
      const codeLines: string[] = [];
      lineIndex++;
      while (lineIndex < lines.length && !lines[lineIndex].trim().startsWith(fence)) {
        codeLines.push(lines[lineIndex]);
        lineIndex++;
      }
      if (lineIndex < lines.length) lineIndex++;
      const codeText = codeLines.join('\n').replace(/\s+$/, '');
      if (codeText.trim()) {
        blocks.push({
          id: `blk-${blockCounter++}`,
          type: 'code',
          rawText: codeText
        });
      }
      isNextParagraphFirst = false;
      continue;
    }

    if (!isVerbatim && isTrailingAiOfferLine(trimmed)) {
      recordAdaptation('cleanup', 'Removed trailing AI offer', trimmed, '(Removed from lesson)');
      lineIndex++;
      continue;
    }

    // In Smart Adapted mode, strip pasted UI icon badges, promo widgets, quiz chrome, and chat image-link artifacts
    if (!isVerbatim) {
      const skippedWidget = trySkipPastedUiWidget(lines, lineIndex);
      if (skippedWidget !== null) {
        const actionLabel =
          skippedWidget.kind === 'promo'
            ? 'Removed pasted promo widget'
            : skippedWidget.kind === 'quiz-ui'
            ? 'Removed pasted quiz UI counter/button'
            : skippedWidget.kind === 'image-link'
            ? 'Removed pasted chat image-link placeholder'
            : 'Removed pasted UI badge';
        recordAdaptation('cleanup', actionLabel, skippedWidget.removedText, '(Removed from lesson)');
        lineIndex = skippedWidget.nextIndex;
        continue;
      }
    }

    // Check for Horizontal Rule / Section Divider
    if (/^(\*{3,}|-{3,}|_{3,}|❦|✦|•\s*•\s*•)$/.test(trimmed)) {
      blocks.push({
        id: `blk-${blockCounter++}`,
        type: 'divider',
        rawText: trimmed
      });
      isNextParagraphFirst = true;
      lineIndex++;
      continue;
    }

    // Check for a standalone image (Markdown `![alt](src "caption")` or an HTML <img> tag)
    const mdImage = trimmed.match(/^!\[([^\]]*)\]\(\s*([^)\s]+)(?:\s+["']([^"']*)["'])?\s*\)$/);
    const htmlImage = trimmed.match(/^<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>$/i);
    if (mdImage || htmlImage) {
      const src = mdImage ? mdImage[2] : htmlImage![1];
      const htmlAltMatch = htmlImage ? trimmed.match(/\balt=["']([^"']*)["']/i) : null;
      const alt = mdImage ? mdImage[1] : htmlAltMatch ? htmlAltMatch[1] : '';
      const caption = mdImage ? (mdImage[3] || mdImage[1] || '') : alt;
      blocks.push({
        id: `blk-${blockCounter++}`,
        type: 'image',
        rawText: alt || caption || 'Image',
        imageSrc: src,
        imageAlt: alt,
        imageCaption: caption || undefined
      });
      lineIndex++;
      continue;
    }

    // Check for Epigraph / Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      let author = '';

      while (lineIndex < lines.length && (lines[lineIndex].trim().startsWith('>') || (lines[lineIndex].trim() !== '' && quoteLines.length > 0 && lines[lineIndex].startsWith(' ')))) {
        const qLine = lines[lineIndex].trim().replace(/^>\s*/, '');
        if (qLine.startsWith('—') || qLine.startsWith('--') || qLine.startsWith('- ')) {
          author = qLine.replace(/^[—\-]+\s*/, '').trim();
        } else {
          quoteLines.push(qLine);
        }
        lineIndex++;
      }

      blocks.push({
        id: `blk-${blockCounter++}`,
        type: 'quote',
        rawText: quoteLines.join(' '),
        author: author || undefined
      });
      continue;
    }

    // Check for Stat / Metric Callout Block
    const statMatch = matchStatHeader(trimmed);
    if (statMatch) {
      blocks.push({
        id: `blk-${blockCounter++}`,
        type: 'stat-callout',
        rawText: statMatch.statLabel || statMatch.statValue,
        statValue: statMatch.statValue,
        statLabel: statMatch.statLabel
      });
      lineIndex++;
      continue;
    }

    // Check for Pull Quote / Feature Highlight
    const pullQuoteMatch = matchPullQuoteHeader(trimmed);
    if (pullQuoteMatch) {
      blocks.push({
        id: `blk-${blockCounter++}`,
        type: 'pullquote',
        rawText: pullQuoteMatch.quote,
        author: pullQuoteMatch.author
      });
      lineIndex++;
      continue;
    }

    // Check for Step / Process Milestone
    const stepMatch = matchStepHeader(trimmed);
    if (stepMatch) {
      blocks.push({
        id: `blk-${blockCounter++}`,
        type: 'step-milestone',
        rawText: stepMatch.text,
        title: stepMatch.title,
        stepNumber: stepMatch.stepNumber
      });
      lineIndex++;
      continue;
    }

    // Check for Formula / Equation Card
    const formulaMatch = matchFormulaHeader(trimmed);
    if (formulaMatch) {
      blocks.push({
        id: `blk-${blockCounter++}`,
        type: 'formula-card',
        rawText: formulaMatch.description || formulaMatch.notation,
        title: formulaMatch.title,
        formulaNotation: formulaMatch.notation
      });
      lineIndex++;
      continue;
    }

    // Check for Standalone LaTeX Display Math (`\\[ ... \\]`, `\[ ... \]`, `$$ ... $$`) in Smart Adapted mode
    if (/^(?:\\\\\[|\\\[|\$\$)/.test(trimmed)) {
      let mathRaw = '';
      let mathEndIdx = -1;
      if (/^(?:\\\\\[|\\\[|\$\$)\s*([\s\S]+?)\s*(?:\\\\\]|\\\]|\$\$)$/.test(trimmed)) {
        mathRaw = trimmed;
        mathEndIdx = lineIndex + 1;
      } else {
        const collectedMath: string[] = [trimmed];
        for (let mScan = lineIndex + 1; mScan < Math.min(lines.length, lineIndex + 6); mScan++) {
          const mt = lines[mScan].trim();
          collectedMath.push(mt);
          if (/(?:\\\\\]|\\\]|\$\$)$/.test(mt)) {
            mathRaw = collectedMath.join(' ');
            mathEndIdx = mScan + 1;
            break;
          }
        }
      }

      if (mathEndIdx !== -1 && mathRaw) {
        // A plain display equation (not boxed) becomes an equation block.
        if (!/boxed\s*\{/.test(mathRaw)) {
          const mathSource = stripMathDelimiters(mathRaw).replace(/\s+/g, ' ').trim();
          if (mathSource) {
            blocks.push({
              id: `blk-${blockCounter++}`,
              type: 'equation',
              rawText: mathSource,
              formulaNotation: mathSource
            });
            recordAdaptation('structure', 'Formatted display equation', trimmed, mathSource);
            lineIndex = mathEndIdx;
            isNextParagraphFirst = false;
            continue;
          }
        }
        const isBoxed = /\\\\?boxed\s*\{/.test(mathRaw);
        const notation = sanitizeInlineText(mathRaw).trim();
        if (notation && (isBoxed || /[=×÷+−→≈≠≤≥]/.test(notation))) {
          let cardTitle = isBoxed ? (notation.includes('=') ? 'Key Formula' : 'Recommended Regimen') : 'Calculation';
          if (isBoxed && blocks.length > 0) {
            const prevBlk = blocks[blocks.length - 1];
            const prevPlain = (prevBlk.rawText || '').trim();
            if (prevBlk.type === 'paragraph' && prevPlain.endsWith(':') && prevPlain.length <= 55) {
              if (/^(?:the\s+)?(?:formula|equation)\s*:$/i.test(prevPlain)) {
                blocks.pop();
                cardTitle = 'Key Formula';
              } else if (/(?:formula|equation)/i.test(prevPlain)) {
                cardTitle = prevPlain.replace(/:$/, '').trim();
              } else if (/recommend/i.test(prevPlain)) {
                cardTitle = 'Recommended Formula';
              }
            }
          }

          blocks.push({
            id: `blk-${blockCounter++}`,
            type: 'formula-card',
            rawText: notation,
            title: cardTitle,
            subtitle: isBoxed ? 'Formula' : 'compact',
            formulaNotation: notation
          });
          recordAdaptation(
            'structure',
            isBoxed ? 'Formatted boxed formula card' : 'Formatted display calculation',
            trimmed,
            notation
          );
          lineIndex = mathEndIdx;
          isNextParagraphFirst = false;
          continue;
        }
      }
    }

    // Check for Lead-In / Executive Abstract
    const leadMatch = matchLeadHeader(trimmed);
    if (leadMatch) {
      blocks.push({
        id: `blk-${blockCounter++}`,
        type: 'lead-paragraph',
        rawText: leadMatch.leadText,
        isFirstParagraph: true
      });
      isNextParagraphFirst = false;
      lineIndex++;
      continue;
    }

    // Check for Callout Box (Definition, Note, Key Takeaway, Example, Case Study, Warning, Theorem, Summary)
    const calloutMatch = matchCalloutHeader(trimmed);
    if (calloutMatch) {
      const calloutStartIdx = lineIndex;
      const { type: calloutType, title, remainingInlineText, styleId: calloutStyleId } = calloutMatch;
      const isCalloutListLine = (s: string): boolean => /^\\?[-*•◦]\s+|^\d+\\?[\.\)]\s+/.test(s.trim());
      const calloutLines: string[] = [];
      let lastNonEmptyWasListItem = false;
      const startedWithInlineSentence = Boolean(remainingInlineText && /[.!?]$/.test(remainingInlineText.trim()));
      if (remainingInlineText) {
        calloutLines.push(remainingInlineText);
        lastNonEmptyWasListItem = isCalloutListLine(remainingInlineText);
      }
      lineIndex++;

      // Collect consecutive lines belonging to callout block until a structural or section boundary
      while (lineIndex < lines.length) {
        const nextLine = lines[lineIndex];
        const nextTrimmed = nextLine.trim();

        // Empty line followed by a heading, structural block, or non-list transition after a list/inline sentence terminates the callout
        if (nextTrimmed === '') {
          let peekIdx = lineIndex + 1;
          while (peekIdx < lines.length && lines[peekIdx].trim() === '') {
            peekIdx++;
          }
          if (peekIdx >= lines.length) {
            break;
          }
          const peekLine = lines[peekIdx].trim();
          if (
            isCalloutTerminator(peekLine, lines, peekIdx, isVerbatim, true) ||
            (lastNonEmptyWasListItem && !isCalloutListLine(peekLine)) ||
            // A blank line after a single sentence-ending callout starts a new block,
            // even when that block is a numbered or bulleted list.
            (startedWithInlineSentence && calloutLines.length === 1)
          ) {
            break;
          }
          // Include a paragraph break inside multi-paragraph narrative callouts
          if (calloutLines.length > 0) {
            calloutLines.push('\n\n');
          }
          lineIndex++;
          continue;
        }

        if (isCalloutTerminator(nextTrimmed, lines, lineIndex, isVerbatim, false)) {
          break;
        }

        calloutLines.push(nextTrimmed);
        lastNonEmptyWasListItem = isCalloutListLine(nextTrimmed);
        lineIndex++;
      }

      // Join prose lines with spaces while preserving line breaks on list items and blank-line paragraph breaks
      let fullCalloutText = '';
      for (let k = 0; k < calloutLines.length; k++) {
        const part = calloutLines[k];
        if (part === '\n\n') {
          if (fullCalloutText && !fullCalloutText.endsWith('\n\n')) {
            fullCalloutText += '\n\n';
          }
          continue;
        }
        if (!fullCalloutText) {
          fullCalloutText = part;
        } else if (fullCalloutText.endsWith('\n\n')) {
          fullCalloutText += part;
        } else if (isCalloutListLine(part)) {
          fullCalloutText += '\n' + part;
        } else {
          fullCalloutText += ' ' + part;
        }
      }
      fullCalloutText = fullCalloutText.trim();

      if (fullCalloutText) {
        blocks.push({
          id: `blk-${blockCounter++}`,
          type: 'callout',
          rawText: fullCalloutText,
          title: title,
          calloutType: calloutType,
          calloutStyleId: calloutStyleId
        });
        continue;
      }
      // Never emit an empty callout box: restore index and fall through to paragraph parsing
      lineIndex = calloutStartIdx;
    }

    // Check for ASCII / Unicode Box & Key-Value Matrix Tables BEFORE tree/flowchart detectors
    const boxTableParsed = tryParseAsciiBoxTable(lines, lineIndex, `blk-${blockCounter++}`);
    if (boxTableParsed) {
      blocks.push(boxTableParsed.block);
      lineIndex = boxTableParsed.nextIndex;
      isNextParagraphFirst = false;
      continue;
    }

    // Check for Hierarchical Concept Tree / ASCII-Unicode Taxonomy Diagram
    const treeParsed = tryParseHierarchyTree(lines, lineIndex, `blk-${blockCounter++}`);
    if (treeParsed) {
      blocks.push(treeParsed.block);
      lineIndex = treeParsed.nextIndex;
      isNextParagraphFirst = false;
      continue;
    }

    // Check for Decision Flowchart / Branch Grid Diagram
    const flowChartParsed = tryParseFlowChart(lines, lineIndex, `blk-${blockCounter++}`);
    if (flowChartParsed) {
      blocks.push(flowChartParsed.block);
      lineIndex = flowChartParsed.nextIndex;
      isNextParagraphFirst = false;
      continue;
    }

    // Check for Table Block (Markdown pipe table or TABLE: caption)
    const tableParsed = tryParseTable(lines, lineIndex, `blk-${blockCounter++}`);
    if (tableParsed) {
      blocks.push(tableParsed.block);
      lineIndex = tableParsed.nextIndex;
      isNextParagraphFirst = false;
      continue;
    }

    // Check for Matching Question / Exercise Block (MATCH: or MATCHING:)
    const matchingParsed = tryParseMatching(lines, lineIndex, `blk-${blockCounter++}`);
    if (matchingParsed) {
      blocks.push(matchingParsed.block);
      lineIndex = matchingParsed.nextIndex;
      isNextParagraphFirst = false;
      continue;
    }

    // Check for Question / MCQ Block (e.g. "MCQ 1: ...", "QUESTION 1: ...", or "1. Question stem?" followed by A) B) C) D))
    const questionParsed = tryParseQuestionOrMcq(lines, lineIndex, `blk-${blockCounter++}`);
    if (questionParsed) {
      blocks.push(questionParsed.block);
      lineIndex = questionParsed.nextIndex;
      isNextParagraphFirst = false;
      continue;
    }

    // Check for Headings (checked in order of hash count)
    if (trimmed.startsWith('##### ') || trimmed.startsWith('#####\t') || trimmed === '#####') {
      blocks.push({
        id: `blk-${blockCounter++}`,
        type: 'heading-3',
        rawText: formatHeading(trimmed.replace(/^#####\s*/, ''))
      });
      lineIndex++;
      continue;
    }

    if (trimmed.startsWith('#### ') || trimmed.startsWith('####\t') || trimmed === '####') {
      blocks.push({
        id: `blk-${blockCounter++}`,
        type: 'heading-3',
        rawText: formatHeading(trimmed.replace(/^####\s*/, ''))
      });
      lineIndex++;
      continue;
    }

    if (trimmed.startsWith('### ') || trimmed.startsWith('###\t') || trimmed === '###') {
      blocks.push({
        id: `blk-${blockCounter++}`,
        type: 'heading-3',
        rawText: formatHeading(trimmed.replace(/^###\s*/, ''))
      });
      lineIndex++;
      continue;
    }

    if (trimmed.startsWith('## ') || trimmed.startsWith('##\t') || trimmed === '##') {
      blocks.push({
        id: `blk-${blockCounter++}`,
        type: 'heading-2',
        rawText: formatHeading(trimmed.replace(/^##\s*/, ''))
      });
      isNextParagraphFirst = true;
      lineIndex++;
      continue;
    }

    if (trimmed.startsWith('# ') || trimmed.startsWith('#\t') || trimmed === '#') {
      blocks.push({
        id: `blk-${blockCounter++}`,
        type: 'heading-1',
        rawText: formatHeading(trimmed.replace(/^#\s*/, ''))
      });
      isNextParagraphFirst = true;
      lineIndex++;
      continue;
    }

    // Detect Numbered Section Heading (e.g., "1.1 The Hippocampal-Neocortical Dialogue", "Section 2.4 ...", "Part 1: ...", or "Part IV: ...")
    if (/^(?:\d+\\?\.\d+(?:\\?\.\d+)?\s+[A-Z].*|Section\s+(?:\d+|[IVXLCDM]+)(?:\s*[:\-–—.]\s*.*|$)|Part\s+(?:\d+|[IVXLCDM]+)(?:\s*[:\-–—.]\s*.*|$))$/i.test(trimmed)) {
      const isSub = /^\d+\\?\.\d+\\?\.\d+/.test(trimmed);
      blocks.push({
        id: `blk-${blockCounter++}`,
        type: isSub ? 'heading-3' : 'heading-2',
        rawText: formatHeading(trimmed)
      });
      isNextParagraphFirst = true;
      lineIndex++;
      continue;
    }

    // Check for Lists (Unordered or Ordered) with Hierarchical Sub-Bullet Depth
    if (/^\\?[-*•◦]\s+/.test(trimmed)) {
      const listItems: string[] = [];
      const nestedListItems: NestedListItem[] = [];

      while (lineIndex < lines.length) {
        const rawLine = lines[lineIndex];
        const currentTrimmed = rawLine.trim();
        if (!/^\\?[-*•◦]\s+/.test(currentTrimmed)) {
          break;
        }

        const leadingSpaces = rawLine.match(/^([ \t]*)/)?.[1] || '';
        const spaceCount = leadingSpaces.replace(/\t/g, '  ').length;
        const depth = spaceCount >= 4 ? 2 : spaceCount >= 2 ? 1 : 0;

        const itemContent = sanitizeInlineText(currentTrimmed.replace(/^\\?[-*•◦]\s+/, ''));
        listItems.push(itemContent);
        nestedListItems.push({ text: itemContent, depth });
        lineIndex++;
      }

      blocks.push({
        id: `blk-${blockCounter++}`,
        type: 'list-unordered',
        rawText: listItems.join('\n'),
        items: listItems,
        nestedListItems
      });
      continue;
    }

    if (/^(\d+\\?[\.\)]\s+)/.test(trimmed)) {
      const listItems: string[] = [];
      const nestedListItems: NestedListItem[] = [];
      const firstNumMatch = trimmed.match(/^(\d+)/);
      const startIndex = firstNumMatch ? Math.max(1, parseInt(firstNumMatch[1], 10)) : 1;

      const hasOrderedFollower = (fromIdx: number): boolean => {
        let p = fromIdx;
        while (p < lines.length) {
          const pt = lines[p].trim();
          if (pt === '') {
            p++;
            continue;
          }
          if (/^\\?[-*•◦]\s+/.test(pt)) {
            p++;
            continue;
          }
          return /^(\d+\\?[\.\)]\s+)/.test(pt) && !/^\d+\\?\.\d+\s+/.test(pt);
        }
        return false;
      };

      while (lineIndex < lines.length) {
        const rawLine = lines[lineIndex];
        const currentTrimmed = rawLine.trim();

        // Allow blank lines inside an ordered list if the next non-empty line continues the ordered sequence or indented sub-bullets
        if (currentTrimmed === '') {
          let peekIdx = lineIndex + 1;
          while (peekIdx < lines.length && lines[peekIdx].trim() === '') {
            peekIdx++;
          }
          if (peekIdx < lines.length) {
            const peekLine = lines[peekIdx];
            const peekTrimmed = peekLine.trim();
            const peekSpaces = (peekLine.match(/^([ \t]*)/)?.[1] || '').replace(/\t/g, '  ').length;
            const continuesOrdered =
              (/^(\d+\\?[\.\)]\s+)/.test(peekTrimmed) && !/^\d+\\?\.\d+\s+/.test(peekTrimmed)) ||
              (/^\\?[-*•◦]\s+/.test(peekTrimmed) && (peekSpaces >= 1 || hasOrderedFollower(peekIdx)));
            if (continuesOrdered) {
              lineIndex = peekIdx;
              continue;
            }
          }
          break;
        }

        if (/^(\d+\\?[\.\)]\s+)/.test(currentTrimmed) && !/^\d+\\?\.\d+\s+/.test(currentTrimmed)) {
          const leadingSpaces = rawLine.match(/^([ \t]*)/)?.[1] || '';
          const spaceCount = leadingSpaces.replace(/\t/g, '  ').length;
          const depth = spaceCount >= 4 ? 2 : spaceCount >= 2 ? 1 : 0;

          const itemContent = sanitizeInlineText(currentTrimmed.replace(/^\d+\\?[\.\)]\s+/, ''));
          listItems.push(itemContent);
          nestedListItems.push({ text: itemContent, depth });
          lineIndex++;
          continue;
        }

        if (/^\\?[-*•◦]\s+/.test(currentTrimmed)) {
          const leadingSpaces = rawLine.match(/^([ \t]*)/)?.[1] || '';
          const spaceCount = leadingSpaces.replace(/\t/g, '  ').length;
          if (spaceCount >= 1 || hasOrderedFollower(lineIndex)) {
            const depth = spaceCount >= 4 ? 2 : 1;
            const itemContent = sanitizeInlineText(currentTrimmed.replace(/^\\?[-*•◦]\s+/, ''));
            listItems.push(itemContent);
            nestedListItems.push({ text: itemContent, depth });
            lineIndex++;
            continue;
          }
        }

        break;
      }

      blocks.push({
        id: `blk-${blockCounter++}`,
        type: 'list-ordered',
        rawText: listItems.join('\n'),
        startIndex,
        items: listItems,
        nestedListItems
      });
      continue;
    }

    // Check for Footnotes (e.g. `[^1]: ...` or `[1] ...`)
    if (/^(\[\^?\d+\][:\s]+)/.test(trimmed)) {
      blocks.push({
        id: `blk-${blockCounter++}`,
        type: 'footnote',
        rawText: trimmed
      });
      lineIndex++;
      continue;
    }

    // Standard Paragraph: The current line is definitively part of this paragraph
    const pLines: string[] = [trimmed];
    lineIndex++;

    while (lineIndex < lines.length) {
      const currLine = lines[lineIndex];
      const currTrimmed = currLine.trim();

      if (currTrimmed === '') {
        lineIndex++;
        break;
      }

      // Stop paragraph if the next line begins a new special block, tree, flowchart, or AI offer
      if (
        (!isVerbatim && isTrailingAiOfferLine(currTrimmed)) ||
        isSpecialBlockBoundary(currTrimmed) ||
        isTreeStartAt(lines, lineIndex) ||
        isFlowChartStartAt(lines, lineIndex)
      ) {
        break;
      }

      pLines.push(currTrimmed);
      lineIndex++;
    }

    const paragraphText = pLines.join(' ');
    // Auto-split giant walls of text (e.g. pasted unbroken text > 2000 chars) into comfortable textbook paragraphs
    if (paragraphText.length > 2000) {
      const sentences = paragraphText.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g) || [paragraphText];
      let chunk = '';
      for (const sentence of sentences) {
        if ((chunk + sentence).length > 1200 && chunk.length > 0) {
          blocks.push({
            id: `blk-${blockCounter++}`,
            type: 'paragraph',
            rawText: chunk.trim(),
            isFirstParagraph: isNextParagraphFirst
          });
          isNextParagraphFirst = false;
          chunk = sentence;
        } else {
          chunk += sentence;
        }
      }
      if (chunk.trim()) {
        blocks.push({
          id: `blk-${blockCounter++}`,
          type: 'paragraph',
          rawText: chunk.trim(),
          isFirstParagraph: isNextParagraphFirst
        });
        isNextParagraphFirst = false;
      }
    } else {
      blocks.push({
        id: `blk-${blockCounter++}`,
        type: 'paragraph',
        rawText: paragraphText,
        isFirstParagraph: isNextParagraphFirst
      });
      isNextParagraphFirst = false;
    }

    // Absolute fail-safe against infinite loops: guarantee lineIndex always strictly progresses
    if (lineIndex <= loopStartIndex) {
      lineIndex = loopStartIndex + 1;
    }
  }

  // Mode-aware post-processing:
  // - In 'adapted' mode: clean duplicate dividers/headings and link Answer Key entries directly onto matching Q1..QN MCQ cards.
  // - In 'verbatim' mode: keep 100% of blocks in exact pasted linear order without deleting or merging Answer Keys.
  let finalBlocks: ParsedBlock[] = blocks;

  if (!isVerbatim) {
    // Editorial hygiene pass: remove leading/consecutive/trailing dividers and duplicate opening title heading
    const normalizeTitleKey = (text: string): string =>
      (text || '')
        .toLowerCase()
        .replace(/^(?:summary|chapter\s+overview|overview|lecture\s+notes?|topic\s+summary)\s*[:\-–—]\s*/i, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();

    const normalizedChapterTitle = normalizeTitleKey(chapterTitle);
    const rawChapterTitleKey = (chapterTitle || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

    const deduplicated: ParsedBlock[] = [];
    for (const blk of blocks) {
      if (blk.type === 'divider') {
        if (deduplicated.length === 0) {
          recordAdaptation('structure', 'Removed leading horizontal divider', blk.rawText || '---', '(Removed)');
          continue;
        }
        if (deduplicated[deduplicated.length - 1].type === 'divider') {
          recordAdaptation('structure', 'Merged duplicate consecutive divider', blk.rawText || '---', '(Removed)');
          continue;
        }
      }
      deduplicated.push(blk);
    }

    // Remove opening heading-1 / heading-2 if it repeats the extracted chapterTitle
    const openingIdx = deduplicated[0]?.type === 'quote' ? 1 : 0;
    const openingBlock = deduplicated[openingIdx];
    if (
      openingBlock &&
      (openingBlock.type === 'heading-1' || openingBlock.type === 'heading-2')
    ) {
      const rawHeadingKey = (openingBlock.rawText || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      const normHeadingKey = normalizeTitleKey(openingBlock.rawText || '');
      if (
        (rawHeadingKey && rawHeadingKey === rawChapterTitleKey) ||
        (normHeadingKey && normHeadingKey === normalizedChapterTitle)
      ) {
        recordAdaptation(
          'structure',
          'Removed duplicate opening heading',
          openingBlock.rawText || chapterTitle,
          'Displayed in Chapter Opener'
        );
        deduplicated.splice(openingIdx, 1);
        while (deduplicated[openingIdx]?.type === 'divider') {
          const rmDiv = deduplicated[openingIdx];
          recordAdaptation('structure', 'Removed divider below opener heading', rmDiv.rawText || '---', '(Removed)');
          deduplicated.splice(openingIdx, 1);
        }
      }
    }

    // Link trailing Answer Key entries (e.g. Part 4) onto matching Q1..Q30 MCQ cards
    const normalizeQKey = (q?: string): string => {
      const s = (q || '').trim().toUpperCase();
      const m = s.match(/(\d+)/);
      return m ? `Q${m[1]}` : s;
    };

    const mcqByKey = new Map<string, ParsedBlock[]>();
    for (const blk of deduplicated) {
      if (blk.type === 'question-mcq' && blk.questionNumber) {
        const key = normalizeQKey(blk.questionNumber);
        const list = mcqByKey.get(key) || [];
        list.push(blk);
        mcqByKey.set(key, list);
      }
    }

    const linkedEntryIds = new Set<string>();
    for (const blk of deduplicated) {
      if (blk.type !== 'answer-key-entry' || !blk.questionNumber) continue;
      const key = normalizeQKey(blk.questionNumber);
      const candidates = mcqByKey.get(key);
      if (!candidates || candidates.length === 0) continue;

      const targetMcq = candidates.find((m) => !m.correctAnswer && !m.explanation) || candidates[candidates.length - 1];
      if (!targetMcq) continue;

      if (blk.correctAnswer) {
        targetMcq.correctAnswer = blk.correctAnswer;
        if (targetMcq.options) {
          for (const opt of targetMcq.options) {
            if (opt.letter.toUpperCase() === blk.correctAnswer.toUpperCase()) {
              opt.isCorrect = true;
            }
          }
        }
      }
      if (blk.explanation) {
        targetMcq.explanation = targetMcq.explanation
          ? `${targetMcq.explanation} ${blk.explanation}`
          : blk.explanation;
      }
      targetMcq.showSolutionByDefault = true;
      linkedEntryIds.add(blk.id);

      const ansBefore = `${blk.questionNumber}: ${blk.rawText || (blk.correctAnswer ? `(${blk.correctAnswer})` : 'Answer')}${
        blk.explanation ? ` — ${blk.explanation}` : ''
      }`;
      recordAdaptation(
        'answers',
        'Linked Answer Key to question card',
        ansBefore,
        `Merged onto ${targetMcq.questionNumber || key} card (${blk.correctAnswer || 'Explanation'})`,
        targetMcq.questionNumber || key
      );
    }

    const afterAnswerLink = deduplicated.filter((blk) => !linkedEntryIds.has(blk.id));

    // Remove empty Answer Key section headings whose entries were completely linked onto MCQ cards
    finalBlocks = afterAnswerLink.filter((blk, idx) => {
      if (
        (blk.type === 'heading-2' || blk.type === 'heading-3') &&
        /(?:answer\s+key|solutions?|explanations?)/i.test(blk.rawText || '') &&
        linkedEntryIds.size > 0
      ) {
        let nextNonDivider: ParsedBlock | undefined;
        for (let k = idx + 1; k < afterAnswerLink.length; k++) {
          if (afterAnswerLink[k].type !== 'divider') {
            nextNonDivider = afterAnswerLink[k];
            break;
          }
        }
        if (!nextNonDivider || nextNonDivider.type === 'heading-1' || nextNonDivider.type === 'heading-2') {
          recordAdaptation(
            'answers',
            'Removed empty Answer Key section heading',
            blk.rawText || 'Answer Key',
            'All answers merged into question cards'
          );
          return false;
        }
      }
      return true;
    });

    // Strip any leading or trailing dividers left after deduplication
    while (finalBlocks.length > 0 && finalBlocks[0].type === 'divider') {
      const rm = finalBlocks.shift();
      recordAdaptation('structure', 'Removed leading horizontal divider', rm?.rawText || '---', '(Removed)');
    }
    while (finalBlocks.length > 0 && finalBlocks[finalBlocks.length - 1].type === 'divider') {
      const rm = finalBlocks.pop();
      recordAdaptation('structure', 'Removed trailing horizontal divider', rm?.rawText || '---', '(Removed)');
    }

    // Structural enhancement pass: convert consecutive labeled mechanism cascades (e.g. "Normally:" + steps, "During shock:" + steps)
    // and mechanism comparison bold pairs into structured FlowChartCard diagrams
    const stripOuterBold = (s: string): string =>
      (s || '').trim().replace(/^\*\*([^*]+)\*\*$/, '$1').replace(/^__([^_]+)__$/, '$1').trim();

    const isCascadeStepParagraph = (blk?: ParsedBlock): boolean => {
      if (!blk || blk.type !== 'paragraph') return false;
      const t = (blk.rawText || '').trim();
      if (!t || t.length > 88 || t.endsWith(':') || t.endsWith('?')) return false;
      if (/\.\s+[A-Z]/.test(t)) return false;
      return true;
    };

    const isCascadeLabelParagraph = (blk?: ParsedBlock): boolean => {
      if (!blk || blk.type !== 'paragraph') return false;
      const t = stripOuterBold(blk.rawText || '');
      return t.length >= 3 && t.length <= 36 && t.endsWith(':') && !t.includes('http');
    };

    const structuredBlocks: ParsedBlock[] = [];
    let bi = 0;
    while (bi < finalBlocks.length) {
      // Pattern A: 2-3 adjacent labeled cascades (e.g. "Normally:" + 5 steps, "During shock:" + 6 steps)
      if (isCascadeLabelParagraph(finalBlocks[bi])) {
        const groups: { label: string; steps: string[]; endIdx: number }[] = [];
        let cursor = bi;
        while (cursor < finalBlocks.length && isCascadeLabelParagraph(finalBlocks[cursor])) {
          const groupLabel = stripOuterBold(finalBlocks[cursor].rawText).replace(/:$/, '').trim();
          const steps: string[] = [];
          let sCursor = cursor + 1;
          while (sCursor < finalBlocks.length && steps.length < 10 && isCascadeStepParagraph(finalBlocks[sCursor])) {
            steps.push(stripOuterBold(finalBlocks[sCursor].rawText));
            sCursor++;
          }
          if (steps.length >= 3) {
            groups.push({ label: groupLabel, steps, endIdx: sCursor });
            cursor = sCursor;
          } else {
            break;
          }
        }
        if (groups.length >= 2) {
          const fcId = `blk-${blockCounter++}`;
          const branches: FlowChartNode[] = groups.map((g, gIdx) => ({
            id: `${fcId}-col-${gIdx + 1}`,
            label: g.label,
            type: 'column',
            children: g.steps.map((st, sIdx) => ({
              id: `${fcId}-col-${gIdx + 1}-step-${sIdx + 1}`,
              label: st,
              type: sIdx === g.steps.length - 1 ? 'leaf' : 'step'
            }))
          }));
          const rootLabel = groups.map((g) => g.label).join(' vs. ');
          structuredBlocks.push({
            id: fcId,
            type: 'flow-chart',
            rawText: groups.map((g) => `${g.label}: ${g.steps.join(' → ')}`).join('\n'),
            title: rootLabel,
            flowChartData: {
              rootLabel,
              branches
            }
          });
          recordAdaptation(
            'structure',
            'Converted pathway cascades into visual flowchart',
            groups.map((g) => `${g.label} (${g.steps.length} steps)`).join(' · '),
            `2-column comparison flowchart (${rootLabel})`
          );
          bi = groups[groups.length - 1].endIdx;
          continue;
        }
      }

      // Pattern B: Heading ("Comparison of ...") followed by 2-4 pairs of **Title** + concise arrow/mechanism summary
      const currBlk = finalBlocks[bi];
      if (
        currBlk.type === 'heading-3' &&
        /\b(?:comparison|mechanisms?|types?|summary|overview)\b/i.test(currBlk.rawText || '')
      ) {
        const pairs: { title: string; summary: string }[] = [];
        let pCursor = bi + 1;
        while (pCursor + 1 < finalBlocks.length && pairs.length < 4) {
          const titleBlk = finalBlocks[pCursor];
          const bodyBlk = finalBlocks[pCursor + 1];
          const titleMatch =
            titleBlk.type === 'paragraph' &&
            (titleBlk.rawText || '').trim().match(/^(?:\*\*([^*]{2,40})\*\*|__([^_]{2,40})__)$/);
          const bodyText = bodyBlk.type === 'paragraph' ? (bodyBlk.rawText || '').trim() : '';
          if (
            titleMatch &&
            bodyText &&
            bodyText.length <= 140 &&
            (bodyText.includes('→') || bodyText.includes('->') || !/\.\s+[A-Z]/.test(bodyText))
          ) {
            pairs.push({
              title: (titleMatch[1] || titleMatch[2] || '').trim(),
              summary: bodyText
            });
            pCursor += 2;
          } else {
            break;
          }
        }
        if (pairs.length >= 2 && (pCursor >= finalBlocks.length || finalBlocks[pCursor].type !== 'paragraph')) {
          structuredBlocks.push(currBlk);
          const fcId = `blk-${blockCounter++}`;
          const rootLabel = currBlk.rawText || 'Mechanism Comparison';
          structuredBlocks.push({
            id: fcId,
            type: 'flow-chart',
            rawText: pairs.map((p) => `${p.title}: ${p.summary}`).join('\n'),
            title: rootLabel,
            flowChartData: {
              rootLabel,
              branches: pairs.map((p, idx) => ({
                id: `${fcId}-col-${idx + 1}`,
                label: p.title,
                type: 'column',
                children: [
                  {
                    id: `${fcId}-col-${idx + 1}-leaf`,
                    label: p.summary,
                    type: 'leaf'
                  }
                ]
              }))
            }
          });
          recordAdaptation(
            'structure',
            'Structured mechanism summary into comparison cards',
            pairs.map((p) => p.title).join(' · '),
            `${pairs.length}-column comparison diagram`
          );
          bi = pCursor;
          continue;
        }
      }

      // Pattern C: "Phase N" + "**Title**" + concise description -> crisp step-milestone card
      if (bi + 2 < finalBlocks.length && currBlk.type === 'paragraph') {
        const phasePlain = stripOuterBold(currBlk.rawText || '');
        const phaseMatch = phasePlain.match(/^Phase\s+(\d+|[IVXLCDM]+)$/i);
        const titleBlk = finalBlocks[bi + 1];
        const descBlk = finalBlocks[bi + 2];
        const boldTitleMatch =
          titleBlk.type === 'paragraph' &&
          (titleBlk.rawText || '').trim().match(/^(?:\*\*([^*]{2,60})\*\*|__([^_]{2,60})__)$/);
        const descText = descBlk.type === 'paragraph' ? (descBlk.rawText || '').trim() : '';
        if (phaseMatch && boldTitleMatch && descText && descText.length <= 220 && !descText.endsWith(':')) {
          const stepTitle = (boldTitleMatch[1] || boldTitleMatch[2] || '').trim();
          structuredBlocks.push({
            id: `blk-${blockCounter++}`,
            type: 'step-milestone',
            stepNumber: phaseMatch[1].toUpperCase(),
            title: stepTitle,
            rawText: descText
          });
          recordAdaptation(
            'structure',
            'Formatted phase milestone card',
            `${phasePlain}: ${stepTitle}`,
            `Phase ${phaseMatch[1].toUpperCase()} · ${stepTitle}`
          );
          bi += 3;
          continue;
        }
      }

      // Pattern D: Giant numeric breakdown headings (`# **4**` + `**4 mL/kg/hour**` + `For the first 10 kg.`) -> visual flow-chart breakdown
      if (
        (currBlk.type === 'heading-1' || currBlk.type === 'heading-2') &&
        /^\d{1,3}$/.test((currBlk.rawText || '').trim())
      ) {
        const tierCards: { num: string; header: string; detail: string }[] = [];
        let nCursor = bi;
        while (
          nCursor < finalBlocks.length &&
          tierCards.length < 4 &&
          (finalBlocks[nCursor].type === 'heading-1' || finalBlocks[nCursor].type === 'heading-2') &&
          /^\d{1,3}$/.test((finalBlocks[nCursor].rawText || '').trim())
        ) {
          const numVal = (finalBlocks[nCursor].rawText || '').trim();
          const p1 = finalBlocks[nCursor + 1];
          const p2 = finalBlocks[nCursor + 2];
          if (
            p1?.type === 'paragraph' &&
            (p1.rawText || '').trim().length <= 80 &&
            !(p1.rawText || '').trim().endsWith('?')
          ) {
            const p1Clean = stripOuterBold(p1.rawText || '');
            let detail = '';
            let advance = 2;
            if (
              p2?.type === 'paragraph' &&
              (p2.rawText || '').trim().length <= 100 &&
              !(p2.rawText || '').trim().endsWith(':') &&
              !/^example\b/i.test(stripOuterBold(p2.rawText || ''))
            ) {
              detail = (p2.rawText || '').trim();
              advance = 3;
            }
            tierCards.push({ num: numVal, header: p1Clean, detail });
            nCursor += advance;
          } else {
            break;
          }
        }

        if (tierCards.length >= 2) {
          let rootLabel = 'Rule Breakdown';
          const prevStructured = structuredBlocks[structuredBlocks.length - 1];
          if (
            prevStructured &&
            prevStructured.type === 'paragraph' &&
            /^(?:\*\*([^*]{3,60})\*\*|__([^_]{3,60})__)$/.test((prevStructured.rawText || '').trim())
          ) {
            rootLabel = toAcademicTitleCase(stripOuterBold(prevStructured.rawText || ''));
            structuredBlocks.pop();
          } else if (prevStructured && prevStructured.type === 'heading-3' && (prevStructured.rawText || '').length <= 60) {
            rootLabel = prevStructured.rawText || rootLabel;
          }

          const fcId = `blk-${blockCounter++}`;
          structuredBlocks.push({
            id: fcId,
            type: 'flow-chart',
            rawText: tierCards.map((t) => `${t.header}: ${t.detail}`).join('\n'),
            title: rootLabel,
            flowChartData: {
              rootLabel,
              branches: tierCards.map((t, idx) => ({
                id: `${fcId}-col-${idx + 1}`,
                label: t.header,
                type: 'column',
                children: t.detail
                  ? [
                      {
                        id: `${fcId}-col-${idx + 1}-leaf`,
                        label: t.detail,
                        type: 'leaf'
                      }
                    ]
                  : []
              }))
            }
          });
          recordAdaptation(
            'structure',
            'Converted numeric tier headings into rule breakdown diagram',
            tierCards.map((t) => `# ${t.num} (${t.header})`).join(' · '),
            `${tierCards.length}-column ${rootLabel} diagram`
          );
          bi = nCursor;
          continue;
        }
      }

      structuredBlocks.push(currBlk);
      bi++;
    }
    finalBlocks = structuredBlocks;
  }

  return {
    metadata: {
      chapterNumber,
      chapterTitle,
      chapterSubtitle
    },
    blocks: assignOverrideKeys(finalBlocks)
  };
}

function isTreeConnectorLine(line: string): boolean {
  const raw = line || '';
  const t = raw.trim();
  if (!t) return false;
  // Ignore horizontal rules "---" or "───"
  if (/^[-─_]{3,}$/.test(t)) return false;
  // Unicode box-drawing characters commonly used in trees (must include a branch corner ├ └ ╭ ╰; plain │ text │ rows are boxes/tables)
  if (/[├└╭╰]/.test(t) && /^[ \t│|¦├└╭╰┬┼─\-_+`\\]+/.test(raw)) {
    return true;
  }
  // ASCII tree patterns like "|-- ", "+-- ", "`-- ", "|   +-- " (require 2+ dashes for +, `, \ so escaped markdown bullets like "\- " never trigger tree detection)
  if (/^(?:[ \t]*[|¦])*[ \t]*(?:[+`\\]\s*[-_]{2,4}|[|¦]\s*[-_]{1,4})\s+\S/.test(raw)) {
    return true;
  }
  // Standalone vertical connector line "|" or "│" between tree branches
  if (/^[ \t|¦│]+$/.test(raw) && /[|¦│]/.test(raw)) {
    return true;
  }
  return false;
}

function isTreeStartAt(lines: string[], index: number): boolean {
  if (index >= lines.length) return false;
  const line = lines[index];
  const trimmed = line.trim();
  if (!trimmed) return false;

  if (isTreeConnectorLine(line)) return true;

  // Check if this line is a short root header immediately followed by a tree connector line
  if (
    trimmed.length <= 95 &&
    !trimmed.endsWith('.') &&
    !isTableStart(trimmed) &&
    !isCalloutHeader(trimmed) &&
    !matchOptionLine(trimmed)
  ) {
    let peek = index + 1;
    while (peek < lines.length && lines[peek].trim() === '' && peek - index <= 2) {
      peek++;
    }
    if (peek < lines.length && isTreeConnectorLine(lines[peek])) {
      return true;
    }
  }

  return false;
}

function tryParseHierarchyTree(
  lines: string[],
  startIndex: number,
  blockId: string
): { block: ParsedBlock; nextIndex: number } | null {
  if (!isTreeStartAt(lines, startIndex)) {
    return null;
  }

  let currIdx = startIndex;
  let rootLabel = 'Conceptual Hierarchy';
  const firstRaw = lines[currIdx];
  const firstTrimmed = firstRaw.trim();

  // Check if the first line is the Root Title (e.g. "GROWTH" or "TREE: GROWTH" or "### GROWTH")
  if (!isTreeConnectorLine(firstRaw)) {
    rootLabel = firstTrimmed
      .replace(/^(?:TREE|HIERARCHY|TAXONOMY|DIAGRAM|CONCEPT\s+TREE)\s*[:\-–]\s*/i, '')
      .replace(/^#+\s*/, '')
      .replace(/^\*\*+(.*?)\*\*+$/, '$1')
      .trim() || 'Conceptual Hierarchy';
    currIdx++;
  }

  const rawNodes: { label: string; cornerIdx: number }[] = [];
  const rawCollectedLines: string[] = [firstTrimmed];

  while (currIdx < lines.length) {
    const rawLine = lines[currIdx];
    const trimmed = rawLine.trim();

    if (trimmed === '' || /^```/.test(trimmed)) {
      let peek = currIdx + 1;
      while (peek < lines.length && (lines[peek].trim() === '' || /^```/.test(lines[peek].trim())) && peek - currIdx <= 3) {
        peek++;
      }
      if (peek < lines.length && isTreeConnectorLine(lines[peek])) {
        currIdx = peek;
        continue;
      }
      if (/^```/.test(trimmed)) {
        currIdx++;
      }
      break;
    }

    if (!isTreeConnectorLine(rawLine)) {
      break;
    }

    rawCollectedLines.push(rawLine);

    // Match tree prefix and label content
    const branchMatch = rawLine.match(/^([ \t│|¦]*[├└╭╰+`\\][─\-_\s]*|[ \t│|¦]+)(.*)$/);
    if (!branchMatch) {
      currIdx++;
      continue;
    }

    const prefix = branchMatch[1].replace(/\t/g, '    ');
    const labelText = branchMatch[2].trim();

    // If line is purely vertical connector bars (e.g. "│" or "│   │") with no text label, skip node creation
    if (!labelText || /^[│|¦─\-_\s]+$/.test(labelText)) {
      currIdx++;
      continue;
    }

    // Find column offset of the branch corner (├, └, ╭, ╰, +, `)
    let cornerIdx = -1;
    for (let c = prefix.length - 1; c >= 0; c--) {
      if ('├└╭╰+`\\'.includes(prefix[c])) {
        cornerIdx = c;
        break;
      }
    }
    if (cornerIdx === -1) {
      cornerIdx = prefix.length;
    }

    rawNodes.push({
      label: labelText,
      cornerIdx
    });
    currIdx++;
  }

  // Must have at least 2 nodes to be a valid hierarchy tree
  if (rawNodes.length < 2) {
    return null;
  }

  // Normalize cornerIdx column positions into discrete depth levels (1, 2, 3...)
  const uniqueCols = Array.from(new Set(rawNodes.map((n) => n.cornerIdx))).sort((a, b) => a - b);
  const levelCols: number[] = [];
  for (const col of uniqueCols) {
    if (levelCols.length === 0 || col - levelCols[levelCols.length - 1] >= 2) {
      levelCols.push(col);
    }
  }

  let prevDepth = 0;
  const flatItems = rawNodes.map((n, idx) => {
    let levelIdx = 0;
    for (let i = 0; i < levelCols.length; i++) {
      if (n.cornerIdx >= levelCols[i] - 1) {
        levelIdx = i;
      }
    }
    const depth = Math.min(levelIdx + 1, prevDepth + 1);
    prevDepth = depth;
    return {
      id: `${blockId}-node-${idx + 1}`,
      label: sanitizeInlineText(n.label),
      depth
    };
  });

  // Build nested HierarchyTreeNode[] structure
  const branches: HierarchyTreeNode[] = [];
  const stack: HierarchyTreeNode[] = [];

  for (const item of flatItems) {
    const node: HierarchyTreeNode = {
      id: item.id,
      label: item.label,
      depth: item.depth,
      children: []
    };

    while (stack.length > 0 && stack[stack.length - 1].depth >= node.depth) {
      stack.pop();
    }

    if (stack.length === 0) {
      branches.push(node);
    } else {
      stack[stack.length - 1].children.push(node);
    }

    stack.push(node);
  }

  return {
    block: {
      id: blockId,
      type: 'hierarchy-tree',
      rawText: rawCollectedLines.join('\n'),
      title: rootLabel,
      treeData: {
        rootLabel,
        branches
      }
    },
    nextIndex: Math.max(currIdx, startIndex + 1)
  };
}

function isBoxBorderLine(text: string): boolean {
  const t = (text || '').trim();
  return /^(?:(?:\+[=\-:]{2,})+\+|[┌├└][─┬┼┴═]{2,}[┐┤┘])$/.test(t);
}

function isBoxRowLine(text: string): boolean {
  const t = (text || '').trim();
  return /^(?:\|.*\|$|│.*│$)$/.test(t);
}

function isTableStart(text: string): boolean {
  if (/^(?:TABLE|TABULAR)\b/i.test(text)) return true;
  if (isBoxBorderLine(text)) return true;
  const parts = text.split('|');
  if (parts.length >= 3) return true;
  if (parts.length === 2 && (text.startsWith('|') || text.endsWith('|'))) return true;
  return false;
}

function isMatchingHeader(text: string): boolean {
  if (/^(?:MATCHING|MATCH|MATCH\s+THE\s+FOLLOWING|MATCHING\s+EXERCISE|MATCHING\s+QUESTION|PAIR\s+THE\s+FOLLOWING)\b/i.test(text)) return true;
  if (/^(?:Match|Pair|Connect|Associate)\s+(?:the\s+following|each|column|all|the\s+items|terms)\b/i.test(text)) return true;
  if (/^(?:QUESTION|PROBLEM|EXERCISE)\s*([0-9A-ZIVXLC\.]*)?\s*[:\-–\.]\s*(?:.*match.*)$/i.test(text)) return true;
  if (/^(\d+|[IVXLCDM]+)[\.\)]\s+.*?\s+(?:[-–—|]|->|–>)\s+([A-Za-z])[\.\)]\s+/.test(text)) return true;
  return false;
}

function isSpecialBlockBoundary(text: string): boolean {
  if (/^(?:```|~~~)/.test(text.trim())) return true;
  if (isBoxBorderLine(text)) return true;
  if (isTreeConnectorLine(text)) return true;
  if (isFlowChartConnectorLine(text)) return true;
  if (isHeadingLine(text)) return true;
  if (isCalloutHeader(text)) return true;
  if (matchStatHeader(text) !== null) return true;
  if (matchPullQuoteHeader(text) !== null) return true;
  if (matchStepHeader(text) !== null) return true;
  if (matchFormulaHeader(text) !== null) return true;
  if (matchLeadHeader(text) !== null) return true;
  if (isTableStart(text)) return true;
  if (isMatchingHeader(text)) return true;
  if (matchQuestionHeader(text) !== null) return true;
  if (matchOptionLine(text) !== null) return true;
  if (matchAnswerLine(text) !== null) return true;
  if (matchExplanationLine(text) !== null) return true;
  if (text.startsWith('>')) return true;
  if (/^\\?[-*•◦]\s+/.test(text)) return true;
  if (/^\d+[\.\)]\s+/.test(text)) return true;
  if (/^(\*{3,}|-{3,}|_{3,}|❦|✦|•\s*•\s*•)$/.test(text)) return true;
  if (/^(\[\^?\d+\][:\s]+)/.test(text)) return true;
  return false;
}

function tryParseAsciiBoxTable(
  lines: string[],
  startIndex: number,
  blockId: string
): { block: ParsedBlock; nextIndex: number } | null {
  const firstTrimmed = lines[startIndex].trim();
  let caption: string | undefined = undefined;
  let currIdx = startIndex;

  // Optional "TABLE: ..." caption before box border
  const tableHeaderMatch = firstTrimmed.match(/^(?:TABLE|TABULAR)\s*([0-9A-Z\.]*)?\s*[:\-–]\s*(.*)$/i);
  if (tableHeaderMatch) {
    const num = tableHeaderMatch[1] ? tableHeaderMatch[1].trim() : '';
    const desc = tableHeaderMatch[2] ? tableHeaderMatch[2].trim() : '';
    caption = num ? `Table ${num}: ${desc}` : desc || 'Table';
    currIdx++;
    while (currIdx < lines.length && lines[currIdx].trim() === '') {
      currIdx++;
    }
    if (currIdx >= lines.length) return null;
  }

  const startLine = lines[currIdx].trim();
  const startsWithBorder = isBoxBorderLine(startLine);
  const startsWithBoxRowAndBorder =
    isBoxRowLine(startLine) &&
    currIdx + 1 < lines.length &&
    isBoxBorderLine(lines[currIdx + 1].trim());

  if (!startsWithBorder && !startsWithBoxRowAndBorder) {
    return null;
  }

  let borderCount = 0;
  const sections: string[][][] = [];
  let currentSection: string[][] = [];

  const splitBoxCells = (rowStr: string): string[] => {
    const pipeChar = rowStr.trim().startsWith('│') ? '│' : '|';
    let inner = rowStr.trim();
    if (inner.startsWith(pipeChar)) inner = inner.slice(1);
    if (inner.endsWith(pipeChar)) inner = inner.slice(0, -1);
    return inner.split(pipeChar === '│' ? /[│|]/ : '|').map((c) => c.trim());
  };

  let hasFlowchartTee = false;

  while (currIdx < lines.length) {
    const t = lines[currIdx].trim();
    if (t === '') break;

    if (isBoxBorderLine(t)) {
      if (/^└.*┬.*┘$/.test(t)) {
        hasFlowchartTee = true;
      }
      borderCount++;
      if (currentSection.length > 0) {
        sections.push(currentSection);
        currentSection = [];
      }
      currIdx++;
      continue;
    }

    if (isBoxRowLine(t)) {
      currentSection.push(splitBoxCells(t));
      currIdx++;
      continue;
    }

    break;
  }

  if (currentSection.length > 0) {
    sections.push(currentSection);
  }

  // If the box ends with a downward connector tee (└─┬─┘) or is immediately followed by flowchart connectors/arrows, defer to tryParseFlowChart
  if (hasFlowchartTee) {
    return null;
  }
  if (currIdx < lines.length) {
    const nextTrimmed = lines[currIdx].trim();
    if (nextTrimmed && (isFlowChartConnectorLine(lines[currIdx]) || /^[▼▲↓↑▽△]/.test(nextTrimmed))) {
      return null;
    }
  }

  const allRawRows = sections.flat();
  if (borderCount < 1 || allRawRows.length < 2) {
    return null;
  }

  const maxCols = Math.max(...allRawRows.map((r) => r.length));

  // Case A: Single-cell rows inside box (e.g. Title Banner + "Key : Value" rows)
  if (maxCols === 1) {
    let bodySections = sections;
    if (!caption && sections.length >= 2 && sections[0].length === 1) {
      caption = sections[0][0][0].trim();
      bodySections = sections.slice(1);
    }

    const bodyLines = bodySections.flat().map((r) => r[0].trim()).filter(Boolean);
    if (bodyLines.length === 0) return null;

    // Detect structured Key : Value (or Key -> Value / Key — Value) matrix lines
    const splitKeyValue = (lineStr: string): [string, string] | null => {
      const colonMatch = lineStr.match(/^([^:]{2,65}?)\s*:\s*(.+)$/);
      if (colonMatch) {
        const key = colonMatch[1].trim();
        const val = colonMatch[2].trim();
        // Guard against URLs ("https://...") and raw timestamps ("12:30")
        if (!/^(?:https?|ftp)$/i.test(key) && !/^\d+$/.test(key) && !val.startsWith('//') && val.length > 0) {
          return [key, val];
        }
      }
      const arrowMatch = lineStr.match(/^(.{2,65}?)\s+(?:->|=>|→|—|–)\s+(.+)$/);
      if (arrowMatch) {
        return [arrowMatch[1].trim(), arrowMatch[2].trim()];
      }
      return null;
    };

    const parsedPairs = bodyLines.map((l) => splitKeyValue(l));
    const matchCount = parsedPairs.filter(Boolean).length;

    if (matchCount >= 2 && matchCount / bodyLines.length >= 0.6) {
      // If first line didn't match key:value and we still had no caption, treat it as caption
      let startRowIdx = 0;
      if (!caption && !parsedPairs[0] && bodyLines.length >= 3) {
        caption = bodyLines[0];
        startRowIdx = 1;
      }

      const matrixRows: string[][] = [];
      for (let i = startRowIdx; i < bodyLines.length; i++) {
        const pair = parsedPairs[i];
        if (pair) {
          matrixRows.push([pair[0], pair[1]]);
        } else {
          matrixRows.push([bodyLines[i], '']);
        }
      }

      const maxKeyLen = Math.max(...matrixRows.map((r) => r[0].length), 1);
      const maxValLen = Math.max(...matrixRows.map((r) => r[1].length), 1);
      const col1Pct = Math.min(44, Math.max(26, Math.round((maxKeyLen / (maxKeyLen + maxValLen)) * 100) + 4));

      return {
        block: {
          id: blockId,
          type: 'table',
          rawText: [caption, ...matrixRows.map((r) => r.join(' | '))].filter(Boolean).join('\n'),
          title: caption,
          tableData: {
            caption,
            headers: [],
            rows: matrixRows,
            columnWidths: [col1Pct, 100 - col1Pct],
            isKeyValueMatrix: true
          }
        },
        nextIndex: Math.max(currIdx, startIndex + 1)
      };
    }

    // Fallback for single-column boxed list/summary
    const headers = caption ? [] : [bodyLines[0]];
    const singleRows = (caption ? bodyLines : bodyLines.slice(1)).map((l) => [l]);
    return {
      block: {
        id: blockId,
        type: 'table',
        rawText: [caption, ...bodyLines].filter(Boolean).join('\n'),
        title: caption,
        tableData: {
          caption,
          headers,
          rows: singleRows
        }
      },
      nextIndex: Math.max(currIdx, startIndex + 1)
    };
  }

  // Case B: Multi-column ASCII / Unicode grid table (+---+---+)
  let workSections = sections;
  if (!caption && sections.length >= 2 && sections[0].length === 1 && sections[0][0].length === 1) {
    caption = sections[0][0][0].trim();
    workSections = sections.slice(1);
  }

  const remainingRows = workSections.flat();
  if (remainingRows.length < 1) return null;

  const colCount = Math.max(...remainingRows.map((r) => r.length));
  const normalizeRow = (r: string[]): string[] => {
    const copy = [...r];
    while (copy.length < colCount) copy.push('');
    return copy.slice(0, colCount);
  };

  const headers = normalizeRow(remainingRows[0]);
  const rawBodyRows = remainingRows.slice(1).map(normalizeRow);

  // Merge wrapped continuation lines in ASCII cells (where col 0 is empty and cols > 0 continue text)
  const mergedRows: string[][] = [];
  for (const r of rawBodyRows) {
    if (mergedRows.length > 0 && r[0] === '' && r.some((c, idx) => idx > 0 && c.length > 0)) {
      const prev = mergedRows[mergedRows.length - 1];
      for (let c = 1; c < colCount; c++) {
        if (r[c]) prev[c] = prev[c] ? `${prev[c]} ${r[c]}` : r[c];
      }
    } else {
      mergedRows.push(r);
    }
  }

  return {
    block: {
      id: blockId,
      type: 'table',
      rawText: [caption, headers.join(' | '), ...mergedRows.map((r) => r.join(' | '))].filter(Boolean).join('\n'),
      title: caption,
      tableData: {
        caption,
        headers,
        rows: mergedRows
      }
    },
    nextIndex: Math.max(currIdx, startIndex + 1)
  };
}

function tryParseTable(
  lines: string[],
  startIndex: number,
  blockId: string
): { block: ParsedBlock; nextIndex: number } | null {
  const line = lines[startIndex].trim();

  let caption: string | undefined = undefined;
  let currIdx = startIndex;

  // Check if starts with TABLE: or Table 1.1: or Tabular:
  const tableHeaderMatch = line.match(/^(?:TABLE|TABULAR)\s*([0-9A-Z\.]*)?\s*[:\-–]\s*(.*)$/i);
  if (tableHeaderMatch) {
    const num = tableHeaderMatch[1] ? tableHeaderMatch[1].trim() : '';
    const desc = tableHeaderMatch[2] ? tableHeaderMatch[2].trim() : '';
    caption = num ? `Table ${num}: ${desc}` : desc || 'Table';
    currIdx++;
    while (currIdx < lines.length && lines[currIdx].trim() === '') {
      currIdx++;
    }
    if (currIdx >= lines.length) return null;
  }

  const firstTableLine = lines[currIdx].trim();
  // Table row must have '|' and at least 2 cells
  if (!firstTableLine.includes('|')) {
    return null;
  }

  const splitCells = (rowText: string): string[] => {
    let t = rowText.trim();
    if (t.startsWith('|')) t = t.slice(1);
    if (t.endsWith('|')) t = t.slice(0, -1);
    return t.split('|').map((c) => c.trim());
  };

  const headers = splitCells(firstTableLine);
  if (headers.length < 2) {
    return null;
  }

  currIdx++;
  let alignments: ('left' | 'center' | 'right')[] | undefined = undefined;

  // Check for markdown separator row, e.g. |---|:---:|---:|
  if (currIdx < lines.length) {
    const sepLine = lines[currIdx].trim();
    if (/^\|?[\s\-:]+(\|[\s\-:]+)+\|?$/.test(sepLine)) {
      const sepParts = splitCells(sepLine);
      alignments = sepParts.map((p) => {
        const trimmedP = p.trim();
        const startColon = trimmedP.startsWith(':');
        const endColon = trimmedP.endsWith(':');
        if (startColon && endColon) return 'center';
        if (endColon) return 'right';
        return 'left';
      });
      currIdx++;
    }
  }

  const rows: string[][] = [];

  while (currIdx < lines.length) {
    const rowLine = lines[currIdx].trim();
    if (rowLine === '') {
      // Lookahead: does the table continue after empty line?
      let peek = currIdx + 1;
      while (peek < lines.length && lines[peek].trim() === '') peek++;
      if (peek < lines.length && lines[peek].trim().includes('|') && !isSpecialBlockBoundary(lines[peek].trim())) {
        currIdx = peek;
        continue;
      }
      break;
    }

    if (!rowLine.includes('|')) {
      break;
    }

    // Stop if line is an explicit special boundary that is not a table row
    if (isSpecialBlockBoundary(rowLine) && !rowLine.startsWith('|')) {
      break;
    }

    const cells = splitCells(rowLine);
    while (cells.length < headers.length) cells.push('');
    rows.push(cells.slice(0, Math.max(headers.length, cells.length)));
    currIdx++;
  }

  if (rows.length === 0 && !tableHeaderMatch) {
    return null;
  }

  return {
    block: {
      id: blockId,
      type: 'table',
      rawText: [headers.join(' | '), ...rows.map((r) => r.join(' | '))].join('\n'),
      title: caption,
      tableData: {
        caption,
        headers,
        rows,
        alignments
      }
    },
    nextIndex: Math.max(currIdx, startIndex + 1)
  };
}

function tryParseMatching(
  lines: string[],
  startIndex: number,
  blockId: string
): { block: ParsedBlock; nextIndex: number } | null {
  const line = lines[startIndex].trim();

  const isMatchHeader = /^(?:MATCHING|MATCH|MATCH\s+THE\s+FOLLOWING|MATCHING\s+EXERCISE|MATCHING\s+QUESTION|PAIR\s+THE\s+FOLLOWING)\s*([0-9A-ZIVXLC\.]*)?\s*[:\-–\.]?\s*(.*)$/i.test(line) ||
    /^(?:Match|Pair|Connect|Associate)\s+(?:the\s+following|each|column|all|the\s+items|terms)\b.*$/i.test(line);
  const isQuestionMatchHeader = /^(?:QUESTION|PROBLEM|EXERCISE)\s*([0-9A-ZIVXLC\.]*)?\s*[:\-–\.]\s*(.*(?:match|matching).*)$/i.test(line);
  const isDirectInlinePair = /^(\d+|[IVXLCDM]+)[\.\)]\s+.*?\s+(?:[-–—|]|->|–>)\s+([A-Za-z])[\.\)]\s+/.test(line);

  if (!isMatchHeader && !isQuestionMatchHeader && !isDirectInlinePair) {
    return null;
  }

  let title = 'Matching Exercise';
  let instruction = '';
  let questionNumber = '';
  let currIdx = startIndex + 1;

  if (isMatchHeader) {
    const match = line.match(/^(?:MATCHING|MATCH|MATCH\s+THE\s+FOLLOWING|MATCHING\s+EXERCISE|MATCHING\s+QUESTION|PAIR\s+THE\s+FOLLOWING)\s*([0-9A-ZIVXLC\.]*)?\s*[:\-–\.]?\s*(.*)$/i);
    if (match) {
      if (match[1]) questionNumber = `Match ${match[1].trim()}`;
      if (match[2]) instruction = match[2].trim();
      title = questionNumber || 'Matching Exercise';
    } else {
      instruction = line;
      title = 'Matching Exercise';
    }
  } else if (isQuestionMatchHeader) {
    const match = line.match(/^(?:QUESTION|PROBLEM|EXERCISE)\s*([0-9A-ZIVXLC\.]*)?\s*[:\-–\.]\s*(.*)$/i);
    if (match) {
      if (match[1]) questionNumber = `Q${match[1].trim()}`;
      if (match[2]) instruction = match[2].trim();
      title = questionNumber || 'Matching Exercise';
    }
  } else if (isDirectInlinePair) {
    currIdx = startIndex;
  }
  const leftItems: MatchingItem[] = [];
  const rightItems: MatchingItem[] = [];
  const autoSolutions: MatchingSolution[] = [];
  let explicitSolutions: MatchingSolution[] = [];
  let explanation = '';
  let leftColumnTitle = 'Column A';
  let rightColumnTitle = 'Column B';
  let currentTargetCol: 'left' | 'right' | 'both' = 'both';

  while (currIdx < lines.length) {
    const currLine = lines[currIdx].trim();

    if (currLine === '') {
      let peek = currIdx + 1;
      while (peek < lines.length && lines[peek].trim() === '') peek++;
      if (peek < lines.length) {
        const peekLine = lines[peek].trim();
        if (
          /^(?:Column\s+[AB12]|Answer|Solution|Key|Explanation|Expl)\b/i.test(peekLine) ||
          /^(\d+|[A-Za-z]|[IVXLCDM]+)[\.\)\-:]\s+/.test(peekLine)
        ) {
          currIdx = peek;
          continue;
        }
      }
      break;
    }

    if (isHeadingLine(currLine) || isCalloutHeader(currLine) || currLine.startsWith('TABLE:')) {
      break;
    }

    // Check for Answer / Solution line
    const ansMatch = currLine.match(/^(?:ANSWER|ANSWERS|SOLUTION|SOLUTIONS|KEY)\s*[:\-–]\s*(.*)$/i);
    if (ansMatch) {
      const ansText = ansMatch[1].trim();
      const pairMatches = ansText.matchAll(/([0-9A-Za-zIVXLCDM]+)\s*(?:[-–—:>=\|]|->|to)\s*([0-9A-Za-zIVXLCDM]+)/gi);
      for (const pm of pairMatches) {
        explicitSolutions.push({
          leftId: pm[1].trim(),
          rightId: pm[2].trim().toUpperCase()
        });
      }
      currIdx++;
      continue;
    }

    // Check for Explanation line
    const expMatch = currLine.match(/^(?:EXPLANATION|RATIONALE|NOTE)\s*[:\-–]\s*(.*)$/i);
    if (expMatch) {
      explanation = expMatch[1].trim();
      currIdx++;
      continue;
    }

    // Check for Column A / Column B headers
    const colHeaderMatch = currLine.match(/^(?:Column|List|Group|Set)\s*([AB12])\s*(?:\((.*?)\))?[:\-–]?\s*$/i);
    if (colHeaderMatch) {
      const colId = colHeaderMatch[1].toUpperCase();
      const colDesc = colHeaderMatch[2] ? ` (${colHeaderMatch[2]})` : '';
      if (colId === 'A' || colId === '1') {
        leftColumnTitle = `Column ${colId}${colDesc}`;
        currentTargetCol = 'left';
      } else {
        rightColumnTitle = `Column ${colId}${colDesc}`;
        currentTargetCol = 'right';
      }
      currIdx++;
      continue;
    }

    // Case 1: Inline pair, e.g. "1. Mitochondria - A. Cellular respiration"
    // or "1) Mitochondria -> A) Cellular respiration"
    // or "1. Mitochondria | A. Cellular respiration"
    const inlinePairMatch = currLine.match(
      /^(\d+|[IVXLCDM]+)[\.\)]\s+(.*?)\s+(?:[-–—|]|->|–>)\s+([A-Za-z])[\.\)]\s+(.*)$/
    );
    if (inlinePairMatch) {
      const lId = inlinePairMatch[1].trim();
      const lText = inlinePairMatch[2].trim();
      const rId = inlinePairMatch[3].trim().toUpperCase();
      const rText = inlinePairMatch[4].trim();
      leftItems.push({ id: lId, text: lText });
      rightItems.push({ id: rId, text: rText });
      autoSolutions.push({ leftId: lId, rightId: rId });
      currIdx++;
      continue;
    }

    // Case 2: Numbered item (left column item)
    // e.g. "1. Prefrontal Cortex" or "1) Prefrontal Cortex"
    const numMatch = currLine.match(/^(\d+|[IVXLCDM]+)[\.\)]\s+(.*)$/);
    if (numMatch && currentTargetCol !== 'right') {
      leftItems.push({
        id: numMatch[1].trim(),
        text: numMatch[2].trim()
      });
      currIdx++;
      continue;
    }

    // Case 3: Lettered item (right column item)
    // e.g. "A. Executive function" or "A) Executive function"
    const letterMatch = currLine.match(/^([A-Za-z])[\.\)]\s+(.*)$/);
    if (letterMatch && currentTargetCol !== 'left') {
      rightItems.push({
        id: letterMatch[1].trim().toUpperCase(),
        text: letterMatch[2].trim()
      });
      currIdx++;
      continue;
    }

    // If instruction was not set and this is the first non-header line without numbering
    if (!instruction && leftItems.length === 0 && rightItems.length === 0) {
      instruction = currLine;
      currIdx++;
      continue;
    }

    // Multiline explanation
    if (explanation) {
      explanation = `${explanation} ${currLine}`;
      currIdx++;
      continue;
    }

    break;
  }

  // Need at least 2 items
  if (leftItems.length < 2 && rightItems.length < 2) {
    return null;
  }

  const solutions = explicitSolutions.length > 0 ? explicitSolutions : autoSolutions;

  return {
    block: {
      id: blockId,
      type: 'question-matching',
      rawText: `${title}\n${instruction}\n${leftItems.map((i) => i.text).join('\n')}`,
      title,
      questionNumber,
      questionText: instruction,
      matchingData: {
        title,
        instruction,
        leftColumnTitle,
        rightColumnTitle,
        leftItems,
        rightItems,
        solutions,
        explanation
      }
    },
    nextIndex: Math.max(currIdx, startIndex + 1)
  };
}

interface QuestionParseOutput {
  block: ParsedBlock;
  nextIndex: number;
}

function matchQuestionHeader(text: string): { questionNumber: string; stem: string; isMcqPrefix: boolean } | null {
  const cleaned = text.trim().replace(/^#{1,5}\s+/, '').trim();
  // Explicit MCQ tags: MCQ:, MCQ 1:, [MCQ] 1:, MCQ 1, **MCQ 1** Stem...
  const boldMcqMatch = cleaned.match(/^(?:\*\*|__)(?:\[?MCQ\]?|QUIZ|ASSESSMENT)(?:\s+([0-9]+|[IVXLCDM]+))?(?:\s*[:\-–\.]\s*)?(?:\*\*|__)(?:\s*[:\-–\.]?\s*(.*))?$/i);
  if (boldMcqMatch) {
    const num = boldMcqMatch[1] ? boldMcqMatch[1].trim() : '';
    return {
      questionNumber: num ? `Q${num.replace(/^Q/i, '')}` : 'MCQ',
      stem: (boldMcqMatch[2] || '').trim(),
      isMcqPrefix: true
    };
  }

  const mcqMatch = cleaned.match(/^(?:\*\*|__)?(?:\[?MCQ\]?|QUIZ|ASSESSMENT)(?:\s+([0-9]+|[IVXLCDM]+))?(?:\s*[:\-–\.]\s*(.*)|(?:\*\*|__)?\s*)$/i);
  if (mcqMatch) {
    const num = mcqMatch[1] ? mcqMatch[1].trim() : '';
    const hasPunct = /[:\-–\.]/.test(cleaned);
    if (num || hasPunct || /^(?:\*\*|__)?(?:\[?MCQ\]?|QUIZ|ASSESSMENT)(?:\*\*|__)?$/i.test(cleaned)) {
      return {
        questionNumber: num ? `Q${num.replace(/^Q/i, '')}` : 'MCQ',
        stem: (mcqMatch[2] || '').replace(/(?:\*\*|__)$/, '').trim(),
        isMcqPrefix: true
      };
    }
  }

  // Bold-wrapped Question tag with optional stem right after: "**Question 1** What is...", "**Question 1:** What is..."
  const boldQMatch = cleaned.match(/^(?:\*\*|__)(?:QUESTION|REVIEW\s+QUESTION|PRACTICE\s+QUESTION|PROBLEM|EXERCISE|DISCUSSION\s+QUESTION)\s+([0-9]+|[IVXLCDM]+)(?:\s*[:\-–\.]\s*)?(?:\*\*|__)(?:\s*[:\-–\.]?\s*(.*))?$/i);
  if (boldQMatch) {
    const num = boldQMatch[1].trim();
    return {
      questionNumber: `Q${num.replace(/^Q/i, '')}`,
      stem: (boldQMatch[2] || '').trim(),
      isMcqPrefix: false
    };
  }

  // Explicit Question tags with number (optional colon/punctuation): "Question 1", "Question 1:", "**Question 12**"
  const numberedQMatch = cleaned.match(/^(?:\*\*|__)?(?:QUESTION|REVIEW\s+QUESTION|PRACTICE\s+QUESTION|PROBLEM|EXERCISE|DISCUSSION\s+QUESTION)\s+([0-9]+|[IVXLCDM]+)(?:\s*[:\-–\.]\s*(.*)|(?:\*\*|__)?\s*)$/i);
  if (numberedQMatch) {
    const num = numberedQMatch[1].trim();
    return {
      questionNumber: `Q${num.replace(/^Q/i, '')}`,
      stem: (numberedQMatch[2] || '').replace(/(?:\*\*|__)$/, '').trim(),
      isMcqPrefix: false
    };
  }

  // Unnumbered Question tags (require explicit colon/dash/dot): "QUESTION: ..." (ignore clinical "Problem: ..." labels unless ending with '?')
  const unnumberedQMatch = cleaned.match(/^(?:\*\*|__)?(?:QUESTION|REVIEW\s+QUESTION|PRACTICE\s+QUESTION|PROBLEM|EXERCISE|DISCUSSION\s+QUESTION)(?:\*\*|__)?\s*[:\-–\.]\s*(.*)$/i);
  if (unnumberedQMatch) {
    const stemText = (unnumberedQMatch[1] || '').replace(/(?:\*\*|__)$/, '').trim();
    const isBareProblemLabel = /^(?:\*\*|__)?PROBLEM(?:\*\*|__)?\s*[:\-–\.]/i.test(cleaned);
    if (!isBareProblemLabel || /\?\s*$/.test(stemText)) {
      return {
        questionNumber: 'Question',
        stem: stemText,
        isMcqPrefix: false
      };
    }
  }

  const shortQMatch = cleaned.match(/^(?:\*\*|__)?Q\s*([0-9]+)(?:\*\*|__)?(?:\s*[:\.\-–\)]\s*(.*)|\s*)$/i);
  if (shortQMatch) {
    let stem = (shortQMatch[2] || '').trim();
    if (/^(?:\*\*|__)/.test(cleaned) && !/^(?:\*\*|__)/.test(stem) && /(?:\*\*|__)$/.test(stem)) {
      stem = stem.replace(/(?:\*\*|__)$/, '').trim();
    }
    return {
      questionNumber: `Q${shortQMatch[1]}`,
      stem,
      isMcqPrefix: false
    };
  }

  return null;
}

function matchOptionLine(text: string): { letter: string; text: string } | null {
  // Matches: A) Text, * A) Text, - (A) Text, • A. Text, [A] Text, **A)** Text
  const withoutBullet = (text || '')
    .trim()
    .replace(/^(?:[-*•◦]\s+)/, '')
    .replace(/^(?:\*\*|__)(?=(?:[A-Ea-e][\.\)]|\([A-Ea-e]\)|\[[A-Ea-e]\]))/, '')
    .trim();
  const match = withoutBullet.match(/^(?:([A-Ea-e])[\.\)]|\(([A-Ea-e])\)|\<([A-Ea-e])\>|\[([A-Ea-e])\])(?:\*\*|__)?\s+(.+)$/);
  if (!match) return null;
  const letter = (match[1] || match[2] || match[3] || match[4]).toUpperCase();
  return {
    letter,
    text: match[5].trim()
  };
}

function splitInlineAnswerAndRationale(text: string): {
  cleanText: string;
  answer?: { letter: string; answerText: string; explanation?: string };
  rationale?: string;
} {
  const trimmed = (text || '').trim();
  if (!trimmed) return { cleanText: '' };

  // Detect trailing "**Answer:** C *Rationale:* ..." or "Answer: B Explanation: ..." inside an option or answer line
  const inlineAnsMatch = trimmed.match(
    /\s+((?:\*\*|__|\*)?(?:Correct\s+Answer|Answer|Ans|Key)(?:\*\*|__|\*)?\s*[:\-–]\s*(?:\*\*|__|\*)?[\s\S]+)$/i
  );
  if (inlineAnsMatch && inlineAnsMatch.index !== undefined) {
    const cleanText = trimmed.slice(0, inlineAnsMatch.index).trim();
    const tail = inlineAnsMatch[1].trim();
    const parsedAns = matchAnswerLine(tail);
    if (parsedAns) {
      return {
        cleanText,
        answer: parsedAns,
        rationale: parsedAns.explanation
      };
    }
  }

  return { cleanText: trimmed };
}

function parseMultipleOptionsOnLine(text: string): { letter: string; text: string }[] | null {
  const trimmed = (text || '')
    .trim()
    .replace(/^(?:[-*•◦]\s+)/, '')
    .trim();
  if (!trimmed) return null;

  // Find candidate option markers at start or preceded by whitespace
  const markerRegex = /(?:^|\s)(\([A-Ea-e]\)|\[[A-Ea-e]\]|[A-Ea-e]\)|^[A-Ea-e]\.)\s+/g;
  const markers: { letter: string; markerStart: number; textStart: number }[] = [];
  let m: RegExpExecArray | null;

  while ((m = markerRegex.exec(trimmed)) !== null) {
    const token = m[1];
    const letter = token.replace(/[^A-Ea-e]/g, '').toUpperCase();
    const tokenOffset = m[0].indexOf(token);
    markers.push({
      letter,
      markerStart: m.index + tokenOffset,
      textStart: m.index + m[0].length
    });
  }

  if (markers.length === 0) return null;
  if (markers[0].markerStart !== 0) return null;

  // Verify sequential lettering (A -> B -> C...) when multiple markers exist on one line
  if (markers.length === 1) {
    const single = matchOptionLine(trimmed);
    return single ? [single] : null;
  }

  let expectedCode = markers[0].letter.charCodeAt(0);
  const seqMarkers: typeof markers = [];
  for (let i = 0; i < markers.length; i++) {
    const code = markers[i].letter.charCodeAt(0);
    if (i === 0 || code === expectedCode + 1) {
      seqMarkers.push(markers[i]);
      expectedCode = code;
    }
  }

  if (seqMarkers.length < 2) {
    const single = matchOptionLine(trimmed);
    return single ? [single] : null;
  }

  const results: { letter: string; text: string }[] = [];
  for (let i = 0; i < seqMarkers.length; i++) {
    const curr = seqMarkers[i];
    const next = seqMarkers[i + 1];
    const optText = trimmed.slice(curr.textStart, next ? next.markerStart : trimmed.length).trim();
    if (optText) {
      results.push({ letter: curr.letter, text: optText });
    }
  }
  return results.length >= 1 ? results : null;
}

function splitStemAndInlineOptions(
  lineText: string,
  lines: string[],
  lineIdx: number
): { stemPart: string; inlineOptions: { letter: string; text: string }[] } | null {
  const trimmed = (lineText || '').trim();
  if (!trimmed) return null;

  // Match inline "(A) ..." or "[A] ..." or "A) ..." inside a stem line (preceded by whitespace)
  const inlineAMatch = trimmed.match(/\s(\([Aa]\)|\[[Aa]\]|[Aa]\))\s+(?=\S)/);
  if (!inlineAMatch || inlineAMatch.index === undefined) {
    return null;
  }

  const stemPart = trimmed.slice(0, inlineAMatch.index).trim();
  const optionsRemainder = trimmed.slice(inlineAMatch.index).trim();
  if (!stemPart || !optionsRemainder) return null;

  // Case 1: Same line also contains (B) or more options: e.g. "Which ...? (A) Foo (B) Bar"
  const multi = parseMultipleOptionsOnLine(optionsRemainder);
  if (multi && multi.length >= 2 && multi[0].letter === 'A' && multi[1].letter === 'B') {
    return { stemPart, inlineOptions: multi };
  }

  // Case 2: Trailing "(A) Foo" followed on next non-empty line by "(B) Bar"
  let peek = lineIdx + 1;
  while (peek < lines.length && lines[peek].trim() === '' && peek - lineIdx <= 2) {
    peek++;
  }
  if (peek < lines.length) {
    const nextMulti = parseMultipleOptionsOnLine(lines[peek].trim());
    const nextOpt = nextMulti ? nextMulti[0] : matchOptionLine(lines[peek].trim());
    if (nextOpt && nextOpt.letter === 'B') {
      const firstOpt = matchOptionLine(optionsRemainder);
      if (firstOpt && firstOpt.letter === 'A') {
        return { stemPart, inlineOptions: [firstOpt] };
      }
    }
  }

  return null;
}

function matchAnswerLine(text: string): { letter: string; answerText: string; explanation?: string } | null {
  const match = text
    .trim()
    .match(/^(?:[-*•◦]\s+)?(?:\*\*|__|\*)?(?:Correct\s+Answer|Answer|Ans|Correct|Key)(?:\*\*|__|\*)?\s*[:\-–]\s*(?:\*\*|__|\*)?(.+)$/i);
  if (!match) return null;
  let rawContent = match[1].trim();
  let inlineExplanation: string | undefined;

  // Check if "*Rationale:* ..." or "Explanation: ..." follows on the same line after the answer letter
  const rationaleSplit = rawContent.match(
    /\s+((?:\*\*|__|\*)?(?:Explanation|Rationale|Solution|Why)(?:\*\*|__|\*)?\s*[:\-–]\s*(?:\*\*|__|\*)?[\s\S]+)$/i
  );
  if (rationaleSplit && rationaleSplit.index !== undefined) {
    const rationalePart = rationaleSplit[1].trim();
    rawContent = rawContent.slice(0, rationaleSplit.index).trim();
    const parsedExp = matchExplanationLine(rationalePart);
    if (parsedExp) {
      inlineExplanation = parsedExp;
    }
  }

  const letterMatch = rawContent.match(/^(?:\*\*|__|\*)?(?:\(([A-Ea-e])\)|\[([A-Ea-e])\]|([A-Ea-e])(?=[\.\):\s\*]|$))(?:\*\*|__|\*)?(?:\s*[:\-–\.]\s*(.*)|\s+(.*))?$/);
  if (!letterMatch) return null;
  const letter = (letterMatch[1] || letterMatch[2] || letterMatch[3]).toUpperCase();
  const punctRest = letterMatch[4] ? letterMatch[4].trim() : undefined;
  return {
    letter,
    answerText: rawContent,
    explanation: inlineExplanation || punctRest
  };
}

function matchExplanationLine(text: string): string | null {
  const match = text
    .trim()
    .match(/^(?:[-*•◦]\s+)?(?:\*\*|__|\*)?(?:Explanation|Rationale|Solution|Why)(?:\*\*|__|\*)?\s*[:\-–]\s*(?:\*\*|__|\*)?(.+)$/i);
  if (!match) return null;
  return match[1].replace(/^(?:\*\*|__|\*)\s*/, '').trim();
}

function hasMcqOptionsAhead(lines: string[], startIndex: number): boolean {
  // Check if startIndex itself splits into stem + inline (A) followed by (B)
  const firstTrimmed = lines[startIndex]?.trim() || '';
  if (splitStemAndInlineOptions(firstTrimmed, lines, startIndex)) {
    return true;
  }

  let sawStemBlank = false;
  for (let j = startIndex + 1; j < Math.min(lines.length, startIndex + 7); j++) {
    const nextT = lines[j].trim();
    if (nextT === '') {
      if (sawStemBlank) break;
      sawStemBlank = true;
      continue;
    }
    const opt = matchOptionLine(nextT);
    if (opt && opt.letter === 'A') {
      // Confirm (B) follows on the next 1-2 lines so prose starting with "A. ..." isn't misclassified
      for (let k = j + 1; k < Math.min(lines.length, j + 3); k++) {
        const bTrimmed = lines[k].trim();
        if (!bTrimmed) continue;
        const bOpt = matchOptionLine(bTrimmed);
        if (bOpt && bOpt.letter === 'B') return true;
        break;
      }
      return false;
    }

    if (splitStemAndInlineOptions(nextT, lines, j)) {
      return true;
    }

    if (
      isHeadingLine(nextT) ||
      matchQuestionHeader(nextT) !== null ||
      isCalloutHeader(nextT) ||
      /^\d+[\.\)]\s+/.test(nextT) ||
      /^[-*•◦]\s+/.test(nextT) ||
      isTableStart(nextT) ||
      /^(\*{3,}|-{3,}|_{3,})$/.test(nextT)
    ) {
      break;
    }
  }

  return false;
}

function tryParseQuestionOrMcq(lines: string[], startIndex: number, blockId: string): QuestionParseOutput | null {
  const firstLine = lines[startIndex].trim();

  // 1. Check explicit MCQ or Question header:
  const headerMatch = matchQuestionHeader(firstLine);

  // 2. Or numbered question ("1. What ...?") or clinical vignette / standalone stem followed by (A) / (B) options
  let isNumberedCandidate = false;
  let candidateNum = '';
  let candidateStem = '';

  if (!headerMatch) {
    const numMatch = firstLine.match(/^(\d+)[\.\)]\s+(.+)$/);
    if (numMatch) {
      let hasOptionAhead = splitStemAndInlineOptions(numMatch[2].trim(), lines, startIndex) !== null;
      if (!hasOptionAhead) {
        for (let j = startIndex + 1; j < Math.min(lines.length, startIndex + 6); j++) {
          const nextT = lines[j].trim();
          if (nextT === '') continue;
          if (matchOptionLine(nextT)) {
            hasOptionAhead = true;
            break;
          }
          if (/^\d+[\.\)]\s+/.test(nextT) || isHeadingLine(nextT)) break;
        }
      }

      if (hasOptionAhead) {
        isNumberedCandidate = true;
        candidateNum = `Q${numMatch[1]}`;
        candidateStem = numMatch[2].trim();
      }
    }
  }

  if (!headerMatch && !isNumberedCandidate) {
    const isPlainStarter =
      !isHeadingLine(firstLine) &&
      !isCalloutHeader(firstLine) &&
      !matchOptionLine(firstLine) &&
      !matchAnswerLine(firstLine) &&
      !matchExplanationLine(firstLine) &&
      !/^[-*•◦]\s+/.test(firstLine) &&
      !/^\d+[\.\)]\s+/.test(firstLine) &&
      !isTableStart(firstLine) &&
      !firstLine.startsWith('>');

    if (isPlainStarter && hasMcqOptionsAhead(lines, startIndex)) {
      isNumberedCandidate = true;
      candidateNum = 'MCQ';
      candidateStem = firstLine;
    }
  }

  if (!headerMatch && !isNumberedCandidate) {
    return null;
  }

  const qNum = headerMatch ? headerMatch.questionNumber : candidateNum;
  let qStem = headerMatch ? headerMatch.stem : candidateStem;
  const isExplicitMcq = headerMatch ? headerMatch.isMcqPrefix : false;

  const options: { letter: string; text: string; isCorrect?: boolean }[] = [];
  let correctAnswer: string | undefined;
  let answerLabel: string | undefined;
  let explanation: string | undefined;

  const pushOption = (letter: string, rawOptText: string) => {
    const split = splitInlineAnswerAndRationale(rawOptText);
    options.push({
      letter,
      text: split.cleanText || rawOptText,
      isCorrect: false
    });
    if (split.answer) {
      correctAnswer = split.answer.letter;
      answerLabel = split.answer.answerText;
      const exp = split.rationale || split.answer.explanation;
      if (exp) {
        explanation = explanation ? `${explanation} ${exp}` : exp;
      }
    }
  };

  let currIdx = startIndex + 1;
  let splitHitInlineOptions = false;

  // Check if stem already on startIndex ended with inline "(A) ... "
  if (qStem) {
    const splitHeaderStem = splitStemAndInlineOptions(qStem, lines, startIndex);
    if (splitHeaderStem) {
      qStem = splitHeaderStem.stemPart;
      for (const opt of splitHeaderStem.inlineOptions) {
        pushOption(opt.letter, opt.text);
      }
      splitHitInlineOptions = true;
    }
  }

  // Collect multi-line stem before options (unless startIndex already yielded inline options)
  while (!splitHitInlineOptions && currIdx < lines.length) {
    const nextLine = lines[currIdx].trim();
    if (nextLine === '') {
      let peek = currIdx + 1;
      while (peek < lines.length && lines[peek].trim() === '') peek++;
      if (peek < lines.length) {
        const peekT = lines[peek].trim();
        if (matchOptionLine(peekT) || matchAnswerLine(peekT) || matchExplanationLine(peekT)) {
          currIdx = peek;
          continue;
        }
        if (
          qStem === '' &&
          !isHeadingLine(peekT) &&
          matchQuestionHeader(peekT) === null &&
          !isCalloutHeader(peekT) &&
          !isTableStart(peekT) &&
          !/^(\*{3,}|-{3,}|_{3,})$/.test(peekT)
        ) {
          currIdx = peek;
          continue;
        }
      }
      break;
    }

    if (
      matchOptionLine(nextLine) ||
      matchAnswerLine(nextLine) ||
      matchExplanationLine(nextLine) ||
      isSpecialBlockBoundary(nextLine)
    ) {
      break;
    }

    const inlineSplit = splitStemAndInlineOptions(nextLine, lines, currIdx);
    if (inlineSplit) {
      qStem = qStem ? `${qStem} ${inlineSplit.stemPart}` : inlineSplit.stemPart;
      for (const opt of inlineSplit.inlineOptions) {
        pushOption(opt.letter, opt.text);
      }
      currIdx++;
      break;
    }

    qStem = qStem ? `${qStem} ${nextLine}` : nextLine;
    currIdx++;
  }

  // Collect options: A) ..., B) ..., C) ..., D) ... and Answer / Explanation lines
  while (currIdx < lines.length) {
    const nextLine = lines[currIdx].trim();
    if (nextLine === '') {
      let peek = currIdx + 1;
      while (peek < lines.length && lines[peek].trim() === '') peek++;
      if (
        peek < lines.length &&
        (matchOptionLine(lines[peek].trim()) ||
          matchAnswerLine(lines[peek].trim()) ||
          matchExplanationLine(lines[peek].trim()))
      ) {
        currIdx = peek;
        continue;
      }
      break;
    }

    const ansMatch = matchAnswerLine(nextLine);
    if (ansMatch) {
      correctAnswer = ansMatch.letter;
      answerLabel = ansMatch.answerText;
      if (ansMatch.explanation) {
        explanation = ansMatch.explanation;
      }
      currIdx++;
      continue;
    }

    const expMatch = matchExplanationLine(nextLine);
    if (expMatch) {
      explanation = explanation ? `${explanation} ${expMatch}` : expMatch;
      currIdx++;
      continue;
    }

    const multiOpts = parseMultipleOptionsOnLine(nextLine);
    if (multiOpts && multiOpts.length > 0) {
      for (const optMatch of multiOpts) {
        pushOption(optMatch.letter, optMatch.text);
      }
      currIdx++;
      continue;
    }

    const optMatch = matchOptionLine(nextLine);
    if (optMatch) {
      pushOption(optMatch.letter, optMatch.text);
      currIdx++;
      continue;
    }

    // Support multiline option text or multiline explanation
    if ((options.length > 0 || explanation) && !isSpecialBlockBoundary(nextLine)) {
      if (explanation) {
        explanation = `${explanation} ${nextLine}`;
      } else {
        const merged = `${options[options.length - 1].text} ${nextLine}`;
        const split = splitInlineAnswerAndRationale(merged);
        options[options.length - 1].text = split.cleanText || merged;
        if (split.answer) {
          correctAnswer = split.answer.letter;
          answerLabel = split.answer.answerText;
          const exp = split.rationale || split.answer.explanation;
          if (exp) {
            explanation = explanation ? `${explanation} ${exp}` : exp;
          }
        }
      }
      currIdx++;
      continue;
    }

    break;
  }

  // If answer was identified, mark matching option as correct
  if (correctAnswer) {
    const found = options.find((o) => o.letter.toUpperCase() === correctAnswer?.toUpperCase());
    if (found) {
      found.isCorrect = true;
    }
  }

  // Answer-key entry (e.g., Part 4: "Question 1\n\n* Correct Answer: (C) 4:1\n* Explanation: ...")
  if (options.length === 0 && !qStem && (correctAnswer || explanation)) {
    return {
      block: {
        id: blockId,
        type: 'answer-key-entry',
        rawText: answerLabel || (correctAnswer ? `(${correctAnswer})` : ''),
        questionNumber: qNum || 'Question',
        correctAnswer,
        explanation
      },
      nextIndex: Math.max(currIdx, startIndex + 1)
    };
  }

  // If we found options or it was an explicit MCQ with a non-empty stem
  if (options.length >= 1 || (isExplicitMcq && qStem)) {
    return {
      block: {
        id: blockId,
        type: 'question-mcq',
        rawText: qStem,
        questionNumber: qNum || 'MCQ',
        questionText: qStem,
        options,
        correctAnswer,
        explanation
      },
      nextIndex: Math.max(currIdx, startIndex + 1)
    };
  }

  // If no options, but had question header (e.g. "QUESTION 1: ...", "EXERCISE: ...")
  if (headerMatch && !isExplicitMcq && qStem) {
    return {
      block: {
        id: blockId,
        type: 'question-open',
        rawText: qStem,
        questionNumber: qNum || 'Question',
        questionText: qStem,
        hintOrAnswer: correctAnswer ? `Answer: ${answerLabel || correctAnswer}${explanation ? ` — ${explanation}` : ''}` : explanation
      },
      nextIndex: Math.max(currIdx, startIndex + 1)
    };
  }

  return null;
}

function matchStatHeader(text: string): { statValue: string; statLabel: string } | null {
  const match = text.match(/^(?:STAT|METRIC|KEY\s+STAT|BIG_STAT)\s*[:\-–—]\s*(.*?)$/i);
  if (!match) return null;
  const content = match[1].trim();
  const parts = content.split(/\s*\|\s*/);
  if (parts.length >= 2) {
    return {
      statValue: parts[0].trim(),
      statLabel: parts.slice(1).join(' — ').trim()
    };
  }
  const dashParts = content.split(/\s+[-—–]\s+(.+)/);
  if (dashParts.length > 1) {
    return {
      statValue: dashParts[0].trim(),
      statLabel: dashParts[1].trim()
    };
  }
  return {
    statValue: content,
    statLabel: ''
  };
}

function matchPullQuoteHeader(text: string): { quote: string; author?: string } | null {
  const match = text.match(/^(?:PULLQUOTE|PULL_QUOTE|FEATURED\s+QUOTE|HIGHLIGHT)\s*[:\-–—]\s*(.*?)$/i);
  if (!match) return null;
  const content = match[1].trim();
  const quoteMatch = content.match(/^["“']?(.*?)["”']?(?:\s*[—\-–]{1,2}\s*(.*?))?$/);
  return {
    quote: quoteMatch ? quoteMatch[1].trim() : content,
    author: quoteMatch && quoteMatch[2] ? quoteMatch[2].trim() : undefined
  };
}

function matchStepHeader(text: string): { stepNumber: string; title: string; text: string } | null {
  const match = text.match(/^(?:STEP|PHASE|STAGE|MILESTONE)\s*([0-9A-ZIVXLC]+)?\s*[:\-–—]\s*(.*?)$/i);
  if (!match) return null;
  const num = match[1] ? match[1].trim() : '01';
  const content = match[2].trim();
  const parts = content.split(/\s*\|\s*/);
  if (parts.length >= 2) {
    return {
      stepNumber: num,
      title: parts[0].trim(),
      text: parts.slice(1).join(' ').trim()
    };
  }
  const colonParts = content.split(/[:\.]\s+(.+)/);
  if (colonParts.length > 1) {
    return {
      stepNumber: num,
      title: colonParts[0].trim(),
      text: colonParts[1].trim()
    };
  }
  return {
    stepNumber: num,
    title: `Step ${num}`,
    text: content
  };
}

function matchFormulaHeader(text: string): { title: string; notation: string; description: string } | null {
  const match = text.match(/^(?:FORMULA|EQUATION|RELATION|AXIOM_BOX)\s*[:\-–—]\s*(.*?)$/i);
  if (!match) return null;
  const content = match[1].trim();
  const parts = content.split(/\s*\|\s*/);
  if (parts.length >= 3) {
    return {
      title: parts[0].trim(),
      notation: parts[1].trim(),
      description: parts.slice(2).join(' ').trim()
    };
  } else if (parts.length === 2) {
    return {
      title: parts[0].trim(),
      notation: parts[1].trim(),
      description: ''
    };
  }
  return {
    title: 'Equation',
    notation: content,
    description: ''
  };
}

function matchLeadHeader(text: string): { leadText: string } | null {
  const match = text.match(/^(?:LEAD|LEAD_IN|ABSTRACT_LEAD|PROLOGUE)\s*[:\-–—]\s*(.*?)$/i);
  if (!match) return null;
  return {
    leadText: match[1].trim()
  };
}

function isCalloutHeader(text: string): boolean {
  return matchCalloutHeader(text) !== null;
}

function matchCalloutHeader(text: string): {
  type: CalloutType;
  title: string;
  remainingInlineText?: string;
  styleId: string;
} | null {
  const match = matchCalloutLine(text, activeCalloutConfig);
  if (!match) return null;
  return {
    type: match.type,
    title: match.title,
    remainingInlineText: match.remainingInlineText,
    styleId: match.styleId
  };
}

function isHeadingLine(text: string): boolean {
  if (text.startsWith('#')) return true;
  if (/^(?:\d+\\?\.\d+(?:\\?\.\d+)?\s+[A-Z].*|Section\s+(?:\d+|[IVXLCDM]+)(?:\s*[:\-–—.]\s*.*|$)|Part\s+(?:\d+|[IVXLCDM]+)(?:\s*[:\-–—.]\s*.*|$))$/i.test(text)) return true;
  if (/^(CHAPTER\s+[\dA-ZIVXLC]+|PART\s+[\dA-ZIVXLC]+)/i.test(text)) return true;
  if (/^(?:REVIEW\s+QUESTIONS|CHAPTER\s+EXERCISES|PRACTICE\s+QUESTIONS|SELF-ASSESSMENT|CONCEPTUAL\s+PROBLEMS)$/i.test(text.trim())) return true;
  return false;
}

const PLAIN_HEADING_PHRASES = new Set([
  'introduction', 'overview', 'background', 'objectives', 'aims', 'definitions',
  'terminology', 'key terms', 'key concepts', 'causes', 'etiology', 'aetiology',
  'risk factors', 'pathophysiology', 'pathogenesis', 'mechanisms', 'anatomy',
  'physiology', 'histology', 'embryology', 'classification', 'types', 'stages',
  'grades', 'epidemiology', 'incidence', 'prevalence', 'clinical features',
  'clinical presentation', 'signs', 'symptoms', 'signs and symptoms', 'presentation',
  'examination', 'investigations', 'diagnosis', 'diagnostic criteria',
  'differential diagnosis', 'differentials', 'management', 'treatment', 'therapy',
  'pharmacology', 'medications', 'drugs', 'procedures', 'surgery', 'complications',
  'prognosis', 'prevention', 'screening', 'follow-up', 'summary', 'key points',
  'key takeaways', 'conclusion', 'conclusions', 'questions', 'review questions',
  'practice questions', 'answers', 'references', 'further reading', 'clinical pearls',
  'pearls', 'red flags', 'warning signs', 'approach', 'algorithm', 'examples',
  'example', 'note', 'important', 'clinical correlation', 'applied anatomy'
]);

const MINOR_TITLE_WORDS = new Set([
  'a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'from', 'in', 'into', 'nor',
  'of', 'on', 'or', 'over', 'per', 'the', 'to', 'via', 'with', 'without'
]);

/** True for an unmarked standalone section title that should end a callout box. */
function looksLikePlainSectionHeading(
  text: string,
  lines?: string[],
  idx?: number,
  afterBlankLine: boolean = false
): boolean {
  const t = (text || '').trim();
  if (t.length < 2 || t.length > 84 || /[.,;:!?|]/.test(t)) return false;
  if (/^(?:[-*+•◦▪]\s+|\d+[.)]\s+|[a-zA-Z][.)]\s+)/.test(t)) return false;
  const words = t.split(/\s+/).filter(Boolean);
  if (words.length === 0 || words.length > 8) return false;
  if (!/^[A-Z0-9"“'([]/.test(t)) return false;

  const known = PLAIN_HEADING_PHRASES.has(t.toLowerCase().replace(/[:：]$/, ''));
  const significant = words.filter((w, i) =>
    i === 0 || i === words.length - 1 || !MINOR_TITLE_WORDS.has(w.toLowerCase().replace(/[^a-z]/gi, '').toLowerCase())
  );
  let capped = 0;
  for (const w of significant) if (/^[A-Z0-9"“'([]/.test(w)) capped++;
  const titleLike = significant.length > 0 && capped / significant.length >= 0.75;
  // Known section words can end a callout on the very next line; other title-like
  // lines need a blank line before them so multi-paragraph boxes stay intact.
  if (!known && !(afterBlankLine && titleLike)) return false;

  if (lines !== undefined && idx !== undefined) {
    for (let i = idx + 1; i < lines.length; i++) {
      const next = lines[i].trim();
      if (!next) continue;
      if (i === idx + 1 && /^[a-z]/.test(next)) return false;
      if (/^(?:[-*+•◦▪]\s+|\d+[.)]\s+)/.test(next) && !known) return false;
      break;
    }
  }
  return true;
}

function isCalloutTerminator(
  text: string,
  lines?: string[],
  idx?: number,
  isVerbatim: boolean = false,
  afterBlankLine: boolean = false
): boolean {
  const t = (text || '').trim();
  if (!t) return false;

  if (isHeadingLine(t)) return true;
  if (isCalloutHeader(t)) return true;
  // Known label forms (including disabled boxes such as "So what?") must start a new
  // block, not be absorbed by the previous box.
  if (lineLooksLikeAnyCalloutLabel(t)) return true;
  if (looksLikePlainSectionHeading(t, lines, idx, afterBlankLine)) return true;
  if (t.startsWith('>')) return true;
  if (!isVerbatim && (isUiIconTokenLine(t) || isRecommendedPromoLine(t) || isTrailingAiOfferLine(t) || isPastedQuizChromeLine(t) || isPastedChatImageLinkLine(t))) {
    return true;
  }

  // Horizontal dividers
  if (/^(\*{3,}|-{3,}|_{3,}|❦|✦|•\s*•\s*•)$/.test(t)) return true;

  // Box / Markdown pipe tables & explicit TABLE headers
  if (
    /^(?:TABLE|TABULAR)\s*(?:[0-9A-Z\.]*\s*[:\-–]|$)/i.test(t) ||
    isBoxBorderLine(t) ||
    t.split('|').length >= 3 ||
    (t.includes('|') && (t.startsWith('|') || t.endsWith('|')))
  ) {
    return true;
  }

  // Special structured textbook blocks
  if (
    isMatchingHeader(t) ||
    matchQuestionHeader(t) !== null ||
    matchStatHeader(t) !== null ||
    matchPullQuoteHeader(t) !== null ||
    matchStepHeader(t) !== null ||
    matchFormulaHeader(t) !== null ||
    matchLeadHeader(t) !== null
  ) {
    return true;
  }

  if (lines !== undefined && idx !== undefined && (isTreeStartAt(lines, idx) || isFlowChartStartAt(lines, idx))) {
    return true;
  }

  // Bold-wrapped outline headings (e.g., "**C. Overflow proteinuria**", "**3. Compare the three mechanisms**")
  const boldWrapMatch = t.match(/^(?:\*\*([^*]+)\*\*|__([^_]+)__)$/);
  if (boldWrapMatch) {
    const inner = (boldWrapMatch[1] || boldWrapMatch[2] || '').trim();
    if (/^(?:[A-Z]|\d+)[\.\)]\s+\S/.test(inner)) {
      return true;
    }
    // Standalone bold subheading after a blank line (no trailing sentence punctuation)
    if (afterBlankLine && inner.length >= 2 && inner.length <= 100 && !/[.!?]$/.test(inner)) {
      return true;
    }
  }

  // Unbolded lettered outline heading (e.g., "C. Overflow proteinuria")
  if (/^[A-Z]\.\s+[A-Z][a-zA-Z0-9\s\-–—:,()'"/]{2,80}$/.test(t) && !/[.!?]$/.test(t)) {
    return true;
  }

  // Unbolded ALL-CAPS numbered section heading (e.g., "3. COMPARE THE THREE MECHANISMS")
  const capsNumMatch = t.match(/^\d+[\.\)]\s+([A-Z0-9\s\-–—:,()?]{4,})$/);
  if (capsNumMatch && !/[a-z]/.test(capsNumMatch[1]) && /[A-Z]{2,}/.test(capsNumMatch[1])) {
    return true;
  }

  return false;
}

function isFlowChartConnectorLine(line: string): boolean {
  const raw = line || '';
  const t = raw.trim();
  if (!t) return false;
  if (/^[-─_]{3,}$/.test(t)) return false; // Ignore horizontal rules
  // Pure vertical connector stems such as "│" or "│       │"
  if (/^(?:[│|¦]+(?:\s+[│|¦]+)*)$/.test(t)) {
    return true;
  }
  // Contains arrows, triangle heads, or box-branch connectors
  if (/[↓↑←→↖↗↙↘▼▲▶◀▽△┌┼┐┬┴┤├┘└═║\\/]/.test(t) && /^[ \t│|¦┌┼┐┬┴┤├┘└═║\\/↓↑←→▼▲▶◀▽△\s\-─]+$/.test(raw)) {
    return true;
  }
  return false;
}

function isDiagramConnectorToken(token: string): boolean {
  const t = (token || '').trim();
  if (!t) return true;
  return /^[│|¦┌┼┐┬┴┤├┘└═║\\/↓↑←→▼▲▶◀▽△\-─\s]+$/.test(t);
}

function cleanDiagramNodeText(text: string): string {
  const t = (text || '').trim().replace(/^\[([^[\]]+)\]$/, '$1').trim();
  return sanitizeInlineText(t);
}

function joinFlowChartStepLines(rawLines: string[]): string {
  const merged: string[] = [];
  for (const rawLine of rawLines) {
    const line = cleanDiagramNodeText(rawLine);
    if (!line) continue;
    if (merged.length === 0) {
      merged.push(line);
      continue;
    }
    const prev = merged[merged.length - 1];
    if (prev.endsWith('-') && !prev.endsWith(' -') && /^[a-z]/.test(line)) {
      merged[merged.length - 1] = prev.slice(0, -1) + line;
    } else if (prev.endsWith(':')) {
      merged.push(line);
    } else if (line.startsWith('(')) {
      merged.push(line);
    } else if (prev.startsWith('(') && !prev.endsWith(')')) {
      merged[merged.length - 1] = `${prev} ${line}`;
    } else if (/[,&/]$/.test(prev) || !/[.!?):]$/.test(prev)) {
      merged[merged.length - 1] = `${prev} ${line}`;
    } else {
      merged.push(line);
    }
  }
  return merged.join('\n');
}

function isFlowChartStartAt(lines: string[], index: number): boolean {
  if (index >= lines.length) return false;
  const line = lines[index];
  const trimmed = line.trim();
  if (!trimmed) return false;

  if (isFlowChartConnectorLine(line)) return true;

  // Root line followed immediately by connector line
  if (trimmed.length <= 95 && !trimmed.endsWith('.') && !isSpecialBlockBoundary(trimmed)) {
    let peek = index + 1;
    while (peek < lines.length && lines[peek].trim() === '' && peek - index <= 2) {
      peek++;
    }
    if (peek < lines.length && isFlowChartConnectorLine(lines[peek])) {
      return true;
    }
  }
  return false;
}

function extractDiagramRowCells(rawLine: string): {
  isBoxedRow: boolean;
  cells: { text: string; start: number; end: number }[];
} {
  // Check for explicit box-enclosed segments such as "│ Functional │ │ Psychological │"
  const boxCellRegex = /[│|]([^│|\n]+)[│|]/g;
  const boxedCells: { text: string; start: number; end: number }[] = [];
  let bMatch: RegExpExecArray | null;

  while ((bMatch = boxCellRegex.exec(rawLine)) !== null) {
    const inner = bMatch[1].trim();
    if (inner && !isDiagramConnectorToken(inner)) {
      boxedCells.push({
        text: inner,
        start: bMatch.index,
        end: bMatch.index + bMatch[0].length
      });
    }
  }

  if (boxedCells.length > 0) {
    return { isBoxedRow: true, cells: boxedCells };
  }

  const chunks: { text: string; start: number; end: number }[] = [];
  const chunkRegex = /(\S+(?:\s\S+)*?)(?:\s{2,}|$)/g;
  let match: RegExpExecArray | null;
  while ((match = chunkRegex.exec(rawLine)) !== null) {
    const text = match[1].trim();
    if (text) {
      chunks.push({
        text,
        start: match.index,
        end: match.index + match[1].length
      });
    }
  }
  return { isBoxedRow: false, cells: chunks };
}

function isHorizontalForkBar(line: string): boolean {
  const t = (line || '').trim();
  return /^[┌└][─═]*[┬┴┼][─═]*[┐┘]$/.test(t);
}

function splitCollapsedPair(rawText: string): [string, string] {
  const text = cleanDiagramNodeText(rawText);
  if (!text) return ['', ''];

  // 1. Exact known binary decision pairs
  const exactBinaryMatch = text.match(
    /^(No|Yes|True|False|Present|Absent|Positive|Negative|High|Low|Normal|Abnormal|Stable|Unstable)\s+(Yes|No|False|True|Absent|Present|Negative|Positive|Low|High|Abnormal|Normal|Unstable|Stable)$/i
  );
  if (exactBinaryMatch) {
    return [exactBinaryMatch[1], exactBinaryMatch[2]];
  }

  // 2. Question boundary: "...? <Right>"
  const qMatch = text.match(/^(.+?\?)\s+(.+)$/);
  if (qMatch) {
    return [qMatch[1].trim(), qMatch[2].trim()];
  }

  // 3. Parenthetical qualifier boundary: "... (...) <Right>"
  const parenMatch = text.match(/^(.+?\([^)]+\))\s+(.+)$/);
  if (parenMatch) {
    return [parenMatch[1].trim(), parenMatch[2].trim()];
  }

  // 4. Clinical action / condition verb boundary (after at least 1 word)
  const actionStartMatch = text.match(
    /^(.+?)\s+((?:Calculate|Obtain|Order|Perform|Start|Initiate|Consider|Refer|Continue|Repeat|Observe|Monitor|Evaluate|Assess|Check|Treat|Manage|Administer|Give|Avoid|Stop|Discontinue|Add|Urgent|Immediate|Routine|Watchful|Trial|No|Yes)\b.*)$/
  );
  if (actionStartMatch) {
    return [actionStartMatch[1].trim(), actionStartMatch[2].trim()];
  }

  // 5. Fallback: balanced word-boundary split nearest midpoint
  const words = text.split(/\s+/);
  if (words.length === 2) {
    return [words[0], words[1]];
  }
  if (words.length > 2) {
    const midChar = text.length / 2;
    let bestSplitIdx = 1;
    let bestDist = Infinity;
    let runningLen = 0;
    for (let i = 0; i < words.length - 1; i++) {
      runningLen += words[i].length + (i > 0 ? 1 : 0);
      const dist = Math.abs(runningLen - midChar);
      if (dist < bestDist) {
        bestDist = dist;
        bestSplitIdx = i + 1;
      }
    }
    return [words.slice(0, bestSplitIdx).join(' '), words.slice(bestSplitIdx).join(' ')];
  }

  return [text, ''];
}

function splitCollapsedInterleavedBody(rawText: string): [string, string] {
  const text = cleanDiagramNodeText(rawText);
  if (!text) return ['', ''];

  const words = text.split(/\s+/);
  if (words.length <= 2) {
    return splitCollapsedPair(text);
  }

  // Case A: Comma-terminated left line 1 interleaved before right line 1 + left line 2
  // e.g. "Consider TRUS, Continue Monitoring Add 5-ARI Therapy" -> ["Consider TRUS, Add 5-ARI Therapy", "Continue Monitoring"]
  const commaIdx = words.findIndex((w, i) => i < words.length - 2 && w.endsWith(','));
  if (commaIdx >= 0) {
    const l1 = words.slice(0, commaIdx + 1).join(' ');
    const rest = words.slice(commaIdx + 1).join(' ');
    const [r1, l2] = splitCollapsedPair(rest);
    if (r1 && l2) {
      return [`${l1} ${l2}`.trim(), r1.trim()];
    }
  }

  // Case B: Wrapped continuation markers (standalone "&" or lowercase "or"/"for"/"with"/"to"/"and")
  // e.g. "Watchful Waiting Trial of Alpha-Blocker & Lifestyle Interventions or PDE-5 Inhibitor"
  // e.g. "Urology Referral Continue for Surgery Monitoring"
  const markerIndices: number[] = [];
  for (let i = 2; i < words.length - 1; i++) {
    const w = words[i];
    if (w === '&' || /^(?:or|for|with|to|and|via|without|including)$/.test(w)) {
      markerIndices.push(i);
    }
  }

  if (markerIndices.length >= 2) {
    const firstM = markerIndices[0];
    const secondM = markerIndices[1];
    const topStr = words.slice(0, firstM).join(' ');
    const [l1, r1] = splitCollapsedPair(topStr);
    const l2 = words.slice(firstM, secondM).join(' ');
    const r2 = words.slice(secondM).join(' ');
    if (l1 && r1) {
      return [`${l1} ${l2}`.trim(), `${r1} ${r2}`.trim()];
    }
  } else if (markerIndices.length === 1) {
    const m = markerIndices[0];
    const topStr = words.slice(0, m).join(' ');
    const [l1, r1] = splitCollapsedPair(topStr);
    const tailWords = words.slice(m);

    // Check if tail has a standalone trailing capitalized phrase completing R1 (e.g. "for Surgery" + "Monitoring")
    if (tailWords.length >= 3) {
      const lastWord = tailWords[tailWords.length - 1];
      const prevWord = tailWords[tailWords.length - 2];
      // If `tailWords[0..k]` is a preposition + noun ("for Surgery") and trailing word(s) form another capitalized phrase ("Monitoring")
      const isActionHead = /^(?:Continue|Monitor|Monitoring|Observation|Surveillance|Follow-up|Therapy|Treatment|Referral|Evaluation|Testing|Management)$/i.test(
        lastWord
      );
      if (isActionHead && tailWords[0] !== '&' && prevWord !== '&') {
        const l2 = tailWords.slice(0, tailWords.length - 1).join(' ');
        const r2 = lastWord;
        return [`${l1} ${l2}`.trim(), `${r1} ${r2}`.trim()];
      }
    }

    // Default single continuation belongs to R2 unless L1 is very short and R1 already long
    if (l1 && r1) {
      const tailStr = tailWords.join(' ');
      if (words[m] === '&' && r1.split(/\s+/).length >= 3) {
        return [`${l1} ${tailStr}`.trim(), r1];
      }
      return [l1, `${r1} ${tailStr}`.trim()];
    }
  }

  return splitCollapsedPair(text);
}

function chooseContinuingBranchIndex(
  leftHeader: string,
  leftBody: string,
  rightHeader: string,
  rightBody: string,
  preForkTexts: string[],
  nextForkHeadersLine: string
): 0 | 1 {
  const nextContext = `${preForkTexts.join(' ')} ${nextForkHeadersLine}`.toLowerCase();
  const nextKeywords = new Set(
    nextContext
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !/^(?:and|the|for|with|control|achieved|mild|severe|moderate)$/.test(w))
  );

  const scoreBranch = (header: string, body: string): number => {
    const combined = `${header} ${body}`.trim();
    let score = 0;

    // 1. Direct keyword overlap with the immediately following question/fork (e.g. "IPSS" in "Calculate IPSS" -> "IPSS < 7")
    const branchWords = combined
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/);
    for (const w of branchWords) {
      if (nextKeywords.has(w)) {
        score += 15;
      }
    }

    // 2. Active assessment / diagnostic / therapeutic trial verbs strongly indicate ongoing workflow
    if (
      /\b(?:calculate|assess|evaluate|check|measure|obtain|perform|trial|start|initiate|add|consider|treat|manage|test|screen|repeat|biopsy|imaging|score|therapy|inhibitor|blocker)\b/i.test(
        combined
      )
    ) {
      score += 8;
    }

    // 3. Terminal management / referral / watchful waiting / monitoring outcomes strongly indicate leaf termination
    if (
      /\b(?:continue\s+monitoring|monitoring|watchful\s+waiting|reassur|discharge|follow[\s\-]up|referral|for\s+surgery|palliative|supportive)\b/i.test(
        combined
      )
    ) {
      score -= 10;
    }

    // 4. Positive "Yes" header after symptom control / resolution question is typically terminal monitoring
    if (/^(?:yes|normal|mild|resolved)$/i.test(header.trim())) {
      score -= 4;
    }

    return score;
  };

  const leftScore = scoreBranch(leftHeader, leftBody);
  const rightScore = scoreBranch(rightHeader, rightBody);

  if (leftScore !== rightScore) {
    return leftScore > rightScore ? 0 : 1;
  }

  return 1;
}

function parseCollapsedDecisionTree(
  rows: { rawLine: string; idx: number; isPureConnector: boolean }[],
  blockId: string
): FlowChartNode[] | null {
  let idSeq = 1;
  const nextId = (suffix: string) => `${blockId}-${suffix}-${idSeq++}`;

  const isDualOrMultiStem = (line: string): boolean => {
    const t = line.trim();
    return /^(?:[│|¦](?:\s+[│|¦])+|[▼▲↓↑▽△](?:\s+[▼▲↓↑▽△])+)$/.test(t);
  };

  const parseForkAt = (
    forkIdx: number
  ): { cols: FlowChartNode[]; nextRowIdx: number } | null => {
    let i = forkIdx;
    while (i < rows.length && rows[i].isPureConnector && !isHorizontalForkBar(rows[i].rawLine)) {
      i++;
    }
    if (i >= rows.length || !isHorizontalForkBar(rows[i].rawLine)) {
      return null;
    }
    i++; // consume fork bar

    // Skip optional arrow/stem indicators between fork bar and branch headers
    while (i < rows.length && rows[i].isPureConnector) {
      i++;
    }
    if (i >= rows.length) return null;

    const headerLine = cleanDiagramNodeText(rows[i].rawLine);
    const [leftHeader, rightHeader] = splitCollapsedPair(headerLine);
    i++;

    const leftBodyLines: string[] = [];
    const rightBodyLines: string[] = [];

    // Consume dual vertical stems (│ │) followed by the two branch body cell(s)
    while (i < rows.length && rows[i].isPureConnector && isDualOrMultiStem(rows[i].rawLine)) {
      i++;
      while (i < rows.length && !rows[i].isPureConnector) {
        const [lText, rText] = splitCollapsedInterleavedBody(rows[i].rawLine);
        if (lText) leftBodyLines.push(lText);
        if (rText) rightBodyLines.push(rText);
        i++;
      }
    }

    const leftBody = leftBodyLines.join(' ').trim();
    const rightBody = rightBodyLines.join(' ').trim();

    const leftChildren: FlowChartNode[] = leftBody
      ? [{ id: nextId('node'), label: leftBody, type: 'leaf' }]
      : [];
    const rightChildren: FlowChartNode[] = rightBody
      ? [{ id: nextId('node'), label: rightBody, type: 'leaf' }]
      : [];

    // Check if there is a downstream single-stem continuation into another nested fork
    let lookIdx = i;
    const preForkTexts: string[] = [];
    let nextForkIdx = -1;

    while (lookIdx < rows.length) {
      const r = rows[lookIdx];
      if (isHorizontalForkBar(r.rawLine)) {
        nextForkIdx = lookIdx;
        break;
      }
      if (r.isPureConnector) {
        if (isDualOrMultiStem(r.rawLine)) break;
        lookIdx++;
        continue;
      }
      preForkTexts.push(cleanDiagramNodeText(r.rawLine));
      lookIdx++;
    }

    let finalIdx = i;
    if (nextForkIdx !== -1) {
      // Peek at next fork's header line to aid continuing-branch disambiguation
      let peekH = nextForkIdx + 1;
      while (peekH < rows.length && rows[peekH].isPureConnector) peekH++;
      const nextHeadersLine = peekH < rows.length ? cleanDiagramNodeText(rows[peekH].rawLine) : '';

      const contIdx = chooseContinuingBranchIndex(
        leftHeader,
        leftBody,
        rightHeader,
        rightBody,
        preForkTexts,
        nextHeadersLine
      );

      const nested = parseForkAt(nextForkIdx);
      if (nested) {
        finalIdx = nested.nextRowIdx;
        const targetChildren = contIdx === 0 ? leftChildren : rightChildren;

        // Continuing branch's own body is an intermediate clinical step, not a terminal leaf
        for (const ch of targetChildren) {
          if (ch.type === 'leaf') ch.type = 'step';
        }

        const questionText = preForkTexts.find((t) => t.endsWith('?'));
        const extraSteps = preForkTexts.filter((t) => t && t !== questionText);
        for (const st of extraSteps) {
          targetChildren.push({ id: nextId('step'), label: st, type: 'step' });
        }

        targetChildren.push({
          id: nextId('fork'),
          label: questionText || 'fork',
          type: 'decision',
          children: nested.cols
        });
      }
    }

    const leftCol: FlowChartNode = {
      id: nextId('col'),
      label: leftHeader || 'Branch A',
      type: 'column',
      children: leftChildren
    };
    const rightCol: FlowChartNode = {
      id: nextId('col'),
      label: rightHeader || 'Branch B',
      type: 'column',
      children: rightChildren
    };

    return {
      cols: [leftCol, rightCol],
      nextRowIdx: finalIdx
    };
  };

  // Skip leading stem before the first fork bar
  let firstFork = 0;
  while (firstFork < rows.length && !isHorizontalForkBar(rows[firstFork].rawLine)) {
    firstFork++;
  }
  if (firstFork >= rows.length) return null;

  const rootFork = parseForkAt(firstFork);
  if (!rootFork) return null;
  return rootFork.cols;
}

function tryParseFlowChart(
  lines: string[],
  startIndex: number,
  blockId: string
): { block: ParsedBlock; nextIndex: number } | null {
  if (!isFlowChartStartAt(lines, startIndex)) {
    return null;
  }

  let currIdx = startIndex;
  let rootLabel = 'Decision Flowchart';
  let hasExplicitRoot = false;
  const firstRaw = lines[currIdx];
  const firstTrimmed = firstRaw.trim();

  if (!isFlowChartConnectorLine(firstRaw)) {
    rootLabel =
      cleanDiagramNodeText(
        firstTrimmed.replace(/^#+\s*/, '').replace(/^\*\*+(.*?)\*\*+$/, '$1').trim()
      ) || 'Decision Flowchart';
    hasExplicitRoot = true;
    currIdx++;
  }

  const chartLines: string[] = [firstTrimmed];
  const collectedRows: { rawLine: string; idx: number; isPureConnector: boolean }[] = [];

  while (currIdx < lines.length) {
    const rawLine = lines[currIdx];
    const trimmed = rawLine.trim();

    if (/^```/.test(trimmed)) {
      currIdx++;
      break;
    }

    if (trimmed === '') {
      let peek = currIdx + 1;
      while (peek < lines.length && lines[peek].trim() === '' && peek - currIdx <= 2) {
        peek++;
      }
      if (
        peek < lines.length &&
        (isFlowChartConnectorLine(lines[peek]) || lines[peek].includes('   ') || /^\s+\[/.test(lines[peek]))
      ) {
        currIdx = peek;
        continue;
      }
      break;
    }

    // Stop if we hit a new heading or callout block (boxed rows │...│ belong inside the flowchart)
    if (isSpecialBlockBoundary(trimmed) && !isFlowChartConnectorLine(rawLine) && !isBoxRowLine(trimmed)) {
      break;
    }

    chartLines.push(rawLine);
    collectedRows.push({
      rawLine,
      idx: currIdx,
      isPureConnector: isFlowChartConnectorLine(rawLine)
    });
    currIdx++;
  }

  if (chartLines.length < 3) {
    return null;
  }

  // If the diagram started with a boxed root (┌───┐ / │ Root │ / └───┬───┘), extract that root box before detecting columns
  let startRowOffset = 0;
  if (!hasExplicitRoot && isBoxBorderLine(firstTrimmed)) {
    const rootBoxLines: string[] = [];
    let r = 0;
    while (r < collectedRows.length) {
      const row = collectedRows[r];
      const t = row.rawLine.trim();
      if (row.isPureConnector) {
        // Stop once we pass the closing bottom border of the root box
        if (/^└/.test(t) && rootBoxLines.length > 0) {
          startRowOffset = r + 1;
          break;
        }
        r++;
        continue;
      }
      const extracted = extractDiagramRowCells(row.rawLine);
      if (extracted.cells.length === 1) {
        rootBoxLines.push(extracted.cells[0].text);
        r++;
      } else {
        break;
      }
    }
    if (rootBoxLines.length > 0 && startRowOffset > 0) {
      rootLabel = joinFlowChartStepLines(rootBoxLines).replace(/\n+/g, ' ');
      hasExplicitRoot = true;
    }
  }

  const remainingRows = collectedRows.slice(startRowOffset);
  const textRows = remainingRows.filter((r) => !r.isPureConnector);

  // Detect space-collapsed flattened unboxed decision trees (e.g. expanded single-line copy-paste with ┌───┴───┐ and single-space column gaps)
  const firstForkPos = remainingRows.findIndex((r) => isHorizontalForkBar(r.rawLine));
  if (firstForkPos !== -1) {
    let firstPostForkText = remainingRows.slice(firstForkPos + 1).find((r) => !r.isPureConnector);
    if (firstPostForkText) {
      const postExtracted = extractDiagramRowCells(firstPostForkText.rawLine);
      const wideCheck: string[] = [];
      const wideRe = /(\S+(?:\s\S+)*?)(?:\s{2,}|$)/g;
      let wm: RegExpExecArray | null;
      while ((wm = wideRe.exec(firstPostForkText.rawLine)) !== null) {
        const wTxt = wm[1].trim();
        if (wTxt && !isDiagramConnectorToken(wTxt)) wideCheck.push(wTxt);
      }
      if (!postExtracted.isBoxedRow && wideCheck.length < 2) {
        const collapsedBranches = parseCollapsedDecisionTree(remainingRows, blockId);
        if (collapsedBranches && collapsedBranches.length >= 2) {
          return {
            block: {
              id: blockId,
              type: 'flow-chart',
              rawText: chartLines.join('\n'),
              title: rootLabel,
              flowChartData: {
                rootLabel,
                branches: collapsedBranches
              }
            },
            nextIndex: Math.max(currIdx, startIndex + 1)
          };
        }
      }
    }
  }

  // Geometric recursive multi-column builder for intact multi-line flowcharts (supports nested ┌───┴───┐ forks + legacy ANEMIA ↓/↑ + CGA boxes)
  let geoIdSeq = 1;
  const parseGeometricFlowRows = (
    subRows: { rawLine: string; idx: number; isPureConnector: boolean }[]
  ): FlowChartNode[] => {
    const subTextRows = subRows.filter((r) => !r.isPureConnector);
    if (subTextRows.length === 0) return [];

    // Find the primary columns header row (at least 2 boxed cells or 2+ space-separated labels)
    const colsRow =
      subTextRows.find((r) => {
        const extracted = extractDiagramRowCells(r.rawLine);
        if (extracted.isBoxedRow && extracted.cells.length >= 2) return true;
        const wideMatches: string[] = [];
        const wideRegex = /(\S+(?:\s\S+)*?)(?:\s{3,}|$)/g;
        let m: RegExpExecArray | null;
        while ((m = wideRegex.exec(r.rawLine)) !== null) {
          const txt = m[1].trim();
          if (txt && !isDiagramConnectorToken(txt)) wideMatches.push(txt);
        }
        if (wideMatches.length >= 2) return true;
        // Fallback to 2+ spaces if 3+ spaces found nothing (e.g. tightly spaced columns)
        const twoSpaceMatches: string[] = [];
        const twoRe = /(\S+(?:\s\S+)*?)(?:\s{2,}|$)/g;
        while ((m = twoRe.exec(r.rawLine)) !== null) {
          const txt = m[1].trim();
          if (txt && !isDiagramConnectorToken(txt)) twoSpaceMatches.push(txt);
        }
        return twoSpaceMatches.length >= 2;
      }) || subTextRows[0];

    const colsExtracted = extractDiagramRowCells(colsRow.rawLine);
    let colMatches: { label: string; start: number; end: number }[] = [];

    if (colsExtracted.isBoxedRow && colsExtracted.cells.length >= 2) {
      colMatches = colsExtracted.cells.map((c) => ({
        label: cleanDiagramNodeText(c.text),
        start: c.start,
        end: c.end
      }));
    } else {
      const tryMatchGap = (minSpacesRegex: RegExp) => {
        const list: { label: string; start: number; end: number }[] = [];
        let m: RegExpExecArray | null;
        while ((m = minSpacesRegex.exec(colsRow.rawLine)) !== null) {
          const txt = m[1].trim();
          if (txt && !isDiagramConnectorToken(txt)) {
            list.push({
              label: cleanDiagramNodeText(txt),
              start: m.index,
              end: m.index + m[1].length
            });
          }
        }
        return list;
      };
      colMatches = tryMatchGap(/(\S+(?:\s\S+)*?)(?:\s{3,}|$)/g);
      if (colMatches.length < 2) {
        colMatches = tryMatchGap(/(\S+(?:\s\S+)*?)(?:\s{2,}|$)/g);
      }
    }

    if (colMatches.length < 2) {
      return [];
    }

    const boundaries: number[] = [];
    for (let i = 0; i < colMatches.length - 1; i++) {
      boundaries.push((colMatches[i].end + colMatches[i + 1].start) / 2);
    }

    const columnsData = colMatches.map((col, cIdx) => {
      const startBoundary = cIdx === 0 ? 0 : boundaries[cIdx - 1];
      const endBoundary = cIdx === colMatches.length - 1 ? 9999 : boundaries[cIdx];
      return {
        id: `${blockId}-col-${geoIdSeq++}`,
        initialHeaderLines: [col.label],
        start: startBoundary,
        end: endBoundary,
        center: (col.start + col.end) / 2,
        rows: [] as {
          textNodes: { label: string; startIdx: number }[];
          hasVerticalConnector: boolean;
          hasDualArrowSplit: boolean;
          isBoxedRow: boolean;
        }[],
        nestedSubRows: null as { rawLine: string; idx: number; isPureConnector: boolean }[] | null
      };
    });

    let insideInitialBox = colsExtracted.isBoxedRow;
    const postHeaderStart = subRows.findIndex((r) => r.idx === colsRow.idx) + 1;

    for (let rIdx = postHeaderStart; rIdx < subRows.length; rIdx++) {
      const row = subRows[rIdx];
      const trimmedRow = row.rawLine.trim();

      if (insideInitialBox && row.isPureConnector && /└/.test(trimmedRow)) {
        insideInitialBox = false;
      }

      // Detect a single-owner nested horizontal fork bar inside a multi-column body (e.g. Calculate IPSS -> ┌───┴───┐)
      const forkBars = [...row.rawLine.matchAll(/┌[─═]*[┬┴┼][─═]*┐/g)];
      if (forkBars.length === 1 && !insideInitialBox) {
        const fb = forkBars[0];
        const barCenter = (fb.index ?? 0) + fb[0].length / 2;
        let ownerIdx = 0;
        let minDist = Infinity;
        for (let c = 0; c < columnsData.length; c++) {
          const dist = Math.abs(columnsData[c].center - barCenter);
          if (dist < minDist) {
            minDist = dist;
            ownerIdx = c;
          }
        }
        // Hand off the remainder of this branch's sub-tree directly to the owning column so wide child branches aren't clipped by parent column midpoint
        columnsData[ownerIdx].nestedSubRows = subRows.slice(rIdx);
        break;
      }

      const extracted = extractDiagramRowCells(row.rawLine);
      const perColText: { label: string; startIdx: number }[][] = Array.from(
        { length: columnsData.length },
        () => []
      );
      const perColHasConn: boolean[] = Array.from({ length: columnsData.length }, () => false);
      const perColArrows: Set<string>[] = Array.from({ length: columnsData.length }, () => new Set<string>());

      if (extracted.isBoxedRow && extracted.cells.length === columnsData.length && !row.isPureConnector) {
        for (let cIdx = 0; cIdx < columnsData.length; cIdx++) {
          const cell = extracted.cells[cIdx];
          if (insideInitialBox) {
            columnsData[cIdx].initialHeaderLines.push(cell.text);
          } else {
            perColText[cIdx].push({ label: cell.text, startIdx: cell.start });
          }
        }
        if (insideInitialBox) continue;
      } else {
        for (const c of extracted.cells) {
          let colIdx = 0;
          for (let i = 0; i < boundaries.length; i++) {
            if (c.start >= boundaries[i]) colIdx = i + 1;
          }
          if (row.isPureConnector || isDiagramConnectorToken(c.text)) {
            if (/[│|¦▼▲↓↑▽△└┌/\\]/.test(c.text)) {
              perColHasConn[colIdx] = true;
            }
            if (c.text.includes('↓')) perColArrows[colIdx].add('↓');
            if (c.text.includes('↑')) perColArrows[colIdx].add('↑');
          } else {
            if (insideInitialBox) {
              columnsData[colIdx].initialHeaderLines.push(c.text);
            } else {
              perColText[colIdx].push({ label: c.text, startIdx: c.start });
            }
          }
        }
      }

      for (let cIdx = 0; cIdx < columnsData.length; cIdx++) {
        if (perColText[cIdx].length > 0 || perColHasConn[cIdx]) {
          columnsData[cIdx].rows.push({
            textNodes: perColText[cIdx],
            hasVerticalConnector: perColHasConn[cIdx],
            hasDualArrowSplit: perColArrows[cIdx].has('↓') && perColArrows[cIdx].has('↑'),
            isBoxedRow: extracted.isBoxedRow
          });
        }
      }
    }

    const builtCols: FlowChartNode[] = [];
    for (const col of columnsData) {
      const colHeaderLabel = joinFlowChartStepLines(col.initialHeaderLines);
      const colNode: FlowChartNode = {
        id: col.id,
        label: colHeaderLabel,
        type: 'column',
        children: []
      };

      const flatTextNodes = col.rows.flatMap((r) => r.textNodes);
      const hasArrowDualFork =
        col.rows.some((r) => r.hasDualArrowSplit) ||
        (!col.nestedSubRows &&
          (Boolean(flatTextNodes.find((n) => n.label.endsWith('?'))) ||
            col.rows.some((r) => !r.isBoxedRow && r.textNodes.length >= 2)));

      if (hasArrowDualFork && !col.nestedSubRows) {
        const questionNode = flatTextNodes.find((n) => n.label.endsWith('?'));
        const colWidth = col.end - col.start;
        const colMidpoint = col.start + colWidth / 2;

        const lowReticsNodes = flatTextNodes.filter((n) => n !== questionNode && n.startIdx < colMidpoint);
        const highReticsNodes = flatTextNodes.filter((n) => n !== questionNode && n.startIdx >= colMidpoint);

        const buildSubBranch = (nodes: typeof flatTextNodes, arrowChar: '↓' | '↑'): FlowChartNode | null => {
          if (nodes.length === 0) return null;
          const labels: string[] = [];
          for (const n of nodes) {
            const cleaned = cleanDiagramNodeText(n.label);
            if (labels.length > 0 && labels[labels.length - 1].endsWith('-')) {
              labels[labels.length - 1] = labels[labels.length - 1].slice(0, -1) + cleaned;
            } else {
              labels.push(cleaned);
            }
          }

          return {
            id: `${col.id}-${arrowChar === '↓' ? 'low' : 'high'}`,
            label: arrowChar,
            type: 'decision',
            arrow: arrowChar,
            children: labels.map((l, idx) => ({
              id: `${col.id}-${arrowChar === '↓' ? 'low' : 'high'}-leaf-${idx + 1}`,
              label: l,
              type: 'leaf'
            }))
          };
        };

        const lowBranch = buildSubBranch(lowReticsNodes, '↓');
        const highBranch = buildSubBranch(highReticsNodes, '↑');

        const children: FlowChartNode[] = [];
        if (lowBranch) children.push(lowBranch);
        if (highBranch) children.push(highBranch);

        if (questionNode) {
          colNode.children = [
            {
              id: `${col.id}-q`,
              label: cleanDiagramNodeText(questionNode.label),
              type: 'decision',
              children
            }
          ];
        } else {
          colNode.children = children;
        }
      } else {
        // Sequential clinical steps above any nested sub-fork
        const steps: string[] = [];
        let currentStepLines: string[] = [];
        let sawConnectorSinceLastText = false;

        for (const row of col.rows) {
          if (row.textNodes.length > 0) {
            if (sawConnectorSinceLastText && currentStepLines.length > 0) {
              const joined = joinFlowChartStepLines(currentStepLines);
              if (joined) steps.push(joined);
              currentStepLines = [];
            }
            sawConnectorSinceLastText = false;
            currentStepLines.push(row.textNodes.map((n) => n.label).join(' '));
          } else if (row.hasVerticalConnector) {
            if (currentStepLines.length > 0) {
              sawConnectorSinceLastText = true;
            }
          }
        }

        if (currentStepLines.length > 0) {
          const joined = joinFlowChartStepLines(currentStepLines);
          if (joined) steps.push(joined);
        }

        let questionBeforeFork: string | undefined;
        if (col.nestedSubRows && steps.length > 0 && steps[steps.length - 1].trim().endsWith('?')) {
          questionBeforeFork = steps.pop();
        }

        colNode.children = steps.map((stepText, sIdx) => ({
          id: `${col.id}-step-${sIdx + 1}`,
          label: stepText,
          type: col.nestedSubRows ? ('step' as const) : ('leaf' as const)
        }));

        if (col.nestedSubRows) {
          const nestedCols = parseGeometricFlowRows(col.nestedSubRows);
          if (nestedCols.length >= 2) {
            colNode.children.push({
              id: `${col.id}-fork-${geoIdSeq++}`,
              label: questionBeforeFork || 'fork',
              type: 'decision',
              children: nestedCols
            });
          } else if (questionBeforeFork) {
            colNode.children.push({
              id: `${col.id}-step-${steps.length + 1}`,
              label: questionBeforeFork,
              type: 'step'
            });
          }
        }
      }

      builtCols.push(colNode);
    }

    return builtCols;
  };

  let branches: FlowChartNode[] = [];
  if (textRows.length > 0) {
    branches = parseGeometricFlowRows(remainingRows);
  }

  // Fallback for single-column linear flowcharts: group lines into sequential steps separated by vertical connectors
  if (branches.length === 0) {
    const steps: string[] = [];
    let currentStepLines: string[] = [];
    let sawConnectorSinceLastText = false;

    for (const row of remainingRows) {
      if (!row.isPureConnector) {
        if (sawConnectorSinceLastText && currentStepLines.length > 0) {
          const joined = joinFlowChartStepLines(currentStepLines);
          if (joined) steps.push(joined);
          currentStepLines = [];
        }
        sawConnectorSinceLastText = false;
        const extracted = extractDiagramRowCells(row.rawLine);
        currentStepLines.push(
          extracted.cells.length > 0 ? extracted.cells.map((c) => c.text).join(' ') : row.rawLine.trim()
        );
      } else if (currentStepLines.length > 0) {
        sawConnectorSinceLastText = true;
      }
    }
    if (currentStepLines.length > 0) {
      const joined = joinFlowChartStepLines(currentStepLines);
      if (joined) steps.push(joined);
    }

    const nodes: FlowChartNode[] = steps.map((stepText, idx) => ({
      id: `${blockId}-step-${idx + 1}`,
      label: stepText,
      type: 'step' as const
    }));

    branches.push({
      id: `${blockId}-col-1`,
      label: rootLabel,
      type: 'column',
      children: nodes
    });
  }

  return {
    block: {
      id: blockId,
      type: 'flow-chart',
      rawText: chartLines.join('\n'),
      title: rootLabel,
      flowChartData: {
        rootLabel,
        branches
      }
    },
    nextIndex: Math.max(currIdx, startIndex + 1)
  };
}
