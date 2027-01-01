// Vercel serverless function: /api/fonts.css
// Serves the Google Fonts stylesheet for the preview (same output as server.ts).
import type { IncomingMessage, ServerResponse } from 'node:http';
import { getFontsCss } from '../lib/fontProxy';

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
