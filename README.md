# Textbook Chapter PDF Designer

Turn typed, pasted or Word-imported notes into a styled, paginated textbook PDF — no AI required.

- **No wording changes.** Plain text is never rewritten. Explicit Markdown and tags still work.
- **Automatic structure.** A local, deterministic analyzer detects headings, callouts, lists and tables. Every detected block has a small **Type** control in the preview so you can correct it in one click.
- **Rich input.** Paste from Word / Google Docs / web pages (headings and quotes are preserved as hidden structure hints) or import a `.docx` file directly. Lists stay readable plain text.
- **Full visual control.** Themes are starting points. The Styles drawer lets you adjust page size, orientation, margins, paper tone/background, colours, body and heading fonts, sizes, line height, alignment, block colours, running header/footer, page numbers and a text watermark (single or tiled).
- **Reusable presets.** Save your current look as a named preset in this browser's `localStorage`.
- **Vector PDF export.** Font embedding, page geometry (portrait/landscape), margins and watermark are carried from the exact same resolved style tokens used by the preview.

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Checks

```bash
npm run lint
npm test
npm run build
```
