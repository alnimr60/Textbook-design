import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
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
  'Noto Sans Arabic',
  'Noto Sans Devanagari',
  'Noto Emoji',
  'Noto Sans SC',
  'Noto Sans Math',
  'Noto Sans Symbols 2'
]);

const ttfFontCache = new Map<string, Buffer>();
const ttfUrlIndexCache = new Map<string, Map<string, string>>();
let fontsCssCache: string | null = null;

const GOOGLE_FONTS_CSS_URL =
  'https://fonts.googleapis.com/css2?family=Cinzel:wght@500;700;900&family=Cormorant+Garamond:ital,wght@0,400;0,500;0,600;0,700;1,400;1,600&family=Crimson+Pro:ital,wght@0,400;0,600;0,700;1,400;1,600&family=EB+Garamond:ital,wght@0,400;0,500;0,600;0,700;1,400;1,600&family=Fira+Code:wght@400;500;600;700&family=Inter:wght@300;400;500;600;700&family=Libre+Baskerville:ital,wght@0,400;0,700;1,400&family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,500;0,6..72,600;0,700;1,6..72,400&family=Playfair+Display:ital,wght@0,400;0,500;0,600;0,700;1,400;1,500;1,600;1,700&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Space+Grotesk:wght@400;500;600;700&family=Space+Mono:ital,wght@0,400;0,700;1,400;1,700&family=Source+Serif+4:ital,opsz,wght@0,8..60,400;0,8..60,600;0,8..60,700;1,8..60,400&display=swap';

// Preview fallback fonts for Hindi, Chinese and emoji. Google Fonts rejects a URL with this
// many families, so this group is fetched with a second request.
const SCRIPT_FALLBACK_FONTS_CSS_URL =
  'https://fonts.googleapis.com/css2?family=Noto+Emoji:wght@400;700&family=Noto+Sans+Devanagari:wght@400;700&family=Noto+Sans+SC:wght@400;700&display=swap';

app.get('/api/fonts.css', async (_req, res) => {
  try {
    if (!fontsCssCache) {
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
    }
    res.setHeader('Content-Type', 'text/css; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.send(fontsCssCache || '/* Google Fonts unavailable */');
  } catch {
    res.setHeader('Content-Type', 'text/css; charset=utf-8');
    return res.send('/* Google Fonts unavailable */');
  }
});

// Google Fonts needs one fetch per family; large families such as Noto Sans SC take a moment.
async function getGoogleFontVariantUrls(family: string): Promise<Map<string, string>> {
  const cached = ttfUrlIndexCache.get(family);
  if (cached) return cached;

  const encoded = encodeURIComponent(family);
  const headers = { 'User-Agent': 'Java/1.8.0_291' };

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
        const text = await resp.text();
        if (text.includes('.ttf')) {
          css = text;
          break;
        }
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
      const weight = weightMatch?.[1] || '400';
      variants.set(`${st}:${weight}`, srcMatch[1]);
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
  } catch (err) {
    console.error('Error serving TTF font:', err);
    return res.status(500).json({ error: 'Failed to load font binary.' });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

app.listen(PORT, '0.0.0.0', () => {
    console.log(`Textbook PDF Designer running on http://localhost:${PORT}`);
  });
}

startServer();
