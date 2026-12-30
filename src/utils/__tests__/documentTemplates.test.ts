import { describe, expect, it } from 'vitest';
import { DOCUMENT_TEMPLATES } from '../documentTemplates';
import { createDefaultConfig, sanitizeConfig } from '../chapterStorage';
import { analyzeStructure } from '../structureAnalyzer';
import { parseTextbookChapter } from '../textbookParser';
import { resolveCalloutConfig } from '../calloutRules';

describe('document templates', () => {
  it('has unique ids and starter text for each template', () => {
    const ids = DOCUMENT_TEMPLATES.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const template of DOCUMENT_TEMPLATES) {
      expect(template.name.length).toBeGreaterThan(2);
      expect(template.tagline.length).toBeGreaterThan(5);
      expect(template.title.length).toBeGreaterThan(2);
      expect(template.subtitle.length + template.text.length).toBeGreaterThan(120);
      expect(template.text.trim().startsWith('#')).toBe(false);
    }
  });

  it('turns off book pages and drop caps for each template', () => {
    for (const template of DOCUMENT_TEMPLATES) {
      const config = sanitizeConfig({ ...createDefaultConfig(), ...template.config });
      expect(config.showTitlePage).toBe(false);
      expect(config.backPageEnabled).toBe(false);
      expect(config.enableDropCap).toBe(false);
      expect(config.enableSectionNumbers).toBe(false);
    }
  });

  it('parses each template into headings, paragraphs and lists', () => {
    for (const template of DOCUMENT_TEMPLATES) {
      const callouts = resolveCalloutConfig({});
      const analysis = analyzeStructure({
        rawText: template.text,
        autoDetect: true,
        pasteHints: [],
        callouts
      });
      const parsed = parseTextbookChapter(analysis.markedText, { callouts });
      expect(parsed.blocks.length).toBeGreaterThan(4);
      const firstLine = template.text.split('\n')[0].trim().slice(0, 18);
      expect(parsed.blocks.some((b) => JSON.stringify(b).includes(firstLine)), template.id).toBe(true);
      expect(parsed.blocks.some((b) => b.type === 'heading-1' || b.type === 'heading-2')).toBe(true);
      if (template.id !== 'cover-letter') {
        expect(parsed.blocks.some((b) => b.type === 'list-unordered' || b.type === 'list-ordered')).toBe(true);
      }
      expect(parsed.blocks.every((b) => !b.rawText || !/^#{1,3}\s/.test(b.rawText))).toBe(true);
    }
  });

  it('keeps the tables in the syllabus, lab report and proposal', () => {
    const withTable = DOCUMENT_TEMPLATES.filter((t) =>
      ['syllabus', 'lab-report', 'proposal'].includes(t.id)
    );
    expect(withTable.length).toBe(3);
    for (const template of withTable) {
      const callouts = resolveCalloutConfig({});
      const analysis = analyzeStructure({
        rawText: template.text,
        autoDetect: true,
        pasteHints: [],
        callouts
      });
      const parsed = parseTextbookChapter(analysis.markedText, { callouts });
      expect(parsed.blocks.some((b) => b.type === 'table')).toBe(true);
    }
  });
});
