# Next features — plan

Ranked by value. Each item lists what it makes possible, the files it
touches, and the check that proves it works.

## 1. Multi-chapter whole-book workspace

Goal: one book holds many chapters. The left sidebar lists the chapters.
The user can switch, add, rename and delete chapters. The whole book
exports as one PDF.

- `src/utils/bookStorage.ts` (new): book state (`name`, `chapters`,
  `activeChapterId`), load/save in `localStorage`, and one-time migration
  from the old single-chapter key.
- `src/hooks/useHistory.ts`: add `reset()` so a chapter switch clears undo.
- `src/components/BookPanel.tsx` (new): chapter list, add/rename/delete,
  book name field, export book PDF, backup buttons.
- `src/components/OutlinePanel.tsx`: add a `top` slot for the book panel.
- `src/App.tsx`: keep chapter edits in the active chapter, write them back
  into the book, switch chapters, run the whole-book PDF export.
- `src/utils/bookPdf.ts` (new): merge chapter PDFs with `pdf-lib` and add
  one bookmark per chapter.
- `src/utils/pdfExport.ts`: optional `download: false` flag, so the same
  vector engine can build chapter parts without saving each one.
- Check: new tests for book storage and PDF merge; lint, tests, build.
  Run the app in a browser and export a two-chapter book.

## 2. Named projects and a project backup file

Goal: the book has a name. One click saves the whole book (chapters and
design) to a `.json` file. One click opens that file again on any computer.

- `bookStorage.ts`: `bookToBackup()`, `parseBookBackup()` with validation.
- `BookPanel.tsx`: book name field, "Save backup" and "Open backup" buttons.
- `App.tsx`: hidden file input for the backup file, apply the loaded book.
- Check: round-trip test (save then open gives the same book); browser test
  of save and open.

## 3. Better Word import and a review list

Goal: Word files with images, footnotes and numbering keep more structure.
After import, a list shows every low-confidence block so the user can fix
it with one click.

- `richTextImport.ts`: read images and numbered lists from `.docx`.
- `ImportReportModal.tsx`: turn the report into a “needs review” list with
  jump-to-block and type picker for each item.
- Check: tests with `test-docs/` files; import a real `.docx` in the browser.

## 4. Accessible (tagged) PDF

Goal: screen readers can read the exported PDF. Add title, language,
heading tags and alt text in the PDF structure tree.

- `pdfExport.ts`: write a structure tree (headings, paragraphs, figures)
  and set document language.
- Check: `pdf-lib` can load the file; structure tags found in a text dump.

## 5. Local image insert with alt text

Goal: the user picks an image from their computer, adds alt text and a
caption, and the image appears in the page and the PDF.

- `App.tsx`: file picker, downscale with canvas, add an `image` block.
- `DesignPanel.tsx` / selected block card: edit alt text and caption.
- Check: tests for downscale limits; browser test; image in the PDF.

## 6. Find and replace plus text format tools

Goal: find text in the chapter, replace it, and make words bold or italic
from a small toolbar.

- Search bar in `TopBar.tsx`, match list, replace one or all.
- Check: unit tests for the replace function; browser test.

## 7. LaTeX input and export

Goal: type `$...$` and `$$...$$` for maths and export selectable LaTeX.

- `mathNotation.ts`: add LaTeX to the math parser.
- `pdfExport.ts` / `epubExport.ts`: keep TeX source for export.
- Check: parser tests, one export test.

## 8. Book page rules: recto starts and Roman numerals

Goal: each chapter starts on a right-hand page, and front matter uses
Roman numerals.

- `paginator.ts`: add blank-page insertion and a page-number style.
- `DesignPanel.tsx`: switches for both rules.
- Check: paginator tests; preview and PDF both show the blank page.

## 9. Print-house options

Goal: export a print PDF with crop marks, bleed and RGB→CMYK-safe colours.

- `pdfExport.ts`: bleed box, crop marks, page trim marks.
- Check: export test reads back the media box.

## 10. README refresh and guided tour

Goal: the README describes the current app. A short tour explains the main
areas on first run.

- `README.md`: new feature list, screenshots, export notes.
- `App.tsx`: a small, dismissible tour card.
- Check: read the file; browser test of the tour.
