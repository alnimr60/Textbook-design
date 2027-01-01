# PixelHint — Textbook Chapter PDF Designer

PixelHint turns a chapter text into a print-ready textbook chapter. You write
or paste the text; the app sets the pages, headings, boxes, tables and figures
with one theme. The page you see on screen is the page in the PDF.

## What it does

- **Write or import:** type in the page, paste from Word, or import `.docx`,
  `.md` and `.txt` files. Word import keeps headings, lists, tables and images.
  A **Needs review** list shows low-confidence blocks so you can fix them with
  one click.
- **Document templates:** start from a ready-made **CV / Résumé**, **Cover
  Letter**, **Course Syllabus**, **Lab Report** or **Project Proposal**. Each
  template loads sample text and a matching look in one step. Undo brings back
  your old text. Turn on **Hide chapter heading** in the Design panel to remove
  the chapter label, title and subtitle from a one-page document.
- **Structure detection:** numbered headings, common section names, boxes,
  tables, equations, MCQs, matching questions and flow charts become styled
  blocks. You can change any block type by hand.
- **Design:** 16 themes, page sizes (A4, Letter, Textbook, Crown Quarto, Trade
  Paperback), one or two columns, body and heading fonts, margins, paper tone,
  running header and footer, watermark, chapter opener, title page, closing
  page and automatic table of contents.
- **Book workspace:** one book holds many chapters. Add, rename, switch and
  delete chapters. **Export book PDF** joins all chapters into one file with a
  bookmark per chapter.
- **Backup:** **Save backup** writes the whole book (chapters and design) to a
  `.json` file. **Open backup** loads it again on any computer. Before a big
  change (new document, template, example, import, chapter delete, opening a
  backup) the app also keeps one **last copy** on the device in IndexedDB.
  **Restore last copy** in the Book panel brings it back.
- **Images:** **Add image** puts a local picture in the page. Large photos are
  downscaled. Set the alt text and caption in the Design panel. Select an image
  and click **Replace image** to swap the picture and keep the text. Image files
  are kept in a larger browser store (IndexedDB), so the book save stays small.
- **Move blocks:** drag the grip at the left of a block to a new place. Or
  right-click (long press on a phone) and choose **Move up** or **Move down**.
- **Save meter:** the Book panel shows how full the browser save is. When it is
  almost full, a warning offers **Save backup now**.
- **Find and replace:** search the chapter, jump through matches, replace one
  or all. The editor toolbar has Bold and Italic buttons (also Ctrl+B / Ctrl+I).
- **Maths:** write display math with `$$...$$` or `\[...\]` and inline math
  with `$...$` in a paragraph. LaTeX commands such as `\frac`, `\sqrt`,
  `\alpha`, `\sum`, `\sin` and `\vec` are drawn as math. The PDF keeps the LaTeX
  source as selectable text.
- **Page rules:** mirror margins on facing pages, start each chapter on a
  right-hand page with a blank page when needed, and Roman numerals on front
  matter.
- **Print house:** opt in to a 3 mm bleed area and crop marks. The PDF gets a
  trim box for the printer.
- **Accessible PDF:** the export writes a structure tree with document
  language, heading tags, paragraphs, lists, tables and figure alt text.
- **EPUB:** reflowable e-book export for e-readers.
- **Local first:** the book text is saved in the browser (`localStorage`) and
  image files in IndexedDB. No account and no server are needed.

## Run the app

```bash
npm install
npm run dev        # http://127.0.0.1:3000
npm run lint       # TypeScript check
npm test           # unit tests (vitest)
npm run build      # production build + server bundle
npm start          # serve the production build
npm run test:phone # phone browser tests (WebKit, iPhone 13 size, production build)
npm run test:live  # same phone checks against the live Vercel site (set LIVE_URL to change it)
npm run lighthouse:mobile # mobile Lighthouse check on the production build
npm run profile:phone # phone profile of load, preview scroll and large PDF export
```

## Project layout

- `src/App.tsx` — app state: book, chapters, import, export, tour.
- `src/components/` — top bar, outline and book panel, design panel,
  textbook renderer, inline editors, import report, find and replace, tour.
- `src/utils/textbookParser.ts` — turns plain text into styled blocks.
- `src/utils/structureAnalyzer.ts` — guesses headings in the editor text.
- `src/utils/paginator.ts` — measured page breaks, split rules, blank recto
  pages and page labels.
- `src/utils/pdfExport.ts` — vector PDF engine: fonts, text, images, links,
  bookmarks, structure tags, print marks.
- `src/utils/bookPdf.ts` — merges chapter PDFs into one book.
- `src/utils/imageStore.ts` — keeps image data in IndexedDB, size limits.
- `src/utils/blockOrder.ts` — block order for drag and move actions.
- `src/utils/epubExport.ts` — EPUB export.
- `src/utils/documentTemplates.ts` — starter text and looks for the CV, cover
  letter, syllabus, lab report and proposal templates.
- `api/` — Vercel functions for the font proxy; `api/_fontProxy.ts` is the
  shared code used by `server.ts` and the functions (preview font CSS and PDF
  TrueType files).
- `docs/next-features-plan.md` — feature plan and checks.
- `docs/iphone-checks.md` — real iPhone checklist and result table.

## Export notes

- **PDF** copies the pages from the screen layout. Preview and export match.
  A progress panel shows the current page and has a **Cancel export** button.
  The export stops at the next step. The last save step of a large file can
  still take a few seconds.
- **Book PDF** exports each chapter and joins the parts. Bookmarks are added
  for the book and for every heading.
- **Crop marks and bleed** sit outside the trim size. Turn the option off for
  screen-only PDFs.
- **Backup files** are plain JSON and hold the image data too. Keep them with
  your manuscript copies.
