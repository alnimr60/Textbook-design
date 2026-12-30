import React, { useMemo } from 'react';
import type { BookChapter } from '../utils/bookStorage';
import { buildChapterBlocks } from '../utils/chapterPages';
import { resolveDocumentStyle } from '../utils/styleTokens';
import { TextbookRenderer } from './TextbookRenderer';

/**
 * Off-screen renderer that measures one saved chapter, so the preview can
 * know how many pages come before the active chapter. Never visible.
 */
export const ChapterPageProbe: React.FC<{
  chapter: BookChapter;
  onCount: (id: string, count: number) => void;
}> = ({ chapter, onCount }) => {
  const { metadata, blocks } = useMemo(() => buildChapterBlocks(chapter), [chapter]);
  const width = useMemo(() => resolveDocumentStyle(chapter.config).dimensions.width, [chapter.config]);
  return (
    <div
      aria-hidden="true"
      style={{
        position: 'fixed',
        left: 0,
        top: 0,
        width: `${width}px`,
        opacity: 0.001,
        pointerEvents: 'none',
        zIndex: -1,
        overflow: 'hidden'
      }}
    >
      <TextbookRenderer
        metadata={metadata}
        blocks={blocks}
        config={chapter.config}
        mode="sheets"
        onPageCountChange={(count) => onCount(chapter.id, count)}
      />
    </div>
  );
};
