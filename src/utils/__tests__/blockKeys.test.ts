import { describe, expect, it } from 'vitest';
import { parseTextbookChapter } from '../textbookParser';
import { applyBlockOverrides, applyBlockTypeChoice, assignOverrideKeys } from '../blockKeys';

describe('block override keys', () => {
  it('produces the same key for identical content regardless of nearby markup', () => {
    const plain = parseTextbookChapter('Growth Assessment\n\nFirst paragraph.\n\nManagement\nGive fluids.');
    const marked = parseTextbookChapter('Growth Assessment\n\nFirst paragraph.\n\n## Management\nGive fluids.');
    const plainBlock = plain.blocks.find((b) => b.rawText === 'First paragraph.');
    const markedBlock = marked.blocks.find((b) => b.rawText === 'First paragraph.');
    expect(plainBlock?.overrideKey).toBeTruthy();
    expect(plainBlock?.overrideKey).toBe(markedBlock?.overrideKey);

    // Changing the block type directly keeps the content key intact
    const changed = applyBlockTypeChoice(markedBlock!, 'heading-2');
    expect(changed.overrideKey).toBe(markedBlock!.overrideKey);
    expect(changed.rawText).toBe(markedBlock!.rawText);
  });

  it('applies a user type choice without altering block words', () => {
    const source = {
      id: 'blk-1',
      type: 'paragraph' as const,
      rawText: 'Growth is an increase in body size.'
    };
    const asCallout = applyBlockTypeChoice(source, 'callout:definition');
    expect(asCallout.type).toBe('callout');
    expect(asCallout.calloutType).toBe('definition');
    expect(asCallout.title).toBe('DEFINITION');
    expect(asCallout.rawText).toBe(source.rawText);
    expect(asCallout.userOverride).toBe(true);

    const asHeading = applyBlockTypeChoice(source, 'heading-2');
    expect(asHeading.type).toBe('heading-2');
    expect(asHeading.rawText).toBe(source.rawText);
  });

  it('maps overrides onto parsed blocks by overrideKey', () => {
    const parsed = parseTextbookChapter('Growth Assessment\n\nPlain paragraph to promote.');
    const target = parsed.blocks.find((b) => (b.rawText || '').includes('Plain paragraph'))!;
    const result = applyBlockOverrides(parsed.blocks, {
      [target.overrideKey!]: 'callout:key-takeaway'
    });
    const updated = result.find((b) => b.overrideKey === target.overrideKey)!;
    expect(updated.type).toBe('callout');
    expect(updated.calloutType).toBe('key-takeaway');
    expect(updated.rawText).toBe(target.rawText);
  });
});
