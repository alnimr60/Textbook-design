// Deterministic inline text normalization (LaTeX/unit cleanup). No AI calls, no network.

const SUPERSCRIPT_MAP: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '+': '⁺',
  '-': '⁻'
};

const SUBSCRIPT_MAP: Record<string, string> = {
  '0': '₀',
  '1': '₁',
  '2': '₂',
  '3': '₃',
  '4': '₄',
  '5': '₅',
  '6': '₆',
  '7': '₇',
  '8': '₈',
  '9': '₉',
  '+': '₊',
  '-': '₋'
};

/**
 * Transforms LaTeX math expressions and raw unit tags (e.g. `\text{ mg/m}^2\text{/hour}`, `$\ge 126\text{ mg/dL}$`, `\%`)
 * into clean, publication-grade academic typography (`mg/m²/hour`, `≥ 126 mg/dL`, `%`).
 */
function unwrapBracedLatexCommands(input: string, cmdNames: string[]): string {
  const cmdRegex = new RegExp(`\\\\(?:${cmdNames.join('|')})\\s*\\{`, 'g');
  let current = input;
  for (let pass = 0; pass < 4; pass++) {
    let changed = false;
    let out = '';
    let idx = 0;
    cmdRegex.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = cmdRegex.exec(current)) !== null) {
      out += current.slice(idx, match.index);
      const braceStart = match.index + match[0].length - 1;
      let depth = 1;
      let scan = braceStart + 1;
      while (scan < current.length && depth > 0) {
        if (current[scan] === '\\' && scan + 1 < current.length) {
          scan += 2;
          continue;
        }
        if (current[scan] === '{') depth++;
        else if (current[scan] === '}') depth--;
        scan++;
      }
      if (depth === 0) {
        out += current.slice(braceStart + 1, scan - 1);
        idx = scan;
        cmdRegex.lastIndex = scan;
        changed = true;
      } else {
        out += match[0];
        idx = braceStart + 1;
      }
    }
    out += current.slice(idx);
    current = out;
    if (!changed) break;
  }
  return current;
}

function formatMathSpanOperators(expr: string): string {
  let formatted = expr.trim();
  // Add balanced spaces around binary math operators (=, ×, ÷, ≈, ≠, ≤, ≥) between operands
  for (let pass = 0; pass < 2; pass++) {
    formatted = formatted.replace(
      /([A-Za-z0-9)%\]²³¹⁰⁴⁵⁶⁷⁸⁹₀-₉])\s*([=×÷≈≠≤≥])\s*([A-Za-z0-9(%\[√])/g,
      '$1 $2 $3'
    );
    formatted = formatted.replace(/(\d|\))\s*\+\s*(\d|\()/g, '$1 + $2');
  }
  return formatted.replace(/[ \t]{2,}/g, ' ').trim();
}

export function cleanLatexMathAndUnits(text: string): string {
  if (!text) return '';

  // Temporarily protect URLs from subscript/tilde/punctuation transforms
  const protectedUrls: string[] = [];
  let result = text.replace(/https?:\/\/[^\s)>]+/g, (url) => {
    const idx = protectedUrls.push(url) - 1;
    return `__URL_TOKEN_${idx}__`;
  });

  // Decode common HTML entities pasted from web/markdown (e.g. `&amp;`, `&ndash;`, `&ge;`)
  result = result
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&ndash;/gi, '–')
    .replace(/&mdash;/gi, '—')
    .replace(/&plusmn;/gi, '±')
    .replace(/&times;/gi, '×')
    .replace(/&ge;/gi, '≥')
    .replace(/&le;/gi, '≤')
    .replace(/&quot;/gi, '"')
    .replace(/(?:&#39;|&apos;)/gi, "'");

  // 0. Normalize double-escaped LaTeX delimiters (`\\[`, `\\]`, `\\(`, `\\)`, `\\%`) & commands (`\\ge`, `\\times`, `\\text`, `\\boxed`)
  result = result
    .replace(/\\\\([[\]()%])/g, '\\$1')
    .replace(
      /\\\\(?=(?:boxed|text|mathrm|mathbf|textbf|textit|textnormal|mathsf|emph|operatorname|frac|sqrt|le|leq|ge|geq|lt|gt|ll|gg|pm|mp|times|cdot|div|approx|simeq|sim|equiv|neq|ne|propto|infty|rightarrow|to|leftarrow|leftrightarrow|Rightarrow|uparrow|downarrow|degree|circ|micro|left|right|quad|qquad|alpha|beta|gamma|delta|epsilon|theta|kappa|lambda|mu|nu|pi|rho|sigma|tau|phi|chi|psi|omega|Delta|Omega)(?![a-zA-Z]))/g,
      '\\'
    );

  // 1. Convert mathematical inequality, arrow, arithmetic, and Greek symbols BEFORE unwrapping \text{...}
  // Using (?![a-zA-Z]) instead of \b so digit-adjacent tokens like \times10 or \leq5 and \times\text{...} always match.
  result = result.replace(/(?:\\degree(?![a-zA-Z])|\^\{?\\circ\}?)/g, '°');
  result = result.replace(/\\(le|leq)(?![a-zA-Z])/g, '≤');
  result = result.replace(/\\(ge|geq)(?![a-zA-Z])/g, '≥');
  result = result.replace(/\\lt(?![a-zA-Z])/g, '<');
  result = result.replace(/\\gt(?![a-zA-Z])/g, '>');
  result = result.replace(/\\ll(?![a-zA-Z])/g, '≪');
  result = result.replace(/\\gg(?![a-zA-Z])/g, '≫');
  result = result.replace(/\\pm(?![a-zA-Z])/g, '±');
  result = result.replace(/\\mp(?![a-zA-Z])/g, '∓');
  result = result.replace(/\\times(?![a-zA-Z])/g, '×');
  result = result.replace(/\\cdot(?![a-zA-Z])/g, '·');
  result = result.replace(/\\div(?![a-zA-Z])/g, '÷');
  result = result.replace(/\\approx(?![a-zA-Z])/g, '≈');
  result = result.replace(/\\simeq(?![a-zA-Z])/g, '≃');
  result = result.replace(/\\sim(?![a-zA-Z])/g, '~');
  result = result.replace(/\\equiv(?![a-zA-Z])/g, '≡');
  result = result.replace(/\\(neq|ne)(?![a-zA-Z])/g, '≠');
  result = result.replace(/\\propto(?![a-zA-Z])/g, '∝');
  result = result.replace(/\\infty(?![a-zA-Z])/g, '∞');
  result = result.replace(/\\(rightarrow|to)(?![a-zA-Z])/g, '→');
  result = result.replace(/\\leftarrow(?![a-zA-Z])/g, '←');
  result = result.replace(/\\leftrightarrow(?![a-zA-Z])/g, '↔');
  result = result.replace(/\\Rightarrow(?![a-zA-Z])/g, '⇒');
  result = result.replace(/\\uparrow(?![a-zA-Z])/g, '↑');
  result = result.replace(/\\downarrow(?![a-zA-Z])/g, '↓');
  result = result.replace(/\\micro(?![a-zA-Z])/g, 'μ');

  // Convert Greek characters commonly found in clinical / scientific text
  result = result.replace(/\\alpha(?![a-zA-Z])/g, 'α');
  result = result.replace(/\\beta(?![a-zA-Z])/g, 'β');
  result = result.replace(/\\gamma(?![a-zA-Z])/g, 'γ');
  result = result.replace(/\\delta(?![a-zA-Z])/g, 'δ');
  result = result.replace(/\\epsilon(?![a-zA-Z])/g, 'ε');
  result = result.replace(/\\theta(?![a-zA-Z])/g, 'θ');
  result = result.replace(/\\kappa(?![a-zA-Z])/g, 'κ');
  result = result.replace(/\\lambda(?![a-zA-Z])/g, 'λ');
  result = result.replace(/\\mu(?![a-zA-Z])/g, 'μ');
  result = result.replace(/\\nu(?![a-zA-Z])/g, 'ν');
  result = result.replace(/\\pi(?![a-zA-Z])/g, 'π');
  result = result.replace(/\\rho(?![a-zA-Z])/g, 'ρ');
  result = result.replace(/\\sigma(?![a-zA-Z])/g, 'σ');
  result = result.replace(/\\tau(?![a-zA-Z])/g, 'τ');
  result = result.replace(/\\phi(?![a-zA-Z])/g, 'φ');
  result = result.replace(/\\chi(?![a-zA-Z])/g, 'χ');
  result = result.replace(/\\psi(?![a-zA-Z])/g, 'ψ');
  result = result.replace(/\\omega(?![a-zA-Z])/g, 'ω');
  result = result.replace(/\\Delta(?![a-zA-Z])/g, 'Δ');
  result = result.replace(/\\Omega(?![a-zA-Z])/g, 'Ω');

  // 2. Unwrap \text{...}, \mathrm{...}, \mathbf{...}, ..., and \boxed{...} cleanly across nested braces
  result = unwrapBracedLatexCommands(result, [
    'text',
    'mathrm',
    'mathbf',
    'textbf',
    'textit',
    'textnormal',
    'mathsf',
    'emph',
    'operatorname',
    'boxed'
  ]);

  // 3. Unescape LaTeX, Markdown, and Unicode symbol backslash escapes before delimiter stripping
  result = result
    .replace(/\\%/g, '%')
    .replace(/\\&/g, '&')
    .replace(/\\#/g, '#')
    .replace(/\\>/g, '>')
    .replace(/\\</g, '<')
    .replace(/\\~/g, '~')
    .replace(/\\([≥≤±×·÷≈≠≡≃∝∞≪≫→←↔⇒↑↓°α-ωΑ-ΩΔΩ])/g, '$1');

  // 4. Remove \left / \right sizing prefixes and LaTeX spacing escapes (including `\ `)
  result = result
    .replace(/\\(?:left|right)\s*([()[\]|.])/g, (_, delim) => (delim === '.' ? '' : delim))
    .replace(/\\(?:quad|qquad|,|;|:)\s*/g, ' ')
    .replace(/\\[ \t]+/g, ' ')
    .replace(/\\!/g, '');

  // 5. Convert LaTeX fractions \frac{a}{b} -> a/b and \sqrt{a} -> √a
  result = result.replace(/\\frac\s*\{([^}]+)\}\s*\{([^}]+)\}/g, '$1/$2');
  result = result.replace(/\\sqrt\s*\{([^}]+)\}/g, (_, inner) =>
    inner.trim().length <= 2 ? `√${inner.trim()}` : `√(${inner.trim()})`
  );

  // 6. Convert superscripts ^{2+}, ^{-1}, ^2, etc.
  result = result.replace(/\^\{([0-9+\-]+)\}/g, (_, seq: string) =>
    seq
      .split('')
      .map((ch) => SUPERSCRIPT_MAP[ch] || ch)
      .join('')
  );
  result = result.replace(/\^([0-9+\-])(?![0-9A-Za-z])/g, (_, ch: string) => SUPERSCRIPT_MAP[ch] || `^${ch}`);

  // 7. Convert subscripts _{10}, _{1c}, _2, etc.
  result = result.replace(/_\{([0-9+\-]+)([a-zA-Z]*)\}/g, (_, nums: string, suffix: string) => {
    const subNums = nums
      .split('')
      .map((ch) => SUBSCRIPT_MAP[ch] || ch)
      .join('');
    return `${subNums}${suffix}`;
  });
  result = result.replace(/([A-Za-z0-9)\]])_([0-9])(?![A-Za-z0-9_])/g, (_, prefix: string, ch: string) => `${prefix}${SUBSCRIPT_MAP[ch] || `_${ch}`}`);

  // 8. Strip math delimiters `\(...\)`, `\[...\]`, `$$...$$`, and inline `$...$` math (preserving currency), formatting math operators cleanly
  result = result.replace(/\\\(([\s\S]*?)\\\)/g, (_, inner: string) => formatMathSpanOperators(inner));
  result = result.replace(/\\\[([\s\S]*?)\\\]/g, (_, inner: string) => formatMathSpanOperators(inner));
  result = result.replace(/\$\$([\s\S]*?)\$\$/g, (_, inner: string) => formatMathSpanOperators(inner));
  // Protect escaped dollar signs (`\$`) before matching `$...$` math spans (avoids regex lookbehinds for full Safari/iOS compatibility)
  result = result.replace(/\\\$/g, '__ESCAPED_DOLLAR_TOKEN__');
  result = result.replace(/\$([^$\n]{1,180}?)\$/g, (fullMatch, inner: string) => {
    const trimmedInner = inner.trim();
    if (!trimmedInner) return fullMatch;

    const isCurrencyLike =
      /^\d[\d,.\s]*(?:(?:to|and|or|vs|per|for|minus|plus)\b.*)?$/i.test(trimmedInner) ||
      /^\d[\d,.\s]*[+\-–]?\s*$/.test(trimmedInner);
    if (isCurrencyLike) return fullMatch;

    const hasMathSignal =
      /[\\^_≥≤±×·÷≈≠≡≃∝∞≪≫→←↔⇒↑↓°α-ωΑ-ΩΔΩ<>%=⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻₀₁₂₃₄₅₆₇₈₉₊₋√]/.test(trimmedInner) ||
      /^[A-Za-z][A-Za-z0-9²³¹⁰⁴⁵⁶⁷⁸⁹⁰₀-₉]*(?:\s*[+\-/]\s*[A-Za-z0-9²³¹⁰⁴⁵⁶⁷⁸⁹⁰₀-₉]+)*$/.test(trimmedInner);

    return hasMathSignal ? formatMathSpanOperators(trimmedInner) : fullMatch;
  });
  result = result.replace(/__ESCAPED_DOLLAR_TOKEN__/g, '$');

  // Unescape any stray residual single backslashes (e.g. `\LDL-C`, `\≥`)
  result = result.replace(/\\([A-Za-z0-9\s≥≤±×·÷≈≠≡≃∝∞≪≫→←↔⇒↑↓°α-ωΑ-ΩΔΩ*_[\]()#+\-.!%&<>~{},;:'"/?])/g, '$1');

  // 9. Clean redundant or clumsy wrapping parentheses around numbers and unit values
  // e.g. `less than (4 mg/m²/hour)` -> `less than 4 mg/m²/hour`
  result = result.replace(/\b(less than|greater than|at least|at most|<|>|≤|≥)\s*\(\s*([^)]+)\s*\)/gi, '$1 $2');

  // 10. Normalize multiple consecutive spaces
  result = result.replace(/[ \t]{2,}/g, ' ');

  // Restore protected URLs
  result = result.replace(/__URL_TOKEN_(\d+)__/g, (_, idxStr) => protectedUrls[Number(idxStr)] || '');

  return result;
}

/**
 * Sanitizes single inline strings (unescapes backslashes, normalizes LaTeX units, bold tags, etc.)
 */
export function sanitizeInlineText(text: string): string {
  if (!text) return '';
  // Keep inline `$...$` math as written, so the page renderer can typeset it.
  const mathSpans: string[] = [];
  let masked = '';
  let last = 0;
  let i = 0;
  while (i < text.length) {
    if (text[i] === '$' && text[i + 1] !== '$' && text[i - 1] !== '$') {
      const close = text.indexOf('$', i + 1);
      if (close > i + 1) {
        const inner = text.slice(i + 1, close);
        const isMath = !/[\n]/.test(inner) && !/^\s|\s$/.test(inner) && /[A-Za-z0-9\\^_{}]/.test(inner);
        if (isMath) {
          masked += `${text.slice(last, i)}@@INLINEMATH-${mathSpans.length}-END@@`;
          mathSpans.push(inner);
          i = close + 1;
          last = i;
          continue;
        }
      }
    }
    i++;
  }
  masked += text.slice(last);
  const cleaned = cleanLatexMathAndUnits(masked)
    .replace(/(\d+)\\\./g, '$1.')
    .replace(/(\d+)\\\)/g, '$1)')
    .replace(/\\([*_[\]()#+\-.!%&<>~{}≥≤±×·÷≈≠≡≃∝∞≪≫→←↔⇒↑↓°α-ωΑ-ΩΔΩ])/g, '$1')
    .replace(/【(\d+)(?::\d+)?†source】/g, '[$1]');
  if (mathSpans.length === 0) return cleaned;
  return cleaned.replace(/@@INLINEMATH-(\d+)-END@@/g, (_, idx: string) => `$${mathSpans[Number(idx)]}$`);
}

/**
 * Safely detects standalone AI chatbot offers or conversational closings
 * without matching legitimate clinical or academic text (e.g. "Note: ...").
 */
export function isTrailingAiOfferLine(line: string): boolean {
  const t = (line || '').trim();
  if (!t || t.length > 350) return false;
  // Strip any leading emoji/pictograph symbols (surrogate pairs, dingbats, variation selectors) safely
  const cleanedPrefix = t
    .replace(/^(?:[\uD83C-\uDBFF][\uDC00-\uDFFF]|[\u2600-\u27BF]|\uFE0F|\u200D)+\s*/g, '')
    .trim();
  if (!cleanedPrefix) return false;

  return (
    /^(?:I\s+(?:can|could|might)\s+(?:also\s+)?(?:create|generate|make|prepare|provide|build|draft|turn|convert)\s+(?:.{0,60}?\binto\s+)?(?:a\s+set\s+of\s+|an?\s+|some\s+)?(?:interactive\s+)?(?:study\s+|practice\s+|review\s+)?(?:flashcards?|quiz(?:zes)?|study\s+deck|study\s+guide|mcqs?|questions?|summary|notes|diagrams?|tables?)\b)/i.test(cleanedPrefix) ||
    /^(?:Would\s+you\s+like\s+me\s+to\b|If\s+you(?:'d|\s+would)?\s+like,?\s+I\s+(?:can|could)\b)/i.test(cleanedPrefix) ||
    /^(?:(?:I\s+)?Hope\s+this\s+(?:chapter\s+)?(?:helps|overview\s+helps|breakdown\s+is\s+useful|meets\s+your\s+needs)[!.]?\s*$)/i.test(cleanedPrefix) ||
    /^(?:Let\s+me\s+know\s+if\s+you\s+(?:need|want|would\s+like)\s+(?:any\s+)?(?:changes|more|further|clarifications|expansion|adjustments)\b)/i.test(cleanedPrefix) ||
    /^(?:Feel\s+free\s+to\s+ask\s+if\s+you\s+need\b|Please\s+let\s+me\s+know\s+if\b)/i.test(cleanedPrefix)
  );
}
