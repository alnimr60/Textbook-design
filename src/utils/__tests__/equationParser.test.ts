import { describe, expect, it } from 'vitest';
import { parseTextbookChapter } from '../textbookParser';

describe('equation blocks', () => {
  it('turns a display equation into an equation block', () => {
    const text = 'Body paragraph before the equation.\n\n$$\\frac{F}{m} = a$$\n\nBody paragraph after the equation.';
    const { blocks } = parseTextbookChapter(text);
    const equation = blocks.find((b) => b.type === 'equation');
    expect(equation).toBeDefined();
    expect(equation?.rawText).toBe('\\frac{F}{m} = a');
    expect(equation?.formulaNotation).toBe('\\frac{F}{m} = a');
    expect(equation?.rawText.includes('$$')).toBe(false);
  });

  it('keeps a boxed formula as a formula card', () => {
    const { blocks } = parseTextbookChapter('$$\\boxed{E = mc^2}$$');
    expect(blocks.some((b) => b.type === 'formula-card')).toBe(true);
    expect(blocks.some((b) => b.type === 'equation')).toBe(false);
  });

  it('turns bracket display math into an equation block', () => {
    const { blocks } = parseTextbookChapter('\\[x^2 + y^2 = r^2\\]');
    const equation = blocks.find((b) => b.type === 'equation');
    expect(equation?.rawText).toBe('x^2 + y^2 = r^2');
  });
});
