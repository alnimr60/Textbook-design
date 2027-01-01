// Vercel serverless function: /api/font-ttf?family=...&weight=...&italic=...
// Serves TrueType font binaries for PDF export (same output as server.ts).
// Self-contained so the Vercel bundle needs no other local files.
import type { IncomingMessage, ServerResponse } from 'node:http';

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
  'Noto Sans Arabic',
  'Noto Sans Devanagari',
  'Noto Emoji',
  'Noto Sans SC',
  'Noto Sans Math',
  'Noto Sans Symbols 2'
]);

const ttfFontCache = new Map<string, Uint8Array>();
const ttfUrlIndexCache = new Map<string, Map<string, string>>();

// Google Fonts needs one fetch per family; large families such as Noto Sans SC take a moment.
async function getGoogleFontVariantUrls(family: string): Promise<Map<string, string>> {
  const cached = ttfUrlIndexCache.get(family);
  if (cached) return cached;

  const encoded = encodeURIComponent(family);
  const headers = { 'User-Agent': 'Java/1.8.0_291' };

  let css = '';
  // Cormorant Garamond is embedded whole in PDF export. The css2 (variable) file breaks
  // pdf-lib's full embedder, so use the legacy static file with Latin Extended-A coverage.
  const urlsToTry =
    family === 'Cormorant Garamond'
      ? [
          'https://fonts.googleapis.com/css?family=Cormorant+Garamond:400,500,600,700,400italic,500italic,600italic,700italic&subset=latin,latin-ext',
          `https://fonts.googleapis.com/css2?family=${encoded}:ital,wght@0,400;0,500;0,600;0,700;1,400;1,500;1,600;1,700&display=swap`
        ]
      : [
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
        const text = await resp.text();
        if (text.includes('.ttf')) {
          css = text;
          break;
        }
      }
    } catch {
      // Try the next URL pattern.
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
      const weight = weightMatch?.[1] || '400';
      variants.set(`${st}:${weight}`, srcMatch[1]);
    }
  }

  if (variants.size > 0) {
    ttfUrlIndexCache.set(family, variants);
  }
  return variants;
}

type TtfResult =
  | { status: 200; body: Uint8Array }
  | { status: 400 | 404 | 502; error: string };

async function getFontTtf(
  family: string,
  requestedWeight: string,
  requestedItalic: boolean
): Promise<TtfResult> {
  if (!family || !ALLOWED_TTF_FAMILIES.has(family)) {
    return { status: 400, error: 'Unsupported font family requested.' };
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
      return { status: 404, error: `TrueType binary not found for ${family}.` };
    }

    const fontResp = await fetch(ttfUrl);
    if (!fontResp.ok) {
      return { status: 502, error: `Failed to download TrueType binary for ${family}.` };
    }

    fontBuffer = new Uint8Array(await fontResp.arrayBuffer());
    ttfFontCache.set(cacheKey, fontBuffer);
  }

  return { status: 200, body: fontBuffer };
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    const url = new URL(req.url || '/', 'http://localhost');
    const family = (url.searchParams.get('family') || '').trim();
    const requestedWeight = (url.searchParams.get('weight') || '400').trim();
    const requestedItalicRaw = url.searchParams.get('italic');
    const requestedItalic = requestedItalicRaw === '1' || requestedItalicRaw === 'true';

    const result = await getFontTtf(family, requestedWeight, requestedItalic);

    if (result.status !== 200) {
      res.statusCode = result.status;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: result.error }));
      return;
    }

    res.statusCode = 200;
    res.setHeader('Content-Type', 'font/ttf');
    res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    res.end(Buffer.from(result.body));
  } catch (err) {
    console.error('Error serving TTF font:', err);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'Failed to load font binary.' }));
  }
}
