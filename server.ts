import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type } from '@google/genai';
import dotenv from 'dotenv';

dotenv.config();

const safeFilename = typeof import.meta !== 'undefined' && import.meta.url ? fileURLToPath(import.meta.url) : '';
const safeDirname = safeFilename ? path.dirname(safeFilename) : process.cwd();

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Lazy initialization of Gemini client
let aiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI {
  if (!aiClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    aiClient = new GoogleGenAI({
      apiKey: apiKey || '',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return aiClient;
}

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', hasApiKey: !!process.env.GEMINI_API_KEY });
});

// Pure Vector PDF TrueType (.ttf) Font Proxy & In-Memory Cache
const ALLOWED_TTF_FAMILIES = new Set([
  'Newsreader',
  'EB Garamond',
  'Libre Baskerville',
  'Crimson Pro',
  'Source Serif 4',
  'Cormorant Garamond',
  'Playfair Display',
  'Cinzel',
  'Plus Jakarta Sans',
  'Space Grotesk',
  'Inter',
  'Fira Code',
  'Space Mono',
  'Noto Sans',
  'Noto Sans Math',
  'Noto Sans Symbols 2'
]);

const ttfFontCache = new Map<string, Buffer>();
const ttfUrlIndexCache = new Map<string, Map<string, string>>();

async function getGoogleFontVariantUrls(family: string): Promise<Map<string, string>> {
  const cached = ttfUrlIndexCache.get(family);
  if (cached) return cached;

  const encoded = encodeURIComponent(family);
  const headers = { 'User-Agent': 'Java/1.8.0_291' };

  // Try full italic+weight matrix first; fall back to normal weights for upright-only families (Cinzel, Space Grotesk, Fira Code)
  let css = '';
  const urlsToTry = [
    `https://fonts.googleapis.com/css2?family=${encoded}:ital,wght@0,400;0,500;0,600;0,700;1,400;1,500;1,600;1,700&display=swap`,
    `https://fonts.googleapis.com/css2?family=${encoded}:ital,wght@0,400;0,700;1,400;1,700&display=swap`,
    `https://fonts.googleapis.com/css2?family=${encoded}:wght@400;500;600;700&display=swap`,
    `https://fonts.googleapis.com/css2?family=${encoded}:wght@400;700&display=swap`,
    `https://fonts.googleapis.com/css2?family=${encoded}:wght@400&display=swap`,
    `https://fonts.googleapis.com/css2?family=${encoded}&display=swap`
  ];

  for (const url of urlsToTry) {
    try {
      const resp = await fetch(url, { headers });
      if (resp.ok) {
        css = await resp.text();
        if (css.includes('.ttf')) break;
      }
    } catch {
      // try next URL pattern
    }
  }

  const variants = new Map<string, string>();
  const faceRegex = /@font-face\s*\{([^}]+)\}/g;
  let match: RegExpExecArray | null;
  while ((match = faceRegex.exec(css)) !== null) {
    const block = match[1];
    const styleMatch = block.match(/font-style:\s*(\w+)/i);
    const weightMatch = block.match(/font-weight:\s*(\d+)/i);
    const srcMatch = block.match(/src:\s*url\(([^)]+\.ttf)\)/i);
    if (srcMatch) {
      const st = (styleMatch?.[1] || 'normal').toLowerCase() === 'italic' ? 'italic' : 'normal';
      const wt = weightMatch?.[1] || '400';
      variants.set(`${st}:${wt}`, srcMatch[1]);
    }
  }

  if (variants.size > 0) {
    ttfUrlIndexCache.set(family, variants);
  }
  return variants;
}

app.get('/api/font-ttf', async (req, res) => {
  try {
    const family = typeof req.query.family === 'string' ? req.query.family.trim() : '';
    const requestedWeight = typeof req.query.weight === 'string' ? req.query.weight.trim() : '400';
    const requestedItalic = req.query.italic === '1' || req.query.italic === 'true';

    if (!family || !ALLOWED_TTF_FAMILIES.has(family)) {
      return res.status(400).json({ error: 'Unsupported font family requested.' });
    }

    const weightNum = parseInt(requestedWeight, 10) || 400;
    const normWeight = weightNum >= 600 ? '700' : '400';
    const normStyle = requestedItalic ? 'italic' : 'normal';
    const cacheKey = `${family}:${normStyle}:${normWeight}`;

    let fontBuffer = ttfFontCache.get(cacheKey);
    if (!fontBuffer) {
      const variants = await getGoogleFontVariantUrls(family);
      const ttfUrl =
        variants.get(`${normStyle}:${normWeight}`) ||
        variants.get(`${normStyle}:600`) ||
        variants.get(`${normStyle}:500`) ||
        variants.get(`${normStyle}:400`) ||
        variants.get(`normal:${normWeight}`) ||
        variants.get('normal:400') ||
        Array.from(variants.values())[0];

      if (!ttfUrl) {
        return res.status(404).json({ error: `TrueType binary not found for ${family}.` });
      }

      const fontResp = await fetch(ttfUrl);
      if (!fontResp.ok) {
        return res.status(502).json({ error: `Failed to download TrueType binary for ${family}.` });
      }

      fontBuffer = Buffer.from(await fontResp.arrayBuffer());
      ttfFontCache.set(cacheKey, fontBuffer);
    }

    res.setHeader('Content-Type', 'font/ttf');
    res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    return res.send(fontBuffer);
  } catch (err: any) {
    console.error('Error serving TTF font:', err);
    return res.status(500).json({ error: 'Failed to load font binary.' });
  }
});

// Highly resilient model failover list prioritizing available, responsive models
const MODELS_TO_TRY = [
  'gemini-3.5-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-3.1-flash-lite',
  'gemini-flash-latest'
];

async function generateWithFallback(ai: GoogleGenAI, requestConfig: any) {
  let lastError: any = null;

  for (const model of MODELS_TO_TRY) {
    try {
      const response = await ai.models.generateContent({
        ...requestConfig,
        model,
      });
      if (response && response.text) {
        return { response, modelUsed: model };
      }
    } catch (err: any) {
      lastError = err;
      const status = err?.status || err?.code || (err?.message?.includes('503') ? 503 : 'UNKNOWN');
      console.log(`Model ${model} returned status ${status}. Shifting to next candidate model...`);
    }
  }

  throw lastError || new Error('All AI models failed to respond.');
}

// Intelligent local rule-based fallback when AI models are unavailable (e.g. 503 high demand)
function localRuleBasedTypeset(rawText: string, userPrompt?: string, themePreference?: string) {
  const lines = rawText.split('\n');
  let chapterNum = 'CHAPTER 1';
  let chapterTitle = 'Academic Chapter';
  let chapterSub = '';

  // Scan first few lines for titles
  for (let i = 0; i < Math.min(lines.length, 10); i++) {
    const line = lines[i].trim();
    if (!line) continue;
    if (/^(chapter|module|unit|section)\s+([0-9ivxlcdm]+|[a-z]+)/i.test(line)) {
      chapterNum = line.toUpperCase();
      // Next non-empty line might be title
      for (let j = i + 1; j < Math.min(lines.length, 12); j++) {
        const nextLine = lines[j].trim();
        if (nextLine && !nextLine.startsWith('#')) {
          chapterTitle = nextLine.replace(/^[#*_\s]+|[#*_\s]+$/g, '');
          break;
        }
      }
      break;
    } else if (line.startsWith('# ')) {
      chapterTitle = line.replace(/^#\s+/, '').trim();
      break;
    }
  }

  // Format text into textbook blocks with visual text design
  const processedLines: string[] = [];
  let hasSetLead = false;

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    const trimmed = line.trim();
    if (!trimmed) {
      processedLines.push('');
      continue;
    }

    // Convert definition / note / takeaway / so-what keywords if not already formatted
    if (/^(the "so what\?" factor|so what\?|so what factor|clinical factor|so-what)\s*[:\-]/i.test(trimmed)) {
      const content = trimmed.replace(/^(the "so what\?" factor|so what\?|so what factor|clinical factor|so-what)\s*[:\-]\s*/i, '');
      processedLines.push(`THE "SO WHAT?" FACTOR: ${content}`);
    } else if (/^(definition|def|meaning)\s*[:\-]/i.test(trimmed)) {
      const content = trimmed.replace(/^(definition|def|meaning)\s*[:\-]\s*/i, '');
      processedLines.push(`DEFINITION: Core Concept: ${content}`);
    } else if (/^(key takeaway|takeaway|key point|important)\s*[:\-]/i.test(trimmed)) {
      const content = trimmed.replace(/^(key takeaway|takeaway|key point|important)\s*[:\-]\s*/i, '');
      processedLines.push(`KEY TAKEAWAY: Principle: ${content}`);
    } else if (/^(note|remark|insight)\s*[:\-]/i.test(trimmed)) {
      const content = trimmed.replace(/^(note|remark|insight)\s*[:\-]\s*/i, '');
      processedLines.push(`NOTE: Academic Insight: ${content}`);
    } else if (/^(example|worked example)\s*[:\-]/i.test(trimmed)) {
      const content = trimmed.replace(/^(example|worked example)\s*[:\-]\s*/i, '');
      processedLines.push(`EXAMPLE: Application: ${content}`);
    } else if (/^(theorem|law|lemma)\s*[:\-]/i.test(trimmed)) {
      const content = trimmed.replace(/^(theorem|law|lemma)\s*[:\-]\s*/i, '');
      processedLines.push(`THEOREM: Formal Statement: ${content}`);
    } else if (/^(stat|metric|finding)\s*[:\-]/i.test(trimmed)) {
      const content = trimmed.replace(/^(stat|metric|finding)\s*[:\-]\s*/i, '');
      processedLines.push(`STAT: ${content}`);
    } else if (/^(pullquote|quote|featured quote)\s*[:\-]/i.test(trimmed)) {
      const content = trimmed.replace(/^(pullquote|quote|featured quote)\s*[:\-]\s*/i, '');
      processedLines.push(`PULLQUOTE: ${content}`);
    } else if (/^(step|phase|stage)\s*(\d+)?\s*[:\-]/i.test(trimmed)) {
      const match = trimmed.match(/^(step|phase|stage)\s*(\d+)?\s*[:\-]\s*(.*)$/i);
      const stepNum = match && match[2] ? match[2].padStart(2, '0') : '01';
      const text = match ? match[3] : trimmed;
      processedLines.push(`STEP: ${stepNum} | ${text}`);
    } else if (/^(formula|equation)\s*[:\-]/i.test(trimmed)) {
      const content = trimmed.replace(/^(formula|equation)\s*[:\-]\s*/i, '');
      processedLines.push(`FORMULA: Mathematical Expression | ${content}`);
    } else if (/^(mcq|quiz|assessment)\s*(\d+)?\s*[:\-]/i.test(trimmed)) {
      const match = trimmed.match(/^(mcq|quiz|assessment)\s*(\d+)?\s*[:\-]\s*(.*)$/i);
      const qNum = match && match[2] ? `Q${match[2]}` : 'MCQ';
      const content = match ? match[3] : trimmed;
      processedLines.push(`MCQ: ${qNum} | ${content}`);
    } else if (/^(question|problem|exercise|review question)\s*(\d+)?\s*[:\-]/i.test(trimmed)) {
      const match = trimmed.match(/^(question|problem|exercise|review question)\s*(\d+)?\s*[:\-]\s*(.*)$/i);
      const qNum = match && match[2] ? `Q${match[2]}` : 'Question';
      const content = match ? match[3] : trimmed;
      processedLines.push(`QUESTION: ${qNum} | ${content}`);
    } else {
      // If this is the very first substantive paragraph, format as designed lead
      if (!hasSetLead && !trimmed.startsWith('#') && !trimmed.startsWith('>') && trimmed.length > 80) {
        processedLines.push(`LEAD: ${trimmed}`);
        hasSetLead = true;
      } else {
        processedLines.push(line);
      }
    }
  }

  // Select theme based on preference or deep text heuristics
  let chosenTheme = themePreference && themePreference !== 'auto' ? themePreference : 'editorial-aesthetic';
  let chosenFont = 'newsreader';
  let chosenLayout: 'two-column' | 'single-column' | 'margin-layout' = 'two-column';

  if (chosenTheme === 'auto' || !themePreference) {
    const lower = rawText.toLowerCase();
    if (lower.includes('pediatric') || lower.includes('growth assessment') || lower.includes('gestation') || lower.includes('fetus') || lower.includes('foetus') || lower.includes('clinical') || lower.includes('diagnostic') || lower.includes('syndrome')) {
      chosenTheme = 'medical-clinical';
      chosenFont = 'baskerville';
      chosenLayout = 'two-column';
    } else if (lower.includes('neuron') || lower.includes('patient') || lower.includes('biology') || lower.includes('synapse')) {
      chosenTheme = 'springer-emerald';
      chosenFont = 'baskerville';
      chosenLayout = 'two-column';
    } else if (lower.includes('quantum') || lower.includes('algorithm') || lower.includes('equation') || lower.includes('physics') || lower.includes('matrix')) {
      chosenTheme = 'mit-stem';
      chosenFont = 'sans';
      chosenLayout = 'two-column';
    } else if (lower.includes('history') || lower.includes('empire') || lower.includes('century') || lower.includes('renaissance') || lower.includes('gutenberg')) {
      chosenTheme = 'cambridge-crimson';
      chosenFont = 'crimson';
      chosenLayout = 'two-column';
    } else if (lower.includes('fashion') || lower.includes('poetry') || lower.includes('aesthetic') || lower.includes('haute') || lower.includes('modernism')) {
      chosenTheme = 'avant-garde-fashion';
      chosenFont = 'didot';
      chosenLayout = 'single-column';
    } else if (lower.includes('concrete') || lower.includes('architecture') || lower.includes('brutalist') || lower.includes('structure')) {
      chosenTheme = 'brutalist-architect';
      chosenFont = 'grotesk';
      chosenLayout = 'two-column';
    } else if (lower.includes('botany') || lower.includes('specimen') || lower.includes('flora') || lower.includes('fauna') || lower.includes('field guide')) {
      chosenTheme = 'vintage-field-guide';
      chosenFont = 'garamond';
      chosenLayout = 'margin-layout';
    } else {
      chosenTheme = 'editorial-aesthetic';
      chosenFont = 'newsreader';
      chosenLayout = 'two-column';
    }
  }

  return {
    chapterNumber: chapterNum,
    chapterTitle: chapterTitle || 'Academic Chapter',
    chapterSubtitle: chapterSub,
    theme: chosenTheme,
    columnLayout: chosenLayout,
    fontFamily: chosenFont,
    fontSize: 'base',
    enableDropCap: true,
    enableRunningHeader: true,
    enableRunningFooter: true,
    showDecorators: true,
    formattedMarkdown: processedLines.join('\n'),
    aiDesignNotes: `Typeset tailored to the text's subject matter: Selected ${chosenTheme} palette, ${chosenFont} typography, and ${chosenLayout} geometry, with dedicated typographic callouts and key metric blocks matching the source material.`,
  };
}

// AI Chapter Design & Typesetting Endpoint
app.post('/api/ai/design-chapter', async (req, res) => {
  try {
    const { rawText, userPrompt, themePreference } = req.body;

    if (!rawText || typeof rawText !== 'string' || !rawText.trim()) {
      return res.status(400).json({ error: 'Text is required to design a textbook chapter.' });
    }

    const ai = getGeminiClient();

    const systemInstruction = `You are an elite academic and editorial art director, master typesetter, and layout engine.
Your mission is to take raw, unformatted, or draft chapter text, lecture notes, or articles and transform them into a breathtaking, publication-ready academic textbook or editorial layout.

CRITICAL MANDATE:
1. DESIGN MUST BE DONE ACCORDING TO THE SPECIFIC TEXT PROVIDED:
   - Carefully analyze the subject matter (e.g. quantum physics, molecular biology, renaissance history, high fashion, architectural theory, philosophy, computer science).
   - Tailor the theme, typography, column layout, and page atmosphere to genuinely fit the text's discipline, historical era, and reading mood.
   - Text should NOT just be flat paragraphs of grey text; text itself MUST have intentional visual design elements where appropriate.

2. TEXT DESIGN ELEMENTS TO EMBED INTO THE TEXT:
   Analyze the text and elevate key sentences, metrics, processes, or statements into distinct visual design blocks:
   - STAT / DATA FINDING: When text mentions statistics, percentages, benchmarks, or quantitative findings:
     Format as: 'STAT: [Number/Metric] | [Explanatory caption]'
     Example: 'STAT: 99.4% | Accuracy rate achieved across double-blind clinical trials'
     Example: 'STAT: 20 Million | Individual printed volumes pressed across Europe within 50 years'
   - PULLQUOTE / EDITORIAL HIGHLIGHT: When text contains a pivotal quote, profound axiom, or striking epigram:
     Format as: 'PULLQUOTE: "[Memorable statement or thesis quote]" — [Author or Source]'
   - STEP / PROCESS MILESTONE: When text describes sequential phases, protocols, algorithms, or historical eras:
     Format as: 'STEP: 01 | [Phase Title] | [Detailed description]'
     Example: 'STEP: 01 | Perceptual Registration | Stimuli enter entorhinal cortex via perforant path.'
   - FORMULA / EQUATION CARD: When text presents mathematical equations, physical relations, or formal axioms:
     Format as: 'FORMULA: [Name of Law] | [Mathematical or symbolic expression] | [Explanation]'
     Example: 'FORMULA: Planck-Einstein Relation | E = h \\nu | Relates the energy of a photon directly to its frequency'
   - LEAD PARAGRAPH: Format the opening synthesis or abstract with:
     Format as: 'LEAD: [Introductory paragraph that sets up the chapter thesis]'
   - PEDAGOGICAL CALLOUT BOXES:
     * 'THE "SO WHAT?" FACTOR: [Key clinical implication or diagnostic red flag]'
     * 'DEFINITION: [Term]: [Formal definition]'
     * 'KEY TAKEAWAY: [Concept]: [Core conclusion]'
     * 'NOTE: [Insight]: [Contextual nuance or clinical note]'
     * 'EXAMPLE: [Title]: [Worked illustration or real-world application]'
     * 'CASE STUDY: [Title]: [In-depth empirical breakdown]'
     * 'THEOREM: [Name]: [Formal mathematical or physical statement]'
     * 'WARNING: [Pitfall]: [Common misconception or hazard]'
     * 'SUMMARY: [Wrap-up]: [Numbered key takeaways]'
   - ACADEMIC DATA TABLES:
     Format comparative analyses, quantitative data, or multi-attribute categories using markdown pipe tables:
     TABLE: [Table Title or Caption]
     | Header 1 | Header 2 | Header 3 |
     | :--- | :--- | :--- |
     | Value 1 | Value 2 | Value 3 |
   - MATCHING QUESTIONS & RELATIONAL ASSOCIATIONS:
     Whenever the text contains matching problems, column links, or term-to-definition pairs:
     MATCHING: [Instruction describing the matching objective]
     1. [Premise 1] - A. [Response A]
     2. [Premise 2] - B. [Response B]
     3. [Premise 3] - C. [Response C]
     4. [Premise 4] - D. [Response D]
     Answer: 1-A, 2-B, 3-C, 4-D
     Explanation: [Pedagogical rationale clarifying the associations]
   - INLINE RICH TYPOGRAPHY & CLEAN UNITS:
     Use **bold** for key terms, *italics* for Latin phrases/emphasis, and \`code\` for symbols.
     Never output raw LaTeX commands like '\\text{ mg/m}^2\\text{/hour}' or clumsy escaped parentheses like 'less than (4\\text{ mg/m}^2\\text{/hour})'.
     Always format units into clean, publication-grade academic typography (e.g. '< 4 mg/m²/hour' or 'less than 4 mg/m²/hour').

    - MULTIPLE CHOICE QUESTIONS (MCQs) & ASSESSMENT CARDS:
      Whenever the text contains review questions, self-assessments, or multiple-choice questions:
      Format each question with its options and answer cleanly:
      MCQ: [Question Number or Title] | [Question Stem]
      A) [Option A text]
      B) [Option B text]
      C) [Option C text]
      D) [Option D text]
      Answer: [Option Letter]
      Explanation: [Why this option is correct and key pedagogical takeaway]
    - CONCEPTUAL & REVIEW QUESTIONS:
      When there are open-ended discussion questions or homework problems:
      QUESTION: [Number/Title] | [Question Stem]
      Answer: [Guiding points or model answer if available]

3. PRESERVE 100% OF THE SUBSTANCE:
   Do not omit substantive technical arguments or facts from the user's text. Format and design the text; do not hollow it out.

4. CHOOSE THE MOST FITTING THEME & TYPOGRAPHY FOR THE TEXT:
   - STEM & Computer Science: 'mit-stem' (sans or monospace, two-column) or 'retro-computational'
   - Biology, Medicine & Ecology: 'springer-emerald' (baskerville or garamond, two-column) or 'vintage-field-guide'
   - History, Law & Philosophy: 'oxford-classic' or 'cambridge-crimson' (crimson or garamond, two-column)
   - Architecture & Engineering: 'brutalist-architect' (grotesk, two-column)
   - Fashion, Art & Literature: 'avant-garde-fashion' (didot, single-column) or 'editorial-aesthetic' (newsreader, two-column or margin)

5. In 'aiDesignNotes', explain how the specific text guided both the layout (theme, font, columns) and the micro text design (stats, pullquotes, formulas, steps).

Output pure JSON matching the requested schema.`;

    const promptText = `Please analyze, structure, and typeset the following chapter text into a publication-grade layout. Evaluate the emotional tone, discipline, and historical context of the text to select the most stunning design configuration.

${userPrompt ? `USER SPECIFIC INSTRUCTIONS / PROMPT:\n${userPrompt}\n` : ''}
${themePreference && themePreference !== 'auto' ? `PREFERRED THEME: ${themePreference}\n` : ''}

RAW CHAPTER TEXT:
"""
${rawText}
"""`;

    let parsedData: any = null;

    try {
      const { response } = await generateWithFallback(ai, {
        contents: promptText,
        config: {
          systemInstruction,
          temperature: 0.3,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              chapterNumber: {
                type: Type.STRING,
                description: 'e.g. "CHAPTER 1", "CHAPTER 4", "MODULE 3"',
              },
              chapterTitle: {
                type: Type.STRING,
                description: 'Clear, authoritative chapter title',
              },
              chapterSubtitle: {
                type: Type.STRING,
                description: 'Descriptive subtitle or thematic summary',
              },
              theme: {
                type: Type.STRING,
                description: 'editorial-aesthetic | oxford-classic | cambridge-crimson | mit-stem | springer-emerald | norton-editorial | monochrome-modern | vintage-field-guide | brutalist-architect | avant-garde-fashion | retro-computational',
              },
              columnLayout: {
                type: Type.STRING,
                description: 'two-column | single-column | margin-layout',
              },
              fontFamily: {
                type: Type.STRING,
                description: 'newsreader | garamond | baskerville | crimson | serif4 | sans | didot | grotesk | monospace',
              },
              fontSize: {
                type: Type.STRING,
                description: 'sm | base | lg',
              },
              enableDropCap: {
                type: Type.BOOLEAN,
                description: 'Whether opening paragraph has an ornamental drop cap',
              },
              enableRunningHeader: {
                type: Type.BOOLEAN,
              },
              enableRunningFooter: {
                type: Type.BOOLEAN,
              },
              showDecorators: {
                type: Type.BOOLEAN,
              },
              formattedMarkdown: {
                type: Type.STRING,
                description: 'The complete typeset chapter text formatted with standard markdown headings, epigraphs, lists, and textbook callout tags (DEFINITION:, KEY TAKEAWAY:, NOTE:, etc.). Must contain the full text content.',
              },
              aiDesignNotes: {
                type: Type.STRING,
                description: 'A brief 1-2 sentence note explaining the typeset choices and structural enhancements made.',
              },
            },
            required: [
              'chapterNumber',
              'chapterTitle',
              'theme',
              'columnLayout',
              'fontFamily',
              'formattedMarkdown',
              'aiDesignNotes',
            ],
          },
        },
      });

      const responseText = response.text || '{}';
      const cleanJson = responseText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
      parsedData = JSON.parse(cleanJson);
    } catch (aiErr: any) {
      console.log('AI models temporarily busy. Seamlessly engaged local academic typesetting engine fallback.');
      parsedData = localRuleBasedTypeset(rawText, userPrompt, themePreference);
      parsedData.aiDesignNotes = 'Typeset complete. (Academic layout engine applied during peak AI service load)';
    }

    return res.json({
      success: true,
      data: parsedData,
    });
  } catch (error: any) {
    console.error('Error in /api/ai/design-chapter:', error);
    return res.status(500).json({
      error: error.message || 'An error occurred during AI textbook layout generation.',
    });
  }
});

// Vite middleware for development / Static file serving for production
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Textbook PDF Designer Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
