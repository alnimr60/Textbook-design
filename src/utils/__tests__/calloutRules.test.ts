import { describe, expect, it } from 'vitest';
import { matchCalloutLine, resolveCalloutConfig } from '../calloutRules';

const config = resolveCalloutConfig({ builtin: { 'so-what': { enabled: true } } });

describe('plain-text generic box rules', () => {
  it('does not turn number ranges or parenthetical dashes into boxes', () => {
    expect(
      matchCalloutLine('Clinical Practice Questions (1–10) — review items', config)
    ).toBeNull();
    expect(matchCalloutLine('Questions 1 - 10 cover clinical practice', config)).toBeNull();
  });

  it('does not turn short `Title: Subtitle` lines into note boxes', () => {
    expect(matchCalloutLine('Varicocele: The Venous Pathology', config)).toBeNull();
    expect(matchCalloutLine('Final Summary: The Clinical Mandate', config)).toBeNull();
  });

  it('does not turn a short sentence clause before a colon into a box', () => {
    expect(
      matchCalloutLine(
        'The dispute was clear: whichever power held the canal held the route to India.',
        config
      )
    ).toBeNull();
    expect(
      matchCalloutLine(
        'The evidence is convincing: sleep deprivation impairs recall of newly learned material.',
        config
      )
    ).toBeNull();
  });

  it('still recognises real labelled boxes with colons and dashes', () => {
    const redFlag = matchCalloutLine(
      'Red flags: Persistent weight loss across two visits requires prompt evaluation.',
      config
    );
    expect(redFlag?.type).toBe('note');
    expect(redFlag?.title).toBe('RED FLAGS');
    expect(redFlag?.remainingInlineText).toBe(
      'Persistent weight loss across two visits requires prompt evaluation.'
    );

    const examTip = matchCalloutLine(
      'Exam tip — Plot serial measurements on the same chart before changing treatment.',
      config
    );
    expect(examTip?.type).toBe('note');
    expect(examTip?.remainingInlineText).toBe(
      'Plot serial measurements on the same chart before changing treatment.'
    );

    const takeaway = matchCalloutLine('Key takeaway — Growth faltering is often the first sign.', config);
    expect(takeaway?.type).toBe('key-takeaway');
  });
});
