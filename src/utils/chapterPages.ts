import type { ChapterMetadata, ParsedBlock } from '../types';
import type { BookChapter } from './bookStorage';
import { analyzeStructure } from './structureAnalyzer';
import { parseTextbookChapter } from './textbookParser';
import { applyBlockOverrides } from './blockKeys';
import { applyBlockEdits } from './blockEdits';
import { resolveCalloutConfig } from './calloutRules';
import { applyBlockOrder } from './blockOrder';
import { resolveBlockImages } from './imageStore';

/** Builds the metadata and full block list of a saved chapter, as the preview does. */
export function buildChapterBlocks(chapter: BookChapter): {
  metadata: ChapterMetadata;
  blocks: ParsedBlock[];
} {
  const doc = chapter.doc;
  const config = chapter.config;
  const calloutConfig = resolveCalloutConfig(config.boxes);
  const analysis = analyzeStructure({
    rawText: doc.rawText,
    autoDetect: doc.autoDetect,
    pasteHints: doc.pasteHints,
    callouts: calloutConfig
  });
  const parsed = parseTextbookChapter(analysis.markedText, { callouts: calloutConfig });
  const overridden = applyBlockOverrides(parsed.blocks, doc.blockOverrides, calloutConfig);
  const edited = applyBlockEdits(overridden, doc.blockEdits);
  const extras = doc.extraBlocks.map((block) => {
    const patch = doc.blockEdits[block.id];
    return patch ? { ...block, ...patch } : block;
  });
  const merged = extras.length > 0 ? [...edited, ...extras] : edited;
  const ordered = applyBlockOrder(merged, doc.blockOrder).map(resolveBlockImages);
  const metadata: ChapterMetadata = {
    chapterNumber: doc.manualMetadata.chapterNumber ?? parsed.metadata.chapterNumber,
    chapterTitle: doc.manualMetadata.chapterTitle ?? parsed.metadata.chapterTitle,
    chapterSubtitle: doc.manualMetadata.chapterSubtitle ?? parsed.metadata.chapterSubtitle
  };
  return { metadata, blocks: ordered };
}
