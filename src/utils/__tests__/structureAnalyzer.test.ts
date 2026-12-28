import { describe, expect, it } from 'vitest';
import { analyzeStructure, countDetectionsByLabel } from '../structureAnalyzer';

function stripAddedMarkers(markedText: string): string {
  return markedText
    .split('\n')
    .map((line) => line.replace(/^#{2,3} /, ''))
    .join('\n');
}

describe('analyzeStructure', () => {
  it('marks known standalone section headings without rewriting any words', () => {
    const rawText = [
      'Growth Assessment',
      '',
      'Introduction',
      'Growth is a dynamic process.',
      '',
      'Management',
      'Measure weight and height at every visit.'
    ].join('\n');

    const result = analyzeStructure({ rawText });

    expect(result.detections.map((d) => d.text)).toEqual(['Introduction', 'Management']);
    expect(result.detections.every((d) => d.blockType === 'heading-2')).toBe(true);
    expect(result.detections.map((d) => d.line)).toEqual([3, 6]);
    expect(stripAddedMarkers(result.markedText)).toBe(rawText);
  });

  it('leaves explicit markdown and list syntax untouched', () => {
    const rawText = [
      '# Chapter One',
      '',
      '## Existing Heading',
      '',
      '1. Malnutrition',
      '2. Chronic disease',
      '',
      '| A | B |',
      '| - | - |',
      '| 1 | 2 |'
    ].join('\n');

    const result = analyzeStructure({ rawText });
    expect(result.detections).toHaveLength(0);
    expect(result.markedText).toBe(rawText);
  });

  it('does not treat a plain numbered list as headings', () => {
    const rawText = ['Causes of Poor Growth', '', '1. Malnutrition', '2. Chronic disease'].join('\n');
    const result = analyzeStructure({ rawText });
    expect(result.detections).toHaveLength(0);
  });

  it('detects multi-level numbered headings and all-caps section lines', () => {
    const rawText = [
      'Growth Assessment',
      '',
      '1.2 Pathophysiology',
      'Inflammation leads to pain.',
      '',
      'CLINICAL FEATURES',
      'Fever and cough are common.'
    ].join('\n');

    const result = analyzeStructure({ rawText });
    const labels = result.detections.map((d) => d.text);
    expect(labels).toContain('1.2 Pathophysiology');
    expect(labels).toContain('CLINICAL FEATURES');
  });

  it('does not mark labelled callouts as headings', () => {
    const rawText = [
      'Growth Assessment',
      '',
      'Definition: Growth is an increase in body size.',
      'Key takeaway: Plot serial measurements.'
    ].join('\n');

    const result = analyzeStructure({ rawText });
    expect(result.detections).toHaveLength(0);
  });

  it('skips detection when autoDetect is off and preserves text exactly', () => {
    const rawText = 'Growth Assessment\n\nIntroduction\nGrowth is dynamic.';
    const result = analyzeStructure({ rawText, autoDetect: false });
    expect(result.detections).toHaveLength(0);
    expect(result.markedText).toBe(rawText);
  });

  it('finds standalone article-led and long title lines without promoting captions or promos', () => {
    const rawText = [
      'Chapter Opener',
      '',
      'The Mainz Workshop',
      'Workshops soon appeared along trade corridors.',
      '',
      'The Vaccine Myth, Skill Regression, and Differential Diagnostics',
      '',
      'Shared Diagnostic Frameworks and Criteria for ASD and ADHD',
      '',
      'TABLE 7.1: Comparative Receptor Profiles in Synaptic Plasticity',
      '',
      'Recommended · Flashcards',
      '',
      'The patient developed a fever after the procedure.'
    ].join('\n');

    const result = analyzeStructure({ rawText });
    const labels = result.detections.map((d) => d.text);
    expect(labels).toEqual([
      'The Mainz Workshop',
      'The Vaccine Myth, Skill Regression, and Differential Diagnostics',
      'Shared Diagnostic Frameworks and Criteria for ASD and ADHD'
    ]);
    expect(stripAddedMarkers(result.markedText)).toBe(rawText);
  });

  it('applies rich-paste hints without changing plain text in the editor', () => {
    const rawText = 'Growth Assessment\n\nKey concept line\nBody follows.';
    const result = analyzeStructure({
      rawText,
      pasteHints: [
        {
          plainText: 'Key concept line',
          formattedText: '### Key concept line',
          blockType: 'heading-3'
        }
      ]
    });
    expect(result.detections).toHaveLength(1);
    expect(result.detections[0]).toMatchObject({
      text: 'Key concept line',
      blockType: 'heading-3',
      reason: 'pasted-format'
    });
    expect(result.markedText).toContain('### Key concept line');
    expect(countDetectionsByLabel(result.detections)).toEqual([{ label: 'Heading 3', count: 1 }]);
  });
});
