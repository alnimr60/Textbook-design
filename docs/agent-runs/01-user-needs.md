# Agent 1 — User-needs and test report (rewritten with real test results)

Role: user-needs finder.
Rewritten after real tests on 30 Dec 2026. The first version held guesses only. This version records what I saw in the real app and in real PDF files.

## How the tests ran

- App: dev server at `http://127.0.0.1:5173/`, Chromium preview at 1440×900. Phone checks at 390×844.
- Templates: loaded from the **Templates** menu with real clicks.
- Custom text: imported with the app's own file input as `.txt` files (real import code).
- DOCX: made a real `.docx` with headings, bold text, two bullets, two numbered items and a 2×2 table. Imported it with the app's hidden file input.
- PDF export: called the same function as the **Export PDF** button (`downloadDirectPdf`) on the app's rendered staging sheet, with `download:false`. The blob was saved to a temp folder.
- PDF checks: `pdfjs-dist` read page count and text. `pdf-lib` read catalog keys and page boxes.
- Parser checks: ran the app's own `analyzeStructure` and `parseTextbookChapter` in the browser page.
- Unit checks: `npm run lint`, `npm test` and `npm run build` were not run again this round, because no app code changed.

## (a) User types and their jobs

These user types come from agent 1's first pass. I did not ask real users. The test results below show where each type hits a real limit.

| User type | Job they need to finish | What the tests show |
|---|---|---|
| Student | Turn a lab report or notes into a clean PDF. | Good. A 12-row, 6-column table fits in 2 pages. The header row repeats on page 2. No text is lost. |
| Job seeker | Make a one-page CV or cover letter. | CV and cover letter templates fit on one page. A longer CV grows to 3 pages. There is no "fit to one page" control. Hidden heading works for letters. |
| Teacher | Make a syllabus or handout to print. | Good. A 12-week syllabus with 5 long policy text blocks made 4 clean pages. A head-out "Office hours: ..." line becomes a callout box. |
| Researcher | Make a proposal with code, references or Arabic text. | **Broken for Arabic.** The Arabic sentence shows on screen but is missing from the PDF text. Code fences are not kept: a Python line became an uppercase heading and one backtick leaked into the PDF. |
| Admin staff | Import a Word file and export it fast. | Mostly good. Headings, lists and tables come in. Inline bold text is lost. A false heading guess can happen on a normal sentence. |
| Textbook author / editor | Build a multi-chapter book. | Not tested this round. Book PDF, bookmarks and EPUB were not checked. |

**Missing user types from the first pass:** textbook authors, editors, instructors who assemble chapters, and print-ready book makers. These fit the app's book, print and export features. They stay **untested** for now.

## (b) What tests found that annoys or blocks users

These are **observed results**, not complaints from the web. Web search was not part of this run.

1. **Arabic text does not reach the PDF.** The preview shows the full Arabic sentence. The PDF text layer has 0 Arabic characters. Only the Latin word "PDF" inside that sentence came out. A user with Arabic text gets an incomplete file.
2. **Accessible PDF tags are not written.** All 6 tested PDFs have no `/StructTreeRoot`, `/MarkInfo` or `/Lang`. Cause: the staging render has 0 `[data-block-id]` elements (the preview has 14), and `collectSheetTags` looks for `[data-block-id]`. So the structure tree stays empty and `addPdfStructureTags` returns early. The README says the export is accessible. It is not.
3. **Code blocks are not kept.** With ```` ```python ... ``` ```` around code:
   - `def mean(values):` became the uppercase heading "DEF MEAN(VALUES)".
   - Other code lines became plain paragraph text and lost their line breaks and indent.
   - One stray backtick appeared in the PDF text ("len(values) `").
4. **Import into a template adds a "CHAPTER 1" badge.** After a `.txt` import into CV, Lab Report, Syllabus or Proposal, the template's empty chapter number is replaced by an automatic badge "CHAPTER 1" (or "CHAPTER 5" from "Chapter 5: Energy"). A cover letter or CV then shows a chapter badge unless the user turns on **Hide chapter heading**.
5. **A general title can be dropped on import.** With the first line `# Course Syllabus`, the title became the next line ("CS 101 · Introduction to Computing · Fall 2026"). The first heading was lost from the page.
6. **DOCX inline bold text is lost.** The sample had a bold run "Bold word". The text came through, but the preview had 0 `<strong>` elements.
7. **Word-style paste loses list bullets and can invent a heading.** In a Word-HTML paste test, `· First point` stayed a paragraph with a literal "·" instead of a list. The plain line "Second point" became Heading 2. The `<b>` inside a paragraph was lost. Table and image came through. A Word image kept a `file:///C:/...` source, which the browser cannot load.
8. **No "fit to one page" control.** CV template = 1 page. A 10-role CV = 3 pages, with no warning or one-page helper.

## (c) Test scenarios with observed results

| # | Scenario | Result observed |
|---|---|---|
| T1 | **CV / Résumé template** from menu | Preview 1 sheet = staging 1 = PDF 1 page. 6,580 bytes. All text in order from title to skills. No overflow warning. |
| T2 | **Cover Letter template** | Preview 1 = PDF 1 page. 2,233 bytes. Title "Your Name", empty subtitle, address, date, hiring manager, 3 paragraphs, sign-off. |
| T3 | **Course Syllabus template** | Preview 2 = PDF 2 pages. 6,059 bytes. Table rows present. "Office hours: ..." became callout "OFFICE HOURS". Footer "Course Syllabus • Course syllabus 1/2". Week 1 heading keeps its first bullet on page 1; the second bullet flows to page 2. |
| T4 | **Lab Report template** | Preview 2 = PDF 2 pages. 4,267 bytes. Results table present. References render as [1] [2]. |
| T5 | **Project Proposal template** | Preview 2 = PDF 2 pages. 5,170 bytes. Timeline and Budget tables present. "Risk:" bullet stays a bullet, not a box. |
| S1 | **Lab report with a 12-row, 6-column table** | Preview 2 = staging 2 = PDF 2 pages. 5,502 bytes. Header row repeats on page 2. All 12 rows and long labels present. No overflow warning. A "CHAPTER 1" badge was added by the import. |
| S2 | **Long CV, 10 roles × 3 bullets (~30 lines)** | Preview 3 = staging 3 = PDF 3 pages. 6,652 bytes. All roles and bullets in correct order. No clipped text. No overflow warning. "CHAPTER 1" badge appeared after import. |
| S3 | **Cover letter, then Hide chapter heading** | Toggle changed config to `hideChapterHeading: true`. Preview header count 1 → 0. Preview 1 = PDF 1 page. 2,007 bytes. Title and subtitle gone; body starts with the address line. |
| S4 | **Syllabus with 12 weeks and 5 long policy text blocks** | Preview 4 = staging 4 = PDF 4 pages. 7,497 bytes. All 12 weeks and 5 policies present. No heading is left alone at a page bottom. No overflow warning. First heading "Course Syllabus" was lost; the title became the next line. |
| S5 | **Proposal with code, references and Arabic** | Preview 1 = PDF 1 page. 4,580 bytes. Arabic sentence present in preview, **0 Arabic characters in PDF text**. Code fences not kept (see b.3). References [1] fine. |
| S6 | **Word paste and DOCX import** | Paste: headings, table, image kept; bold lost; bullet lost; one false Heading 2. DOCX: import report showed 5 blocks, 0 images, no warnings. Heading gave CHAPTER 5 / title "Energy". Lists and table kept. Bold lost. PDF 1 page, 2,419 bytes, all text present. |
| S7 | **Phone at 390×844** | Page does not scroll sideways (scrollWidth = 390). The preview pane scrolls sideways because the A4 sheet is 794 px wide. Top bar has only PDF, Undo, Redo and the Outline menu. Bottom nav has Outline / Design / Add. Drawer has template chips; tapping Cover Letter loaded 1 page. Design > Page has "Hide chapter heading" but it is far down the panel (about y = 2193), so it needs a long scroll. **Not checked:** tapping the PDF button to download on the phone UI. |
| S8 | **Preview vs PDF parity** | For all 10 exports: preview sheets = staging sheets = PDF pages. Text order matched in all English files. No overflow warning in any case. **Not checked:** visual comparison by eye or screenshot overlay. |

## (d) Other checks from agent 2's list

- **Parser traps (module test):** `# My Title` → title metadata "My Title", badge CHAPTER 1, body text stays. Standalone first title line → same. Period-ending contact line stays a paragraph. `Date: ...` → callout "DATE". `Notes: ...` → callout "NOTES". `1. First Section` → ordered list, not a heading. `$$E = mc^2$$` → equation, text before and after. `**Note:** ...` → note callout. All as designed.
- **Undo:** Loaded Lab Report (springer-emerald, lab text) → loaded CV (monochrome-modern, CV text) → one click Undo. Title, first line and theme all came back to Lab Report. **Works.**
- **JSON backup round trip (module):** `bookToBackup` → `parseBookBackup` kept 2 chapters, same raw text and same config. **Works.**
- **Print house:** Export with crop marks and 3 mm bleed gave MediaBox and BleedBox 612.28×858.90 pt and TrimBox 595.28×841.89 pt (A4). **Works.**
- **Not tested:** PDF bookmarks, multi-chapter book PDF, EPUB content, ATS parsing beyond text extraction, screen reader use, font appearance by eye, print on paper.

## (e) Gaps and risks ranked by what the tests show

1. **High, real defect — Arabic/RTL text missing from PDF.** Preview and PDF differ for non-English text.
2. **High, real defect — Accessible PDF structure tags are never added.** README claim is false today.
3. **Medium, real defect — Code fences are not kept.** Code becomes headings/paragraphs, and a backtick leaks.
4. **Medium, real defect — Import into a one-page template adds "CHAPTER 1" badge.** Users must find Hide chapter heading.
5. **Medium, real defect — DOCX inline bold is lost.**
6. **Medium, real defect — Word paste loses bullet lists and can make a false heading.**
7. **Medium, UX gap — No one-page helper for long CVs.**
8. **Low/Medium — Title can be dropped on import ("Course Syllabus" case).**
9. **Open — Phone layout works by tests, but the Design panel is long and download from the phone UI was not checked.**
10. **Open — Book PDF, EPUB, bookmarks and visual fidelity are untested.**

## (f) Raw notes

- Save server: temp Node server on `127.0.0.1:5199`; PDF blobs posted to it; then `pdfjs-dist`/`pdf-lib` ran in Node.
- Template exports: `T1_cv.pdf`, `T2_cover.pdf`, `T3_syllabus.pdf`, `T4_lab.pdf`, `T5_proposal.pdf`.
- Scenario exports: `S1_table.pdf`, `S2_longcv.pdf`, `S3_cover_hidden.pdf`, `S4_syllabus_long.pdf`, `S5_arabic.pdf`, `S6_docx.pdf`, `S7_bleed.pdf`.
- All PDFs: A4 595×842 pt except `S7_bleed.pdf` (bleed box 612.28×858.90 pt).
- Temp test files were removed after the run.
