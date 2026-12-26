# New UI spec — one page you edit directly

Status: agreed direction. This file is the short reference for the rebuild.

## Promise

The page on screen is the document. You type and paste on that page. The page
already looks like the final PDF. One design panel controls everything and stays
open. Phone and computer are equal targets, built and checked together.

## Screen

### Computer (≥ 1024px)

```
┌──────────────────────────────────────────────────────────────┐
│ PixelHint   Untitled chapter      ↶ ↷   Examples  Import  PDF │
├──────────┬───────────────────────────────────┬───────────────┤
│ OUTLINE  │                                   │ DESIGN        │
│          │          the page                 │ Theme Page    │
│ headings │      (click text to edit)         │ Text Headings │
│          │                                   │ Boxes Header  │
├──────────┴───────────────────────────────────┴───────────────┤
│ 7 pages · Fit width · − 100% +                              │
└──────────────────────────────────────────────────────────────┘
```

- **Top bar:** brand, chapter name, undo, redo, Examples, Import, Export PDF.
- **Outline:** headings only. Click one to scroll to it. Can be hidden.
- **Page:** the real styled page. Click a block's text to edit it in place.
- **Design panel:** always visible. Tabs: Theme, Page, Text, Headings, Boxes,
  Header. No Done button, no styling pop-up.

### Phone (< 1024px)

```
┌──────────────────────┐
│ ☰  Untitled     PDF  │
├──────────────────────┤
│                      │
│      the page        │
│                      │
├──────────────────────┤
│ Outline  Design  +   │
└──────────────────────┘
```

- The page fills the width. The outline slides in from the left.
- Design slides up from the bottom, covers at most ~70% of the screen, and
  leaves the top of the page visible while changes apply.
- Every feature reachable on a computer is reachable on a phone.
- Typing on a phone zooms the page to 100% so text is readable. Closing the
  editor returns to fit-width if that is how the user was viewing it.
- No hover is required. Every block has a tap target for its type.

## Editing on the page

- **Click/tap a block's text** → it becomes an in-place editor at the same spot.
  Leaving the editor (tap outside, Done, or blur) saves the block.
- **Click/tap the block's type tag** → opens the type menu
  (Paragraph, Heading 1–3, Quote, Note, Definition, Key takeaway, Example,
  Case study, Warning, Theorem, Summary, So what?).
- The type tag is quiet until hovered or selected, and always available on touch.
- Free text edit support: paragraphs, headings, quotes, callouts, lists,
  tables, multiple-choice questions, and chapter title/number.
- Other block types keep their words and can still be re-typed or selected.
- Edits are block fields, not a rewrite of the source. A block's words change
  only where the user changed them. Typing/changing type/import can be undone.
- A block's edit survives style changes, zoom, and type changes.
- Pages re-flow after a block edit is committed. The measurement pass uses
  unscaled heights, so the preview and export use the same page breaks.

## Design panel

Tabs use plain names:

1. **Theme** — the 16 starting themes + saved presets.
2. **Page** — page size, portrait/landscape, margins, paper tone, columns,
   watermark, drop cap, text alignment.
3. **Text** — body font, size, line height, colour.
4. **Headings** — chapter title and H1–H3 (size, colour, weight, alignment,
   uppercase, spacing, reset).
5. **Boxes** — see below.
6. **Header** — running header/footer, page numbers, text and size.

When a block is selected, the panel shows a pinned **Selected block** card:
what it is, a type picker, "Edit on page" and "Whole document" (clear).
The panel jumps to the relevant tab (callout → Boxes, heading → Headings,
text/list/table → Text). Where a change affects all boxes of a type, the card
says so.

"Reset visual overrides" is named honestly: it resets colours, margins,
watermark, heading tweaks and box settings, but keeps theme, page size and
orientation.

## Boxes

- Any short label at the start of a paragraph (`Label:` or `Label —`) can become
  a box. Label must be about 1–4 words. Labels are not rewritten; the typed
  label becomes the box title (uppercase), unless the box has a fixed title.
- Known labels map to a type (Style). Unknown short labels become a Note-style
  box with their own title. A switch can turn unknown-label boxing off.
- Defaults are general: Note, Definition, Key takeaway, Example, Case study,
  Warning, Theorem, Summary. AI/exam-specific labels ("So what", "Board pearl",
  "Exam trap", etc.) are **not** defaults. `So what?` stays available as an
  optional box; the user can enable it or add a custom box.
- Every built-in box can be turned on/off, renamed (title), given trigger words,
  and have its own background, border and title/icon colour. It keeps the
  theme's colours until changed.
- Users can add custom boxes (title, words, look based on a built-in icon type,
  three colours) and delete them.
- Words are never rewritten: the label is still in the block text/title and the
  callout body stays as written.

## Inputs

- Typing on an empty page shows a blank styled page with a short hint and two
  example buttons. Text typed there is parsed after a short pause.
- Paste directly on the page:
  - while editing a block → normal text paste into that block;
  - when no block is active and the clipboard has rich HTML → whole document
    import with headings/quotes/tables/lists preserved;
  - plain text paste outside a block → replaces the document.
  If there is existing content, the user can undo.
- Import DOCX uses the existing `.docx` reader.
- Old Markdown-style chapters from `Textbook-design` import cleanly: headings,
  bullets, tables and labels are structured, symbols are not shown as text.
- Examples menu loads the built-in example chapters.

## Saving

- The chapter and its design are saved locally in the browser after each change
  (short pause). No account, no cloud.
- Reload restores the document, block edits, type corrections and design.
- "New document" clears the working document; history still allows undo in the
  session. Style presets live in their existing localStorage key and now include
  box settings.

## Export and acceptance

- Export uses the unchanged staging renderer: no editing badges, no buttons.
- Preview page count, staging page count and exported PDF page count are equal,
  including at fit zoom and on phone.
- Export while editing first commits the open editor, waits for reflow, then
  exports.
- A change passes only if both computer and phone layouts work.

## Removed

- Write / Split / Read modes and view switcher.
- The separate raw text editor box as the main surface.
- The "Design & Styles" pop-up with Done on desktop.
- Hard-coded "So what" colours and forced old AI labels.
- AI endpoints/UI (already removed earlier).

## Real test documents (`test-docs/`)

Copied from the user's `Textbook-design` repository:

- `hernia-scrotal.txt` — headings, bullets, numbered lists, three tables,
  `THE "SO WHAT?" FACTOR`, `KEY TAKEAWAY`.
- `pediatrics.txt` — nested bullets, `STAT`, `KEY TAKEAWAY`.
- `neuroscience.txt` — textbook chapter with epigraph and heading styles.
- `autism-adhd-lesson.txt` — long AI lesson with 20 multiple-choice questions.
- plus `history.txt` and `economics.txt`.

Pass bar (same as agreed): words are unchanged; tables remain tables; lists
remain lists; preview = PDF; real page geometry; nothing clipped; no UI in
output; header/footer/page numbers/watermark correct; vector, selectable PDF
text; no crashes or app console errors. Structure target: ≥90% headings,
≥95% labelled callouts, and every miss fixable in one Type click at ~≤3 clicks
per page. Old labels require the user to add them as boxes; they are not
expected to auto-box on a fresh install.
