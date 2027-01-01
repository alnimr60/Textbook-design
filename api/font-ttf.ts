// Vercel serverless function: /api/font-ttf?family=...&weight=...&italic=...
// Serves TrueType font binaries for PDF export (same output as server.ts).
import type { IncomingMessage, ServerResponse } from 'node:http';
import { getFontTtf } from '../lib/fontProxy';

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
