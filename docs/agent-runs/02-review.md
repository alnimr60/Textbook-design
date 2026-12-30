# Agent 2 — Review of agent 1 (rewritten with real test results)

Role: reviewer of agent 1.
Rewritten after real tests. Agent 1's first report was guesses. This review now checks agent 1's claims and agent 2's first review against what the app and real PDFs did. Test details are in `01-user-needs.md`.

## Overall assessment

Agent 1's first report had the right user types and test ideas, but no evidence. After real tests, the main risks it listed split into three groups:

- **Real defects found:** Arabic text missing from PDF, accessible PDF tags missing, code blocks not kept, DOCX bold lost, Word bullet loss and a false heading, the "CHAPTER 1" badge added on import into one-page templates.
- **Already fine:** page matching between preview and PDF, long tables, long documents, Undo, JSON backup, print bleed and crop marks.
- **Still untested:** book PDF/bookmarks, EPUB content, ATS parsing, screen readers, visual comparison by eye, phone download tap.

Agent 2's first review was right that agent 1's work was not evidence-based. It was also right to ask for parser-trap tests, DOCX import tests and output checks. Some of its own guesses turned out wrong (see below).

## Corrections to agent 2's first review

| First review claim | What the tests showed |
|---|---|
| "Pagination is not entirely unknown: the app has measured page breaks and `overflowPx`." | True and it held up. Tables and long text paginated with no overflow warning in every test. The 12-row, 6-column table repeated its header row on page 2. |
| "Hide-heading should rank lower unless a test finds a defect." | Correct. The toggle worked: 1 header → 0, title gone, still 1 page. The real problem is that imported text adds a "CHAPTER 1" badge by default, so the user has to find the toggle. |
| "Preview/export matching is a stated goal, not verified evidence." | Now verified for page count in 10 exports. Text matched too, except the missing Arabic line and the stray backtick from code fences. Visual pixel match was not checked. |
| "Arabic/RTL is a genuine untested gap." | Confirmed as a **real defect**: 0 Arabic characters in PDF text while the preview shows the full sentence. |
| "Code formatting is unknown; test it." | Tested: fenced code is not supported. `def mean(values):` became uppercase heading "DEF MEAN(VALUES)". Other code lines merged into paragraph text. A backtick leaked. |
| "Test DOCX import and Needs review." | Done. The import report showed 5 blocks, 0 images, "No warnings". Headings, bullets, numbering and table kept. Inline bold lost. |
| "Accessible PDF structure tree: test it." | Real defect. No tested PDF has `/StructTreeRoot`, `/MarkInfo` or `/Lang`. Staging has 0 `[data-block-id]` tags while preview has 14. `collectSheetTags` only looks for `[data-block-id]`. So the tag list is always empty and no tree is written. |
| "No external documentation was verified." | Still true. This run used app code and real files, not web sources. |

## Check of agent 1's user types and scenarios

- **Student:** Valid. Lab report with big table worked well.
- **Job seeker:** Valid. Templates fit one page. Long CV = 3 pages with no one-page helper. Side defect: importing text adds a chapter badge to CV/cover letter.
- **Teacher:** Valid. Long syllabus = 4 clean pages. Side defect: "Course Syllabus" title was lost on import.
- **Researcher:** Valid and now proven weak for Arabic and code.
- **Admin staff:** Speculative as a user type, but the Word/DOCX import path is real and mostly works.
- **Missing types (authors, editors, print-ready book makers):** Still valid to add. Book PDF and EPUB are untested.

Scenarios 1–8 all ran. Results are in the table in `01-user-needs.md` section (c). Scenario 5 split into three separate checks as agent 2 asked: code, references, Arabic. Only references passed.

## Real defects that need a fix

1. **Accessible PDF tags missing (high).** Cause is in code: staging blocks carry `data-block-type` but not `data-block-id`; `collectSheetTags` in `pdfExport.ts` needs `[data-block-id]`. Also the tag call is in a silent `try/catch`, so the failure is hidden. Small fix: read headings/paragraphs/tables by `data-block-type` in staging, or add `data-block-id` to the staging render branch. Then verify `/StructTreeRoot` and `/Lang` in the file.
2. **Arabic text missing from PDF (high).** The PDF text drawing drops Arabic glyphs. Needs RTL text support or a clear warning that the font cannot draw the script. Check other non-Latin scripts too.
3. **Code blocks not kept (medium).** Fenced code should become `code` blocks (the block type already exists in `types.ts`). A fence line must never leave a backtick behind, and code lines must not pass through heading detection.
4. **Import adds "CHAPTER 1" badge to one-page templates (medium).** After import into a template, `manualMetadata` resets and auto metadata adds a badge. For CV/Cover Letter, the badge is wrong. Keep the template's empty chapter number when the text is imported, or hide the badge for those templates.
5. **DOCX inline bold lost (medium).** The import report says headings/lists/tables. Bold runs are dropped from `plainText`. Add bold/italic as inline markup or hints.
6. **Word paste: bullet lost, false heading (medium).** The `· First point` line became a paragraph with a literal "·". "Second point" became Heading 2. Check the HTML-to-text list handling and heading confidence after a paste.
7. **Title dropped for a generic first heading (low/medium).** `# Course Syllabus` was skipped and the next line became the title.
8. **Image from Word paste keeps a `file:///` path (medium risk).** It makes a broken image block. Reject or flag local paths in the import review.

## What already works (no fix needed)

- Template loading, all five. Preview pages = staging pages = PDF pages.
- One-step Undo restores both text and theme.
- "Hide chapter heading" removes title, subtitle and badge, keeps 1 page for the cover letter.
- Large table: 12 rows × 6 columns, header repeats on page 2, no clipping, no overflow.
- Long text: 3-page CV, 4-page syllabus, all text present in order.
- DOCX: headings, bullets, numbered lists and tables come in with correct metadata.
- JSON backup round trip keeps chapters, text and config.
- Print bleed 3 mm and crop marks: BleedBox 612.28×858.90 pt, TrimBox 595.28×841.89 pt on A4.

## New ideas from the review

- Add a "Hide badge" or "Clean import" option for CV and cover letter templates. Simpler: do not auto-add CHAPTER 1 after an import.
- Add a one-page check: "This CV is 3 pages. Try 1 page?" with a small text-size or spacing step. Do not force it silently.
- In the import report, add warnings for: non-Latin text that the PDF font cannot draw, local `file:///` images, and fenced code found but not kept as a code block.
- Add a real code block render path (monospace, keep spaces and line breaks, no smart quotes inside code).
- Make the tag failure visible in dev logs. A silent catch made a broken README claim look fine.
- Phone: pin the most-used Design toggles near the top of the Page tab, or add a search box in Design.

## Still untested (do next)

1. PDF bookmarks and multi-chapter book PDF.
2. EPUB file content (open it and check text and images).
3. Visual check by eye or screenshot: template look, page breaks, bold fonts. Text checks alone do not prove the look.
4. ATS parsing: upload a CV PDF to a parser, check reading order.
5. Phone: tap PDF and download on the phone view; long Design panel scroll.
6. Other scripts: Chinese, Cyrillic, Hindi, emoji.
7. Print test on paper for margins and crop marks.
