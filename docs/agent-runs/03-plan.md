# Agent 3 — Next-work plan (rewritten with real test results)

Role: planner after agent 1 (needs and tests) and agent 2 (review).
Rewritten after real tests. The earlier plan said "verify first". Now some risks are proven defects. The plan starts with those fixes. Results are in `01-user-needs.md` and `02-review.md`.

## 1. Goal and scope

**Goal:** fix the defects found in real tests, then finish the tests that did not run yet. Keep the current layout engine and export engine. Do not build new features until these defects are closed.

**In scope:** Arabic/non-Latin text in PDF, accessible PDF tags, code blocks on import and render, import metadata on one-page templates, DOCX inline bold, Word paste list/false heading, generic title on import, local image paths. Then re-test and cover with unit tests.

**Out of scope for now:** a new editor, accounts, server, book workflow changes, a big UI redesign, and a one-page auto-fit for CV (offer it only after the defects are fixed).

**Already proven fine (protect with tests, do not rework):** preview = PDF page count on 10 exports, table pagination, long text pagination, Hide chapter heading, Undo, JSON backup, print bleed and crop marks.

## 2. Prioritized backlog

### A. Fixes, in order

| # | Item | Why / user need | Size |
|---|---|---|---|
| 1 | **Accessible PDF tags missing.** Tested PDFs have no `/StructTreeRoot`, `/MarkInfo`, `/Lang`. Staging has 0 `[data-block-id]`, preview has 14. `collectSheetTags` needs `[data-block-id]`. | README promises accessible PDF. Screen readers get nothing. | Small |
| 2 | **Arabic text missing from PDF.** Preview shows Arabic, PDF text has 0 Arabic chars. Add RTL/shaping support, or at minimum warn the user and do not silently drop the line. | Researchers and any non-English user get incomplete files. | Medium–Large |
| 3 | **Code fences not kept.** `def mean(values):` became heading "DEF MEAN(VALUES)"; other code merged into paragraph; a backtick leaked. `code` block type exists but the parser never makes one. | Students, teachers and researchers paste code. | Medium |
| 4 | **Import adds "CHAPTER 1" badge to one-page templates.** Keep empty `chapterNumber` on import into CV/Cover Letter, or hide the badge for those templates. | CV and letters must not show a chapter badge. | Small |
| 5 | **DOCX inline bold lost.** Keep bold/italic runs or add hints. | Word users lose emphasis. | Medium |
| 6 | **Word paste: bullet lost, false Heading 2.** `· First point` stayed a paragraph; "Second point" became a heading. | Word users get wrong structure. | Medium |
| 7 | **Generic first title dropped on import** (`# Course Syllabus`). Check why the title moved to the next line. | Syllabus users get the wrong title. | Small |
| 8 | **Local `file:///` image path from Word paste.** Flag or drop it in the import report. | Broken image blocks. | Small |

### B. Then test and lock

| Item | Why | Size |
|---|---|---|
| Re-run the 8 scenario scripts from `01-user-needs.md` and record new results. | Prove each fix in the real app and PDF. | Medium |
| Add unit tests for: tag collection from staging HTML, code-fence parse, import metadata on template, DOCX bold, Word paste list, generic title. | Stop regressions. Current suite has only 4 template tests. | Medium |
| Check other scripts: Chinese, Cyrillic, Hindi, emoji. | Arabic may not be the only script that fails. | Small–Medium |

### C. Small wins after fixes

| Item | Why | Size |
|---|---|---|
| One-page hint for long CVs: "This CV is 3 pages. Try 1 page?" with a small size/spacing step. | Job seekers want a one-page CV, but 3 pages were fine and no helper exists. | Small–Medium |
| Import report warnings: non-Latin text, `file:///` images, code fences not kept. | Users see problems before export. | Small |
| Pin key Design toggles (Hide chapter heading) near the top on phones. | On 390×844 the toggle sat at about y = 2193. | Small |

### D. Nice-to-have ideas (only after A–C)

- Clean-import option for one-page templates.
- Real code block style (monospace, keep spaces and line breaks, no smart quotes).
- Show tag/export errors in console instead of silent catch.
- Extend tests to book PDF bookmarks, EPUB content and ATS text order.

## 3. Steps, owners, checks

Run from the project root: `npm run lint`, `npm test`, `npm run build`. For PDF changes always export a real PDF and check it (pdf.js text + pdf-lib catalog/boxes). Do not trust preview alone. Template work is still uncommitted in the working tree; do not lose it.

### Phase 1 — Fix the two high defects

1. **Accessible PDF structure tags.** Owner: Developer.
   - Area: `src/utils/pdfExport.ts` (`collectSheetTags`, tag `try/catch`), `src/components/TextbookRenderer.tsx` (staging branch).
   - Action: let tag collection find blocks in staging (for example add `data-block-id` in the staging path, or collect by `data-block-type`). Log tag errors in dev.
   - Check: export CV; `pdf-lib` shows `StructTreeRoot = true`, `MarkInfo`, `Lang = en-US`; tags include H1/H2/P/Table. Unit test `collectSheetTags` on a sheet sample. `npm test`, lint, build.
   - Done when: exported template PDF has the tree and language, and the silent failure is gone.

2. **Arabic/non-Latin text in PDF.** Owner: Developer, with Tester.
   - Area: `src/utils/pdfExport.ts` (`drawVectorTextLayer`, font manager), maybe `src/utils/styleTokens.ts` for font choice.
   - Action: find why Arabic glyphs are dropped (font lacks glyphs or shaping). Add an Arabic-capable font or fallback, or detect unsupported script and show a clear warning in the export UI.
   - Check: export the S5 proposal text; PDF text has the Arabic characters; preview and PDF both show the line. If full support is too large, ship the warning first and say so.
   - Done when: the Arabic sentence is in the PDF, or the app clearly tells the user it cannot draw it. `npm test`, lint, build.

### Phase 2 — Import and code fixes

3. **Fenced code blocks.** Owner: Developer.
   - Area: `src/utils/textbookParser.ts`, `src/utils/structureAnalyzer.ts`, `src/components/TextbookRenderer.tsx` (`code` block render).
   - Action: parse fences into `code` blocks. Skip structure detection inside fences. Drop fence lines fully. Keep spaces and line breaks. No smart quotes inside code.
   - Check: S5 code sample becomes one code block with `def mean(values):` lowercase; no backtick in PDF. Unit test. `npm test`, lint, build.

4. **Import metadata for one-page templates.** Owner: Developer.
   - Area: `src/App.tsx` (`handleFilePicked` / `applyNewDocument`), `src/utils/chapterStorage.ts` or template flags.
   - Action: keep the template's empty chapter number when a file is imported into a CV/Cover Letter, or set `hideChapterHeading` for those imports. User can still turn the badge back on.
   - Check: import long CV txt into CV template; preview and PDF show no "CHAPTER 1". Unit test. `npm test`, lint, build.

5. **DOCX inline bold and italic.** Owner: Developer.
   - Area: `src/utils/richTextImport.ts` (`convertDocxFileToRichText`, `htmlToPlainTextAndHints`).
   - Action: convert `strong`/`em` (or docx bold/italic runs) to inline markers that the parser keeps.
   - Check: import the sample DOCX; preview has `<strong>Bold word</strong>`; PDF text includes it. Unit test. `npm test`, lint, build.

6. **Word paste bullets and false heading.** Owner: Developer.
   - Area: `src/utils/richTextImport.ts`, `src/utils/structureAnalyzer.ts`.
   - Action: turn Word list paragraphs into list hints or `-` lines. Do not treat a bare sentence after a list as a heading unless it meets the heading rules (confidence).
   - Check: paste the sample Word HTML; "First point" is a bullet list, "Second point" is a paragraph. Add paste test. `npm test`, lint, build.

7. **Generic first title and `file:///` images.** Owner: Developer.
   - Area: `src/utils/smartTitleExtractor.ts`, `src/utils/richTextImport.ts`, `src/utils/importReport.ts`.
   - Action: do not skip a first heading just because it is a common label like "Course Syllabus". Flag local image paths in the import report.
   - Check: import `# Course Syllabus` text; title stays "Course Syllabus". Import Word HTML with `file:///` image; report shows a warning. `npm test`, lint, build.

### Phase 3 — Re-test and cover

8. **Re-run all scenario scripts.** Owner: Tester.
   - Re-run T1–T5 and S1–S8 from `01-user-needs.md`, plus parser traps, Undo, backup and bleed. Record new results in a new dated section.
   - Done when: every defect above has a before/after result, and the fixed items pass in preview and PDF.

9. **Add tests for the other scripts.** Owner: Tester + Developer.
   - Test Chinese, Cyrillic, Hindi and emoji in preview and PDF. Report any new drop.
   - Done when: each script has a pass/fail line and either a fix or a clear warning.

### Phase 4 — Small wins and open tests

10. **One-page CV hint.** Owner: Designer + Developer.
    - Area: `src/components/TextbookRenderer.tsx` or `src/components/DesignPanel.tsx` (a notice), `src/utils/paginator.ts` (page count already known).
    - Check: long CV shows 3 pages and the hint; a click can reduce to 1 page without losing text. `npm test`, lint, build.

11. **Finish untested items.** Owner: Tester.
    - Book PDF bookmarks, EPUB content, ATS text order, visual screenshot check of templates, phone PDF download tap, print on paper.
    - Done when: each has a recorded pass/fail and a real file or screenshot.

## 4. Risks and unknowns

- **Arabic fix may be large.** Shaping and RTL text in a vector PDF engine is not a small patch. If it grows, ship the warning first and plan the full fix separately.
- **Font choice affects all themes.** A fallback font can change the look of templates. Check visually before and after.
- **Structure tags touch PDF internals.** A wrong content-stream mark can break PDF viewers. Test the file in 2 viewers.
- **The template changes are uncommitted.** Check `git status` first and keep them.
- **Tests still need real files.** Unit tests alone did not catch the tag bug.
- **No external user research.** User types are reasoned, not surveyed.

## 5. Do this first

1. Fix accessible tags: make `collectSheetTags` see staging blocks; confirm `/StructTreeRoot`, `/MarkInfo`, `/Lang` in a real export.
2. Fix or warn on Arabic text in PDF; confirm Arabic characters are in the exported file.
3. Make fenced code become a `code` block; confirm no heading and no backtick in the PDF.
4. Stop the "CHAPTER 1" badge after import into CV and Cover Letter templates.
5. Add unit tests for tags, code fences and import metadata; run `npm run lint`, `npm test`, `npm run build`.

## 6. Applied fixes (this pass)

- **Accessible tags:** staging blocks now carry `data-block-id` and `data-block-type` through a layout-free wrapper. `collectSheetTags` reads them. Tag errors log a warning instead of failing silently. Unit test covers H1, P and Figure tags.
- **Arabic text:** added `Noto Sans Arabic` to the server font allow list and to the PDF fallback fonts. Checked that the font includes all Arabic letters and that `pdf-lib` encodes the sentence `مرحبا بالعالم PDF`.
- **Code blocks:** fenced code now becomes one `code` block with spaces and line breaks. No heading detection runs inside it. Added a monospace renderer and a height estimate.
- **Import badge:** a template with an empty chapter number keeps it hidden after file import or paste.
- **DOCX bold and italic:** rich HTML import keeps `**bold**` and `*italic*` markers for headings, paragraphs, lists, tables and quotes.
- **Word lists:** Word list paragraphs become `-` list lines. A line like "Second point" after a list no longer becomes a heading.
- **Generic title:** `# Course Syllabus` stays the chapter title; a keyword such as COURSE only acts as a badge when a number follows.
- **Local image path:** `file:///` images stay flagged in the import report; covered by a test.
- **Checks:** `npm run lint`, `npm test` (30 files, 176 tests) and `npm run build` pass.
- **Checked in the running app and real PDF (built server at port 3100):**
  - Imported a test file into the CV template: title stayed "Course Syllabus", no "CHAPTER 1" badge, 7 staged blocks, bold and italic in the preview, code text kept as one block with a monospace font.
  - Export gave 1 page, 2,255,416 bytes. The catalog has `/StructTreeRoot`, `/MarkInfo` and `/Lang` (`en-US`). The structure tree has 7 tags: H2, H2, L, H2, P, H2, P.
  - The PDF embeds `NotoSansArabic-Regular` with 265 Arabic map entries and draws the Arabic sentence with 6 text runs near the end of the page.
  - Code is drawn with `FiraCode-Regular` in two lines; the extracted text has `def`, `mean(values):`, `return`, `sum(values)`, `/`, `len(values)` and no backtick.
  - Bold and italic text are present in the preview DOM (`strong` and `em`).
  - Note: the old port 5173 preview is a plain Vite server without `/api/font-ttf`; it returns HTML for fonts, so PDFs there fall back to built-in fonts and lose Arabic. Use `npm run dev` (port 3000) or the built server to test fonts.
  - The visible look on screen was not fully checked because the test tab was hidden; the page structure and styles were checked through the DOM and the exported PDF.

## 7. Arabic copy and search fix (follow-up)

- **Cause found:** in the real exported PDF, Arabic joined-letter glyphs had no Unicode entry (copy gave `Ļ`, `\x13` or `(cid:315)`). Word order in the file was reading order (right to left) while viewers expect visual (left to right) order with a Unicode map. Words also had no space glyphs, so copied words ran together.
- **Fix:**
  - Keep Arabic letter joining but turn off `ccmp`. Letters are then one glyph each with a real Unicode value, not a base shape plus extra dot marks.
  - Add the extra ligature glyphs (for example lam-alef forms) to the font's Unicode map and width table.
  - Map joined and isolated Arabic shapes to plain base letters, so search and copy match normal text.
  - Draw each right-to-left line in visual left-to-right order, as other PDF writers do, and add a space glyph after each word.
  - Fit each Arabic word to its text box with horizontal scaling. Noto Sans Arabic is wider than the browser fallback font, so words overlapped before this.
- **Checked in the running app and real PDF (built server at port 3100):**
  - Text copied by `pypdf`: `مرحبا بالعالم هذا نص عربي مع PDF.` (right words, letters and spaces).
  - Text from `pdfium`: `.PDF مرحبا بالعالم هذا نص عربي مع`. Search for `مرحبا`, `بالعالم`, `هذا`, `نص`, `عربي`, `مع`, `نص عربي` and `PDF` all found a match.
  - `pdfminer` sorts text by page position, so it still gives visual order for right-to-left lines (the same as Chrome-made PDFs).
  - Rendered page image checked: Arabic line is joined, not overlapping, and sits on one line with `PDF.`.
  - `npm run lint`, `npm test` (30 files, 176 tests) and `npm run build` pass.

## 8. Chinese, Cyrillic, Hindi and emoji (follow-up)

- **Tested before the fix:** the preview showed Chinese, Cyrillic, Hindi and emoji through system fonts. The PDF export dropped Chinese, Hindi and most emoji because no embedded font had those glyphs. It did not warn the user.
- **Fix:**
  - Added `Noto Sans SC` (Chinese), `Noto Sans Devanagari` (Hindi) and `Noto Emoji` (monochrome emoji) to the server font allow list and to the PDF fallback fonts.
  - Added the same families to the preview font stacks and `/api/fonts.css`, so the preview has web fallback fonts before the system fallback.
  - Loaded `regenerator-runtime` before `@pdf-lib/fontkit`. Devanagari shaping in fontkit needs it.
  - Emoji font uses ligature features, so flags and joined family emoji stay one glyph. Joiners and variation selectors stay with the emoji font.
  - Registered shaped glyphs for all scripts, so Hindi conjunct glyphs keep their Unicode map entries.
  - Wrapped Hindi segments with PDF `ActualText`, so viewers copy and search the typed spelling, not the visual glyph order.
  - Map CJK radicals/compatibility code points to normal Chinese characters, so copy and search use the normal hanzi (for example `文`, not the radical `⽂`).
  - Dropped characters and unsupported watermark characters are collected. `downloadDirectPdf` returns `warnings`; the PDF Ready dialog shows an amber box: "Some text is missing from this PDF" with the missing characters and code points. Book export joins the warnings of all chapters.
- **Checked in the running app and a real PDF (built server at port 3100):**
  - Preview: Chinese, Cyrillic, Hindi and emoji (in colour) show in the page; the unsupported character shows as a missing-glyph box. `Noto Sans SC`, `Noto Sans Devanagari` and `Noto Emoji` web fonts load.
  - Export: one page, about 9.1 MB. The page embeds `NotoSansSC-Regular`, `NotoSansDevanagari-Regular` and `NotoEmoji-Regular`. The rendered page image shows all four scripts, monochrome emoji, a joined family emoji and a flag.
  - `pdfium`: Chinese, Cyrillic, Hindi and emoji extract correctly; search finds `你好世界`, `中文测试`, `Привет`, `Кириллица`, `नमस्ते`, `हिंदी`, `दुनिया`, `😀`, `🚀`, `❤`, the family emoji and the flag. Hindi `ActualText` gives logical order.
  - `pypdf`: Chinese and Cyrillic copy/search match the typed text. It ignores `ActualText`, so Hindi comes out in visual glyph order (same limit as many PDF libraries).
  - Warning check: the test line with `𐐷` (U+10437, no font has it) was left out of the PDF and the PDF Ready dialog listed `𐐷 (U+10437)`. The four tested scripts were not in the warning list.
  - Not handled: emoji are black outline (no colour) in the vector PDF; the variation selector U+FE0F is not stored, so `❤️` copies as `❤`. The large Noto Sans SC file makes PDFs with Chinese about 9 MB bigger.
  - `npm run lint`, `npm test` (30 files, 176 tests) and `npm run build` pass.

## 9. PDF file size (follow-up)

- **Cause found:** a one-page PDF was about 2 MB because every embedded TrueType font was stored in full (`subset: false`). The embedded fonts are Inter, Newsreader, EB Garamond, Fira Code and Cinzel, and each full file is 100 KB to 400 KB. Fallback fonts for Arabic, Hindi, Chinese and emoji are also embedded in full when they are used.
- **Fix:**
  - Latin fonts (Inter, Newsreader, EB Garamond, Fira Code, Cinzel and the other theme fonts) are now embedded with `subset: true`. Only the glyphs used on the page are stored. A 6-page sample chapter dropped from about 1.2 MB to about 69 KB.
  - Complex-script fallback fonts (Noto Sans Arabic, Devanagari, SC, Emoji, Math, Symbols) stay embedded in full with `subset: false`, because their copy and search overrides need the full glyph set. They are only loaded when the page actually uses that script, so an English page does not pay for them.
  - The copy and search overrides are applied only to the full-embedded complex fonts. Latin fonts use pdf-lib's default ToUnicode map, which is correct for subset fonts.
- **Checked in the running app and a real PDF (built server at port 3000):**
  - 6-page sample chapter: about 69 KB, down from about 1.2 MB.
  - `pdftotext` on the new file gives readable English text in the right order.
  - Complex-script behaviour from the earlier sections is unchanged, because those fonts are still embedded in full with their overrides.
  - `npm run lint`, `npm test` (30 files, 176 tests) and `npm run build` pass.
