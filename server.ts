import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { getFontsCss, getFontTtf } from './api/_fontProxy.ts';

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

// Pure Vector PDF TrueType (.ttf) Font Proxy & In-Memory Cache
// The shared logic lives in api/_fontProxy.ts so Vercel functions use the same code.
app.get('/api/fonts.css', async (_req, res) => {
  try {
    const css = await getFontsCss();
    res.setHeader('Content-Type', 'text/css; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.send(css);
  } catch {
    res.setHeader('Content-Type', 'text/css; charset=utf-8');
    return res.send('/* Google Fonts unavailable */');
  }
});

app.get('/api/font-ttf', async (req, res) => {
  try {
    const family = typeof req.query.family === 'string' ? req.query.family.trim() : '';
    const requestedWeight = typeof req.query.weight === 'string' ? req.query.weight.trim() : '400';
    const requestedItalic = req.query.italic === '1' || req.query.italic === 'true';

    const result = await getFontTtf(family, requestedWeight, requestedItalic);
    if (result.status !== 200) {
      return res.status(result.status).json({ error: result.error });
    }

    res.setHeader('Content-Type', 'font/ttf');
    res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    return res.send(Buffer.from(result.body));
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
