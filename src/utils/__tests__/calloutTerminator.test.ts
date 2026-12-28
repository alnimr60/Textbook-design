import { describe, expect, it } from 'vitest';
import { parseTextbookChapter } from '../textbookParser';

describe('callout box boundaries on plain text', () => {
  it('ends a box before a known section heading after a blank line', () => {
    const parsed = parseTextbookChapter([
      'Note: Key facts to remember',
      '',
      'Clinical Features',
      'Weight and length are plotted on age-matched charts.'
    ].join('\n'));
    expect(parsed.blocks[0].type).toBe('callout');
    expect(parsed.blocks[0].rawText).toBe('Key facts to remember');
    expect(parsed.blocks.slice(1).map((b) => b.rawText).join(' ')).toContain('Clinical Features');
    expect(parsed.blocks[0].rawText).not.toContain('Weight and length');
  });

  it('ends a box before a known section heading on the very next line', () => {
    const parsed = parseTextbookChapter([
      'Note: Measurements must be repeated on the same instrument.',
      'Clinical Features',
      'Weight and length are plotted on age-matched charts.'
    ].join('\n'));
    expect(parsed.blocks[0].type).toBe('callout');
    expect(parsed.blocks[0].rawText).toBe('Measurements must be repeated on the same instrument.');
    expect(parsed.blocks[1].rawText).toContain('Clinical Features');
  });

  it('ends a box before table captions and MCQ blocks', () => {
    const table = parseTextbookChapter([
      'Note: Measurements must be repeated on the same instrument.',
      'Table 1.1: Growth chart intervals by age',
      '| Age | Interval |'
    ].join('\n'));
    expect(table.blocks[0].rawText).toBe('Measurements must be repeated on the same instrument.');
    expect(table.blocks.some((b) => b.type === 'table')).toBe(true);

    const mcq = parseTextbookChapter([
      'Definition: A liquidity trap occurs at the zero lower bound.',
      'MCQ 1: Which policy tool remains effective?',
      'A. Open market operations',
      'B. Fiscal expansion'
    ].join('\n'));
    expect(mcq.blocks[0].rawText).toBe('A liquidity trap occurs at the zero lower bound.');
    expect(mcq.blocks.some((b) => b.type === 'question-mcq')).toBe(true);
  });

  it('does not absorb a numbered list after a blank line following a sentence-ending box', () => {
    const parsed = parseTextbookChapter([
      'Key takeaway — Serial abdominal examinations are more reliable than a single early assessment.',
      '',
      '1. Record the temperature',
      '2. Palpate the abdomen gently',
      '3. Arrange surgical review'
    ].join('\n'));
    expect(parsed.blocks[0].type).toBe('callout');
    expect(parsed.blocks[0].rawText).toBe(
      'Serial abdominal examinations are more reliable than a single early assessment.'
    );
    expect(parsed.blocks[1].type).toBe('list-ordered');
    expect(parsed.blocks[1].rawText).toContain('Record the temperature');
    expect(parsed.blocks[1].rawText).toContain('Arrange surgical review');
  });

  it('does not absorb a disabled So what? line into the previous box', () => {
    const parsed = parseTextbookChapter([
      'Note - Consolidation is disrupted when total sleep falls below six hours.',
      'So what? — Revision after a full night of sleep outperforms all-night cramming.',
      '',
      'Key takeaway — Protect sleep before and after study sessions.'
    ].join('\n'));
    expect(parsed.blocks[0].type).toBe('callout');
    expect(parsed.blocks[0].rawText).toBe('Consolidation is disrupted when total sleep falls below six hours.');
    expect(parsed.blocks[1].type).toBe('paragraph');
    expect(parsed.blocks[1].rawText).toContain('So what?');
    expect(parsed.blocks[2].type).toBe('callout');
  });

  it('keeps list content inside a box and preserves every source word', () => {
    const raw = [
      'Key takeaway:',
      '- First important observation',
      '- Second important observation',
      '',
      'Summary',
      'Regular plotting turns a single number into a trend.'
    ].join('\n');
    const parsed = parseTextbookChapter(raw);
    expect(parsed.blocks[0].type).toBe('callout');
    expect(parsed.blocks[0].rawText).toContain('- First important observation');
    expect(parsed.blocks[0].rawText).toContain('- Second important observation');
    const joined = parsed.blocks.map((b) => b.rawText).join(' ');
    for (const word of ['important', 'observation', 'Regular', 'plotting', 'trend']) {
      expect(joined).toContain(word);
    }
  });
});
