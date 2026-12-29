/**
 * Small math notation reader for equation blocks.
 * It turns simple TeX-style source (fractions, roots, powers, symbols)
 * into a tree. The preview and the PDF use the same tree, so they match.
 */

export type MathNode =
  | { type: 'text'; value: string }
  | { type: 'row'; children: MathNode[] }
  | { type: 'frac'; num: MathNode[]; den: MathNode[] }
  | { type: 'sqrt'; body: MathNode[] }
  | { type: 'sup'; body: MathNode[] }
  | { type: 'sub'; body: MathNode[] };

const SYMBOLS: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', zeta: 'ζ', eta: 'η',
  theta: 'θ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ',
  pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ', phi: 'φ', chi: 'χ',
  psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π',
  Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  times: '×', cdot: '·', div: '÷', pm: '±', mp: '∓',
  le: '≤', leq: '≤', ge: '≥', geq: '≥', lt: '<', gt: '>',
  ne: '≠', neq: '≠', approx: '≈', equiv: '≡', sim: '∼', propto: '∝',
  to: '→', rightarrow: '→', leftarrow: '←', leftrightarrow: '↔',
  Rightarrow: '⇒', uparrow: '↑', downarrow: '↓',
  infty: '∞', partial: '∂', nabla: '∇', sum: '∑', prod: '∏', int: '∫',
  degree: '°', circ: '°', micro: 'µ', angle: '∠', perp: '⊥', parallel: '∥',
  in: '∈', notin: '∉', subset: '⊂', cup: '∪', cap: '∩', forall: '∀', exists: '∃',
  ldots: '…', dots: '…', cdots: '⋯', prime: '′'
};

/** Commands whose braced content stays as normal text (upright words). */
const WORD_COMMANDS = new Set([
  'text', 'mathrm', 'mathbf', 'textbf', 'textit', 'mathit', 'operatorname', 'boxed',
  'mathbb', 'mathcal', 'mathfrak', 'mathsf', 'mathtt', 'boldsymbol'
]);

/** Function names and operators that print upright. */
const FUNCTION_COMMANDS = new Set([
  'sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'arcsin', 'arccos', 'arctan',
  'sinh', 'cosh', 'tanh', 'log', 'ln', 'lg', 'exp', 'lim', 'max', 'min', 'sup', 'inf',
  'det', 'gcd', 'deg', 'dim', 'ker', 'arg', 'mod'
]);

/** Accent commands: a combining mark goes after the body. */
const ACCENT_COMMANDS: Record<string, string> = {
  vec: '\u20d7',
  hat: '\u0302',
  bar: '\u0304',
  overline: '\u0305',
  dot: '\u0307',
  ddot: '\u0308',
  tilde: '\u0303'
};

/** Commands that change size or style but print nothing. */
const SILENT_COMMANDS = new Set(['displaystyle', 'textstyle', 'limits', 'nolimits', 'big', 'Big', 'bigg', 'Bigg']);

/** Space commands. */
const SPACE_COMMANDS = new Set(['quad', 'qquad', ' ', ',', ';', ':', '!']);

/** Removes math delimiters such as `$$...$$`, `\[...\]`, `\( ... \)`. */
export function stripMathDelimiters(raw: string): string {
  let s = (raw || '').trim();
  const pairs: Array<[RegExp, RegExp]> = [
    [/^\$\$/, /\$\$$/],
    [/^\\{1,2}\[/, /\\{1,2}\]$/],
    [/^\\{1,2}\(/, /\\{1,2}\)$/]
  ];
  for (const [open, close] of pairs) {
    if (open.test(s) && close.test(s)) {
      const next = s.replace(open, '').replace(close, '').trim();
      if (next) {
        s = next;
        break;
      }
    }
  }
  return s;
}

/** Reads simple TeX-style math source into a tree. Unknown input stays as text. */
export function parseMath(source: string): MathNode[] {
  const src = stripMathDelimiters(source).replace(/\r?\n/g, ' ');
  let pos = 0;

  const skipSpaces = () => {
    while (pos < src.length && /\s/.test(src[pos])) pos++;
  };

  const readCommand = (): string => {
    // pos is on the backslash
    pos++;
    if (pos >= src.length) return '';
    const next = src[pos];
    if (!/[a-zA-Z]/.test(next)) {
      pos++;
      return next;
    }
    const start = pos;
    while (pos < src.length && /[a-zA-Z]/.test(src[pos])) pos++;
    return src.slice(start, pos);
  };

  const parseGroup = (): MathNode[] => {
    // pos is on '{'
    pos++;
    const nodes = parseSeq(true);
    if (src[pos] === '}') pos++;
    return nodes;
  };

  const parseArg = (): MathNode[] => {
    skipSpaces();
    if (pos >= src.length) return [];
    if (src[pos] === '{') return parseGroup();
    if (src[pos] === '\\') {
      const cmd = readCommand();
      if (SYMBOLS[cmd]) return [{ type: 'text', value: SYMBOLS[cmd] }];
      if (cmd === 'frac' || cmd === 'dfrac' || cmd === 'tfrac') {
        const num = parseArg();
        const den = parseArg();
        return [{ type: 'frac', num, den }];
      }
      if (cmd === 'sqrt') {
        return [{ type: 'sqrt', body: parseArg() }];
      }
      return [{ type: 'text', value: cmd }];
    }
    return [{ type: 'text', value: src[pos++] }];
  };

  const parseSeq = (stopAtBrace: boolean): MathNode[] => {
    const nodes: MathNode[] = [];
    let text = '';
    const flush = () => {
      if (text) {
        nodes.push({ type: 'text', value: text });
        text = '';
      }
    };

    while (pos < src.length) {
      const ch = src[pos];
      if (ch === '}') {
        if (stopAtBrace) break;
        pos++;
        continue;
      }
      if (ch === '{') {
        flush();
        nodes.push({ type: 'row', children: parseGroup() });
        continue;
      }
      if (ch === '^' || ch === '_') {
        flush();
        pos++;
        const body = parseArg();
        nodes.push({ type: ch === '^' ? 'sup' : 'sub', body });
        continue;
      }
      if (ch === '&') {
        // alignment tab: ignore
        pos++;
        continue;
      }
      if (ch === '~') {
        text += ' ';
        pos++;
        continue;
      }
      if (/\s/.test(ch)) {
        pos++;
        if (!text.endsWith(' ')) text += ' ';
        continue;
      }
      if (ch === '\\') {
        const cmd = readCommand();
        if (cmd === 'frac' || cmd === 'dfrac' || cmd === 'tfrac') {
          flush();
          const num = parseArg();
          const den = parseArg();
          nodes.push({ type: 'frac', num, den });
          continue;
        }
        if (cmd === 'sqrt') {
          flush();
          skipSpaces();
          // Optional root index: \sqrt[3]{x}
          if (src[pos] === '[') {
            const close = src.indexOf(']', pos);
            if (close !== -1) pos = close + 1;
          }
          nodes.push({ type: 'sqrt', body: parseArg() });
          continue;
        }
        if (FUNCTION_COMMANDS.has(cmd)) {
          text += cmd;
          continue;
        }
        if (ACCENT_COMMANDS[cmd]) {
          skipSpaces();
          const inner = parseArg();
          nodes.push({ type: 'row', children: inner });
          nodes.push({ type: 'text', value: ACCENT_COMMANDS[cmd] });
          continue;
        }
        if (SILENT_COMMANDS.has(cmd)) {
          continue;
        }
        if (cmd === 'left' || cmd === 'right') {
          // Drop the sizing command, keep the delimiter that follows.
          skipSpaces();
          if (src[pos] === '\\') {
            const delim = readCommand();
            if (delim === '{' || delim === '}') text += delim;
            else if (SYMBOLS[delim]) text += SYMBOLS[delim];
          } else if (src[pos] === '.') {
            pos++;
          } else if (src[pos]) {
            text += src[pos++];
          }
          continue;
        }
        if (SPACE_COMMANDS.has(cmd)) {
          text += cmd === 'quad' || cmd === 'qquad' ? '\u2003' : '\u2009';
          continue;
        }
        if (cmd === '\\') {
          text += ' ';
          continue;
        }
        if (WORD_COMMANDS.has(cmd)) {
          flush();
          const inner = parseArg();
          nodes.push({ type: 'row', children: inner });
          continue;
        }
        if (SYMBOLS[cmd]) {
          text += SYMBOLS[cmd];
          continue;
        }
        // Unknown command: show its name so the user can see and fix it.
        text += cmd;
        continue;
      }
      text += ch;
      pos++;
    }
    flush();
    return nodes;
  };

  return parseSeq(false);
}

export interface InlineMathPart {
  type: 'text' | 'math';
  value: string;
}

/**
 * Splits paragraph text into plain text and inline `$...$` math parts.
 * A single `$` pair with no line break and no space just inside the dollars is math.
 * Display math `$$...$$` and prices such as `$5 and $6` stay as text.
 */
export function splitInlineMath(text: string): InlineMathPart[] {
  const src = text || '';
  const parts: InlineMathPart[] = [];
  let last = 0;
  let i = 0;
  while (i < src.length) {
    if (src[i] === '$' && src[i + 1] !== '$' && src[i - 1] !== '$') {
      const close = src.indexOf('$', i + 1);
      if (close > i + 1) {
        const inner = src.slice(i + 1, close);
        const isMath = !/[\n]/.test(inner) && !/^\s|\s$/.test(inner) && /[A-Za-z0-9\\^_{}]/.test(inner);
        if (isMath) {
          if (i > last) parts.push({ type: 'text', value: src.slice(last, i) });
          parts.push({ type: 'math', value: inner });
          i = close + 1;
          last = i;
          continue;
        }
      }
    }
    i++;
  }
  if (last < src.length) parts.push({ type: 'text', value: src.slice(last) });
  return parts;
}

/** The LaTeX source of a math string, without outer `$` delimiters. */
export function toLatexSource(source: string): string {
  return stripMathDelimiters(source);
}

/** Plain reading of an equation, used for screen readers and tests. */
export function mathToPlainText(source: string): string {
  const toText = (nodes: MathNode[]): string =>
    nodes
      .map((node) => {
        switch (node.type) {
          case 'text':
            return node.value;
          case 'row':
            return toText(node.children);
          case 'frac':
            return `${wrap(toText(node.num))}/${wrap(toText(node.den))}`;
          case 'sqrt':
            return `√(${toText(node.body)})`;
          case 'sup':
            return `^(${toText(node.body)})`;
          case 'sub':
            return `_(${toText(node.body)})`;
          default:
            return '';
        }
      })
      .join('');
  const wrap = (text: string) => (text.length > 1 ? `(${text})` : text);
  return toText(parseMath(source)).replace(/\s+/g, ' ').trim();
}

/** True when the source has at least one math feature that needs the equation view. */
export function hasMathStructure(source: string): boolean {
  return /\\(frac|dfrac|tfrac|sqrt)\b/.test(source) || /[\^_]/.test(source);
}
