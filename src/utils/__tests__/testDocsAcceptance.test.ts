import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { analyzeStructure } from '../structureAnalyzer';
import { parseTextbookChapter } from '../textbookParser';
import { resolveCalloutConfig } from '../calloutRules';

function readTestDoc(filename: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), 'test-docs', filename), 'utf8');
}

function parseDoc(filename: string, boxes?: Parameters<typeof resolveCalloutConfig>[0]) {
  const rawText = readTestDoc(filename);
  const callouts = resolveCalloutConfig(boxes);
  const analysis = analyzeStructure({ rawText, autoDetect: true, callouts });
  const parsed = parseTextbookChapter(analysis.markedText, { callouts });
  return { rawText, analysis, parsed };
}

describe('test-docs acceptance suite', () => {
  it('parses hernia-scrotal.txt with headings, lists, 2 tables, KEY TAKEAWAY, and keeps SO WHAT plain on fresh install', () => {
    const { parsed } = parseDoc('hernia-scrotal.txt');
    const headings = parsed.blocks.filter((b) =>
      b.type === 'heading-1' || b.type === 'heading-2' || b.type === 'heading-3'
    );
    const tables = parsed.blocks.filter((b) => b.type === 'table');
    const lists = parsed.blocks.filter(
      (b) => b.type === 'list-unordered' || b.type === 'list-ordered'
    );
    const callouts = parsed.blocks.filter((b) => b.type === 'callout');

    expect(headings.length).toBeGreaterThanOrEqual(4);
    expect(tables).toHaveLength(2);
    expect(lists.length).toBeGreaterThanOrEqual(2);
    expect(callouts.some((c) => c.calloutType === 'key-takeaway')).toBe(true);
    expect(callouts.some((c) => c.calloutType === 'so-what')).toBe(false);

    // Enabling "so-what" boxes THE "SO WHAT?" FACTOR lines without changing their words.
    const withSoWhat = parseDoc('hernia-scrotal.txt', {
      builtin: { 'so-what': { enabled: true } }
    });
    const soWhatBoxes = withSoWhat.parsed.blocks.filter(
      (b) => b.type === 'callout' && b.calloutType === 'so-what'
    );
    expect(soWhatBoxes.length).toBeGreaterThan(0);
  });

  it('parses pediatrics.txt with nested lists and KEY TAKEAWAY callout', () => {
    const { parsed } = parseDoc('pediatrics.txt');
    const lists = parsed.blocks.filter(
      (b) => b.type === 'list-unordered' || b.type === 'list-ordered'
    );
    const callouts = parsed.blocks.filter((b) => b.type === 'callout');

    expect(lists.length).toBeGreaterThanOrEqual(1);
    expect(callouts.some((c) => c.calloutType === 'key-takeaway')).toBe(true);
  });

  it('parses neuroscience.txt with chapter title, epigraph, and headings', () => {
    const { parsed } = parseDoc('neuroscience.txt');
    const headings = parsed.blocks.filter((b) =>
      b.type === 'heading-1' || b.type === 'heading-2' || b.type === 'heading-3'
    );
    const epigraphs = parsed.blocks.filter((b) => b.type === 'epigraph' || b.type === 'quote');

    expect(parsed.metadata.chapterTitle.trim().length).toBeGreaterThan(0);
    expect(headings.length).toBeGreaterThanOrEqual(3);
    expect(epigraphs.length).toBeGreaterThanOrEqual(1);
  });

  it('parses autism-adhd-lesson.txt with 40 multiple-choice questions', () => {
    const { parsed } = parseDoc('autism-adhd-lesson.txt');
    const mcqs = parsed.blocks.filter((b) => b.type === 'question-mcq');
    expect(mcqs).toHaveLength(40);
  });

  it('parses history.txt and economics.txt cleanly with headings and body blocks', () => {
    for (const file of ['history.txt', 'economics.txt']) {
      const { parsed } = parseDoc(file);
      const headings = parsed.blocks.filter((b) =>
        b.type === 'heading-1' || b.type === 'heading-2' || b.type === 'heading-3'
      );
      expect(parsed.metadata.chapterTitle.trim().length).toBeGreaterThan(0);
      expect(parsed.blocks.length).toBeGreaterThan(3);
      expect(headings.length).toBeGreaterThanOrEqual(1);
    }
  });
});
