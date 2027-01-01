// Vercel serverless function: /api/fonts.css
// Serves the Google Fonts stylesheet for the preview (same output as server.ts).
// Self-contained so the Vercel bundle needs no other local files.
import type { IncomingMessage, ServerResponse } from 'node:http';

const GOOGLE_FONTS_CSS_URL =
  'https://fonts.googleapis.com/css2?family=Cinzel:wght@500;700;900&family=Cormorant+Garamond:ital,wght@0,400;0,500;0,600;0,700;1,400;1,600&family=Crimson+Pro:ital,wght@0,400;0,600;0,700;1,400;1,600&family=EB+Garamond:ital,wght@0,400;0,500;0,600;0,700;1,400;1,600&family=Fira+Code:wght@400;500;600;700&family=Inter:wght@300;400;500;600;700&family=Libre+Baskerville:ital,wght@0,400;0,700;1,400&family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,500;0,6..72,600;0,700;1,6..72,400&family=Playfair+Display:ital,wght@0,400;0,500;0,600;0,700;1,400;1,500;1,600;1,700&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Space+Grotesk:wght@400;500;600;700&family=Space+Mono:ital,wght@0,400;0,700;1,400;1,700&family=Source+Serif+4:ital,opsz,wght@0,8..60,400;0,8..60,600;0,8..60,700;1,8..60,400&display=swap';

// Preview fallback fonts for Hindi, Chinese and emoji. Google Fonts rejects a URL with this
// many families, so this group is fetched with a second request.
const SCRIPT_FALLBACK_FONTS_CSS_URL =
  'https://fonts.googleapis.com/css2?family=Noto+Emoji:wght@400;700&family=Noto+Sans+Devanagari:wght@400;700&family=Noto+Sans+SC:wght@400;700&display=swap';

let fontsCssCache: string | null = null;

async function getFontsCss(): Promise<string> {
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

export default async function handler(_req: IncomingMessage, res: ServerResponse): Promise<void> {
  let css = '/* Google Fonts unavailable */';
  try {
    css = await getFontsCss();
  } catch {
    // Use the fallback comment.
  }
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/css; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.end(css);
}
