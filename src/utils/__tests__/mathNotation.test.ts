import { describe, expect, it } from 'vitest';
import { mathToPlainText, parseMath, stripMathDelimiters } from '../mathNotation';

describe('mathNotation', () => {
  it('strips display delimiters and keeps the inside', () => {
    expect(stripMathDelimiters('$$\\frac{a}{b}$$')).toBe('\\frac{a}{b}');
    expect(stripMathDelimiters('\\[x^2 + y^2 = r^2\\]')).toBe('x^2 + y^2 = r^2');
    expect(stripMathDelimiters('$$$$')).toBe('$$$$');
  });

  it('parses fractions, roots, powers and symbols', () => {
    const nodes = parseMath('\\frac{\\alpha + 1}{\\sqrt{x^2}} \\le y_{i}');
    const flat = JSON.stringify(nodes);
    expect(flat).toContain('"type":"frac"');
    expect(flat).toContain('"type":"sqrt"');
    expect(flat).toContain('"type":"sup"');
    expect(flat).toContain('"type":"sub"');
    expect(flat).toContain('α');
    expect(flat).toContain('≤');
  });

  it('keeps every number and letter from the source', () => {
    expect(mathToPlainText('\\frac{a+b}{c} = x^2')).toBe('(a+b)/c = x^(2)');
    expect(mathToPlainText('\\sqrt{9} + \\pi')).toBe('√(9) + π');
  });

  it('reads text commands as words and drops sizing commands', () => {
    const nodes = parseMath('\\text{speed} = \\left(\\frac{d}{t}\\right)');
    expect(mathToPlainText('\\text{speed} = \\left(\\frac{d}{t}\\right)')).toBe('speed = (d/t)');
    expect(JSON.stringify(nodes)).not.toContain('left');
  });

  it('shows unknown commands as text so the user can fix them', () => {
    expect(mathToPlainText('\\unknowncmd + 1')).toBe('unknowncmd + 1');
  });

  it('handles a missing closing brace without losing text', () => {
    expect(mathToPlainText('\\frac{a}{b')).toContain('a');
    expect(mathToPlainText('\\frac{a}{b')).toContain('b');
  });
});
