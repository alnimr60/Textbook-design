// Shared font proxy logic for the local Express server (server.ts) and the
// Vercel serverless functions (api/fonts.css.ts, api/font-ttf.ts).
// It fetches Google Fonts CSS for the preview and TrueType binaries for PDF export.

export const ALLOWED_TTF_FAMILIES = new Set([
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
let fontsCssCache: string | null = null;

const GOOGLE_FONTS_CSS_URL =
  'https://fonts.googleapis.com/css2?family=Cinzel:wght@500;700;900&family=Cormorant+Garamond:ital,wght@0,400;0,500;0,600;0,700;1,400;1,600&family=Crimson+Pro:ital,wght@0,400;0,600;0,700;1,400;1,600&family=EB+Garamond:ital,wght@0,400;0,500;0,600;0,700;1,400;1,600&family=Fira+Code:wght@400;500;600;700&family=Inter:wght@300;400;500;600;700&family=Libre+Baskerville:ital,wght@0,400;0,700;1,400&family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,500;0,6..72,600;0,700;1,6..72,400&family=Playfair+Display:ital,wght@0,400;0,500;0,600;0,700;1,400;1,500;1,600;1,700&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Space+Grotesk:wght@400;500;600;700&family=Space+Mono:ital,wght@0,400;0,700;1,400;1,700&family=Source+Serif+4:ital,opsz,wght@0,8..60,400;0,8..60,600;0,8..60,700;1,8..60,400&display=swap';

// Preview fallback fonts for Hindi, Chinese and emoji. Google Fonts rejects a URL with this
// many families, so this group is fetched with a second request.
const SCRIPT_FALLBACK_FONTS_CSS_URL =
  'https://fonts.googleapis.com/css2?family=Noto+Emoji:wght@400;700&family=Noto+Sans+Devanagari:wght@400;700&family=Noto+Sans+SC:wght@400;700&display=swap';

export async function getFontsCss(): Promise<string> {
  if (fontsCssCache) return fontsCssCache;
  try {
    const headers = {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
    };
    const chunks: string[] = [];
    for (const url of [GOOGLE_FONTS_CSS_URL, SCRIPT_FALLBACK_FONTS_CSS_URL]) {
      try {
        const resp = await fetch(url, { headers });
        if (resp.ok) chunks.push(await resp.text());
      } catch {
        // Try the next font group.
      }
    }
    if (chunks.length > 0) {
      fontsCssCache = chunks.join('\n');
    }
  } catch {
    // Return the fallback comment below.
  }
  return fontsCssCache || '/* Google Fonts unavailable */';
}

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

export type TtfResult =
  | { status: 200; body: Uint8Array }
  | { status: 400 | 404 | 502; error: string };

export async function getFontTtf(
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
