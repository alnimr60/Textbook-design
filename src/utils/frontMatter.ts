import { ChapterMetadata, DividerStyle, ParsedBlock, TextbookConfig } from '../types';

export const TITLE_PAGE_BLOCK_ID = 'title-page-section';
export const BACK_PAGE_BLOCK_ID = 'back-page-section';

export const DEFAULT_BACK_PAGE_TITLE = 'About the Author';

/** True for pages that stand alone: the title page and the closing page. */
export function isStandalonePageBlock(block: ParsedBlock | undefined): boolean {
  return Boolean(block && (block.type === 'title-page' || block.type === 'back-page'));
}

export function buildTitlePageBlock(metadata: ChapterMetadata, config: TextbookConfig): ParsedBlock {
  return {
    id: TITLE_PAGE_BLOCK_ID,
    type: 'title-page',
    rawText: metadata.chapterTitle || '',
    title: metadata.chapterTitle || '',
    subtitle: metadata.chapterSubtitle || '',
    author: (config.titlePageName || '').trim(),
    source: metadata.chapterNumber || ''
  };
}

export function buildBackPageBlock(config: TextbookConfig): ParsedBlock {
  return {
    id: BACK_PAGE_BLOCK_ID,
    type: 'back-page',
    title: (config.backPageTitle || '').trim() || DEFAULT_BACK_PAGE_TITLE,
    rawText: config.backPageText || ''
  };
}

/**
 * Adds the optional title page before the body and the optional closing page after it.
 * The table of contents block stays inside the body, after the title page.
 */
export function withFrontMatter(
  bodyBlocks: ParsedBlock[],
  metadata: ChapterMetadata,
  config: TextbookConfig
): ParsedBlock[] {
  const result = [...bodyBlocks];
  if (config.showTitlePage) {
    result.unshift(buildTitlePageBlock(metadata, config));
  }
  if (config.backPageEnabled && (config.backPageText || '').trim()) {
    result.push(buildBackPageBlock(config));
  }
  return result;
}

export interface DividerLook {
  /** Mark shown in the centre. Empty for a plain rule or blank space. */
  mark: string;
  markCount: number;
  /** True when the mark sits between two short rules. */
  showRules: boolean;
}

export function resolveDividerLook(style?: DividerStyle): DividerLook {
  switch (style) {
    case 'stars':
      return { mark: '✦', markCount: 3, showRules: false };
    case 'dots':
      return { mark: '•', markCount: 3, showRules: false };
    case 'rule':
      return { mark: '', markCount: 0, showRules: true };
    case 'blank':
      return { mark: '', markCount: 0, showRules: false };
    case 'ornament':
    default:
      return { mark: '❦', markCount: 1, showRules: true };
  }
}

/** Plain-text form of a divider, used by the EPUB export. */
export function dividerPlainText(style?: DividerStyle): string {
  switch (style) {
    case 'stars':
      return '✦ ✦ ✦';
    case 'dots':
      return '• • •';
    case 'blank':
      return '';
    case 'rule':
      return '';
    case 'ornament':
    default:
      return '❦';
  }
}
