import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  BlockTypeChoice,
  ChapterMetadata,
  ParsedBlock,
  PasteHint,
  TextbookConfig
} from '../types';
import { SAMPLE_CHAPTERS } from '../utils/sampleChapters';
import { DOCUMENT_TEMPLATES } from '../utils/documentTemplates';
import { clampZoom } from '../utils/zoom';
import { getPagePrintGeometry } from '../utils/pageSizes';
import { headingToCss, type ResolvedDocumentStyle } from '../utils/styleTokens';
import { sheetFontVariables } from '../utils/fonts';
import {
  TextbookRenderer,
  type BoxMenuOption,
  type RendererEditingHooks
} from './TextbookRenderer';

export interface WorkspaceCanvasProps {
  metadata: ChapterMetadata;
  blocks: ParsedBlock[];
  config: TextbookConfig;
  docStyle: ResolvedDocumentStyle;
  boxMenu: BoxMenuOption[];
  scrollRef: React.RefObject<HTMLDivElement | null>;
  /** Effective zoom percentage to render the page at. */
  zoomPercent: number;
  isPhone: boolean;
  /** User is viewing at fit-width (true) or a manual zoom (false). */
  fitMode: boolean;
  onFitZoomChange: (fitZoom: number) => void;
  /** Two-finger pinch sets an absolute zoom percentage. */
  onPinchZoom?: (zoom: number) => void;
  onPageCountChange: (count: number) => void;
  onBlockTypeChoice?: (overrideKey: string, choice: BlockTypeChoice) => void;
  editing: RendererEditingHooks;
  /** 'pages' shows the print pages; 'tablet' and 'phone' show a fluid device preview. */
  previewDevice: 'pages' | 'tablet' | 'phone';
  /** Preview: add a blank page before this chapter (book start on a right-hand page). */
  blankRectoPage?: boolean;
  isEmptyDoc: boolean;
  /** Bumped whenever the document is replaced (new/sample/paste/import); clears any half-typed empty-state draft. */
  resetKey: number;
  onEmptyDraftCommit: (text: string) => void;
  onEmptyTypingChange: (typing: boolean) => void;
  onPasteDocument: (plainText: string, hints: PasteHint[]) => void;
  onLoadSample: (sampleId: string) => void;
  onLoadTemplate: (templateId: string) => void;
  onBackgroundClick: () => void;
}

function isEditableElement(el: HTMLElement | null): boolean {
  if (!el) return false;
  if (el.isContentEditable) return true;
  const editable = el.closest(
    'input, textarea, select, [contenteditable="true"], [contenteditable="plaintext-only"], [contenteditable=""]'
  );
  if (!editable) return false;
  if (editable instanceof HTMLInputElement) {
    // Checkboxes/radios/colour pickers don't own paste; text-like inputs do.
    const type = (editable.type || 'text').toLowerCase();
    return !['checkbox', 'radio', 'color', 'range', 'button', 'submit', 'file'].includes(type);
  }
  return true;
}

/** Scrolls the editor (and on phones the zoomed page) so the active target is readable. */
function ensureTargetVisible(
  scroller: HTMLElement,
  target: HTMLElement,
  alignLeft: boolean
): void {
  const sRect = scroller.getBoundingClientRect();
  const r = target.getBoundingClientRect();
  const topGap = 48;
  const bottomGap = 20;
  const available = sRect.height - topGap - bottomGap;

  if (r.top < sRect.top + topGap) {
    scroller.scrollTop += r.top - (sRect.top + topGap);
  } else if (r.bottom > sRect.bottom - bottomGap) {
    scroller.scrollTop +=
      r.height > available
        ? r.top - (sRect.top + topGap)
        : r.bottom - (sRect.bottom - bottomGap);
  }

  if (alignLeft) {
    const pad = 10;
    if (r.left < sRect.left + pad) {
      scroller.scrollLeft += r.left - (sRect.left + pad);
    } else if (r.right > sRect.right - pad) {
      const alignLeftDelta = r.left - (sRect.left + pad);
      const alignRightDelta = r.right - (sRect.right - pad);
      scroller.scrollLeft += Math.min(alignLeftDelta, alignRightDelta);
    }
  }
}

export const WorkspaceCanvas: React.FC<WorkspaceCanvasProps> = ({
  metadata,
  blocks,
  config,
  docStyle,
  boxMenu,
  scrollRef,
  zoomPercent,
  isPhone,
  fitMode,
  onFitZoomChange,
  onPinchZoom,
  onPageCountChange,
  onBlockTypeChoice,
  editing,
  previewDevice,
  blankRectoPage,
  isEmptyDoc,
  resetKey,
  onEmptyDraftCommit,
  onEmptyTypingChange,
  onPasteDocument,
  onLoadSample,
  onLoadTemplate,
  onBackgroundClick
}) => {
  const contentRef = useRef<HTMLDivElement | null>(null);
  const [unscaledHeight, setUnscaledHeight] = useState<number>(0);

  const pageDims = docStyle.dimensions;
  const theme = docStyle.theme;
  const sheetWidth = pageDims.width;
  const scale = zoomPercent / 100;

  const cssVars = useMemo(
    () =>
      ({
        ...sheetFontVariables(docStyle),
        '--tb-body-size': `${docStyle.bodyFontSize}px`,
        '--tb-body-leading': String(docStyle.bodyLineHeight),
        '--tb-body-color': docStyle.bodyTextColor,
        '--theme-primary': theme.primaryColor,
        '--tb-print-scale': String(
          getPagePrintGeometry(config.pageFormat, config.pageOrientation || 'portrait').scale
        )
      }) as React.CSSProperties,
    [
      docStyle.bodyFontSize,
      docStyle.bodyLineHeight,
      docStyle.bodyTextColor,
      docStyle.bodyFont,
      docStyle.headingFont,
      theme.primaryColor,
      config.pageFormat,
      config.pageOrientation
    ]
  );

  /* ------------------------------------------------------------------ */
  /* Fit-to-width zoom                                                   */
  /* ------------------------------------------------------------------ */

  useEffect(() => {
    const compute = () => {
      const el = scrollRef.current;
      if (!el || el.clientWidth === 0) return;
      const horizontalPadding = isPhone ? 16 : 56;
      const available = Math.max(180, Math.floor(el.clientWidth - horizontalPadding));
      const fit = Math.min(100, Math.max(30, Math.floor((available / sheetWidth) * 100)));
      onFitZoomChange(fit);
    };
    compute();

    const el = scrollRef.current;
    let ro: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(compute);
      ro.observe(el);
    }
    window.addEventListener('resize', compute);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', compute);
    };
  }, [isPhone, sheetWidth, onFitZoomChange, scrollRef]);

  /* ------------------------------------------------------------------ */
  /* Pinch-to-zoom (two fingers on the page)                             */
  /* ------------------------------------------------------------------ */

  const zoomRef = useRef(zoomPercent);
  zoomRef.current = zoomPercent;
  const pinchRef = useRef<{
    startDistance: number;
    startZoom: number;
    lastZoom: number;
  } | null>(null);
  const pendingPinchScrollRef = useRef<{ left: number; top: number } | null>(null);
  const suppressPinchClickRef = useRef(false);

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller || !onPinchZoom) return;

    const distanceOf = (touches: TouchList) =>
      Math.hypot(
        touches[0].clientX - touches[1].clientX,
        touches[0].clientY - touches[1].clientY
      );

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length < 2) return;
      pinchRef.current = {
        startDistance: Math.max(1, distanceOf(e.touches)),
        startZoom: zoomRef.current,
        lastZoom: zoomRef.current
      };
      suppressPinchClickRef.current = true;
      // Cancel any long-press block menu that was starting on the first finger.
      window.dispatchEvent(new CustomEvent('pixelhint:pinch-cancel'));
      e.preventDefault();
    };

    const onTouchMove = (e: TouchEvent) => {
      const pinch = pinchRef.current;
      if (!pinch || e.touches.length < 2) return;
      e.preventDefault();
      const rect = scroller.getBoundingClientRect();
      const focalX = (e.touches[0].clientX + e.touches[1].clientX) / 2 - rect.left;
      const focalY = (e.touches[0].clientY + e.touches[1].clientY) / 2 - rect.top;
      const nextZoom = clampZoom(pinch.startZoom * (distanceOf(e.touches) / pinch.startDistance));
      if (nextZoom === pinch.lastZoom) return;
      const ratio = nextZoom / pinch.lastZoom;
      pendingPinchScrollRef.current = {
        left: (scroller.scrollLeft + focalX) * ratio - focalX,
        top: (scroller.scrollTop + focalY) * ratio - focalY
      };
      pinch.lastZoom = nextZoom;
      onPinchZoom(nextZoom);
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length >= 2) return;
      pinchRef.current = null;
      window.setTimeout(() => {
        suppressPinchClickRef.current = false;
      }, 350);
    };

    scroller.addEventListener('touchstart', onTouchStart, { capture: true, passive: false });
    scroller.addEventListener('touchmove', onTouchMove, { capture: true, passive: false });
    scroller.addEventListener('touchend', onTouchEnd, { capture: true, passive: true });
    scroller.addEventListener('touchcancel', onTouchEnd, { capture: true, passive: true });
    return () => {
      scroller.removeEventListener('touchstart', onTouchStart, true);
      scroller.removeEventListener('touchmove', onTouchMove, true);
      scroller.removeEventListener('touchend', onTouchEnd, true);
      scroller.removeEventListener('touchcancel', onTouchEnd, true);
    };
  }, [onPinchZoom, scrollRef]);

  // Keep the pinch point under the fingers once React applies the new zoom.
  useLayoutEffect(() => {
    const adjust = pendingPinchScrollRef.current;
    const scroller = scrollRef.current;
    if (!adjust || !scroller) return;
    pendingPinchScrollRef.current = null;
    scroller.scrollLeft = Math.max(0, adjust.left);
    scroller.scrollTop = Math.max(0, adjust.top);
  }, [zoomPercent, scrollRef]);

  /* ------------------------------------------------------------------ */
  /* Track unscaled height of the page stack so the scaled preview wraps */
  /* cleanly without dead whitespace.                                    */
  /* ------------------------------------------------------------------ */

  const contentVersion = useMemo(
    () =>
      JSON.stringify([
        blocks.map((b) => [
          b.id,
          b.type,
          (b.rawText || '').length,
          b.title || '',
          (b.items || []).length,
          b.pageBreakBefore ? '1' : '0',
          b.keepWithNext ? '1' : '0',
          b.imageSrc || ''
        ]),
        config.pageFormat,
        config.pageOrientation,
        config.columnLayout,
        config.fontFamily,
        config.fontSize,
        config.theme,
        config.textAlignment,
        config.enableDropCap,
        config.enableRunningHeader,
        config.enableRunningFooter,
        config.showDecorators,
        config.tableStyle,
        config.citationStyle,
        config.showTableOfContents ? '1' : '0',
        config.showTitlePage ? '1' : '0',
        config.titlePageName || '',
        config.backPageEnabled ? '1' : '0',
        config.backPageTitle || '',
        config.backPageText || '',
        config.dividerStyle || 'ornament',
        config.mirrorMargins ? '1' : '0',
        config.styleOverrides,
        config.boxes,
        config.layout,
        metadata.chapterNumber,
        metadata.chapterTitle,
        metadata.chapterSubtitle,
        editing.editingBlockId,
        editing.selectedBlockId,
        isEmptyDoc
      ]),
    [
      blocks,
      config,
      metadata.chapterNumber,
      metadata.chapterTitle,
      metadata.chapterSubtitle,
      editing.editingBlockId,
      editing.selectedBlockId,
      isEmptyDoc
    ]
  );

  useLayoutEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const updateHeight = () => {
      const h = Math.ceil(el.scrollHeight || el.offsetHeight || 0);
      if (h > 0) setUnscaledHeight((prev) => (prev === h ? prev : h));
    };
    updateHeight();

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(updateHeight);
      ro.observe(el);
    }
    return () => {
      ro?.disconnect();
    };
    // previewDevice remounts contentRef (device preview -> pages), so measure again.
  }, [contentVersion, previewDevice]);

  /* ------------------------------------------------------------------ */
  /* Phone: keep the block being edited in view when zoom flips to 100%  */
  /* ------------------------------------------------------------------ */

  const editingTargetKey = editing.editingBlockId
    ? `block:${editing.editingBlockId}`
    : editing.editingMeta
    ? `meta:${editing.editingMeta}`
    : null;
  const prevEditingRef = useRef<string | null>(null);
  const lastBlockIdRef = useRef<string | null>(null);
  const lastMetaRef = useRef<boolean>(false);

  useEffect(() => {
    if (editing.editingBlockId) {
      lastBlockIdRef.current = editing.editingBlockId;
      lastMetaRef.current = false;
    } else if (editing.editingMeta) {
      lastMetaRef.current = true;
    }
  }, [editing.editingBlockId, editing.editingMeta]);

  useEffect(() => {
    const wasEditing = prevEditingRef.current;
    prevEditingRef.current = editingTargetKey;
    if (!editingTargetKey && !wasEditing) return;

    const raf = requestAnimationFrame(() => {
      const scroller = scrollRef.current;
      if (!scroller) return;
      if (editingTargetKey) {
        const target = scroller.querySelector(
          '[data-editing="true"], [data-meta-editing="true"]'
        ) as HTMLElement | null;
        if (target) ensureTargetVisible(scroller, target, isPhone && fitMode);
      } else if (isPhone && fitMode && lastBlockIdRef.current && !lastMetaRef.current) {
        // Editor closed on a phone and the page returned to fit-width.
        const target = scroller.querySelector(
          `[data-block-id="${lastBlockIdRef.current}"]`
        ) as HTMLElement | null;
        if (target) ensureTargetVisible(scroller, target, false);
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [editingTargetKey, zoomPercent, isPhone, fitMode, scrollRef]);

  /* ------------------------------------------------------------------ */
  /* Empty-state draft (parsed after a short pause)                      */
  /* ------------------------------------------------------------------ */

  const [draft, setDraft] = useState('');
  const draftRef = useRef('');
  const draftTimerRef = useRef<number | null>(null);

  const clearDraftTimer = () => {
    if (draftTimerRef.current !== null) {
      window.clearTimeout(draftTimerRef.current);
      draftTimerRef.current = null;
    }
  };

  const flushDraft = useCallback(() => {
    clearDraftTimer();
    const value = draftRef.current;
    const hasText = Boolean(value.trim());
    draftRef.current = '';
    setDraft('');
    onEmptyTypingChange(false);
    if (hasText) onEmptyDraftCommit(value);
  }, [onEmptyDraftCommit, onEmptyTypingChange]);

  useEffect(() => clearDraftTimer, []);

  // A sample, paste, import or New document replaces whatever half-typed draft was waiting.
  useEffect(() => {
    clearDraftTimer();
    if (draftRef.current) {
      draftRef.current = '';
      setDraft('');
      onEmptyTypingChange(false);
    }
  }, [resetKey, onEmptyTypingChange]);

  // Once the document has real content, the empty-state textarea is gone.
  useEffect(() => {
    if (isEmptyDoc) return;
    clearDraftTimer();
    if (draftRef.current) {
      draftRef.current = '';
      setDraft('');
    }
    onEmptyTypingChange(false);
  }, [isEmptyDoc, onEmptyTypingChange]);

  const handleDraftChange = (value: string) => {
    draftRef.current = value;
    setDraft(value);
    clearDraftTimer();
    if (value.trim()) {
      draftTimerRef.current = window.setTimeout(() => {
        draftTimerRef.current = null;
        const pending = draftRef.current;
        draftRef.current = '';
        setDraft('');
        onEmptyTypingChange(false);
        if (pending.trim()) onEmptyDraftCommit(pending);
      }, 900);
    }
  };

  /* ------------------------------------------------------------------ */
  /* Document-level paste (outside any active editor)                    */
  /* ------------------------------------------------------------------ */

  const editingActiveRef = useRef(false);
  editingActiveRef.current = Boolean(editing.editingBlockId || editing.editingMeta);

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      if (editingActiveRef.current) return;
      const target = event.target as HTMLElement | null;
      const active = document.activeElement as HTMLElement | null;
      if (isEditableElement(target) || isEditableElement(active)) return;

      const scroller = scrollRef.current;
      const inWorkspace =
        !target ||
        target === document.body ||
        target === document.documentElement ||
        Boolean(scroller && scroller.contains(target));
      if (!inWorkspace) return;
      if (target && target.closest('button, a, [role="button"], [role="dialog"]')) return;

      const clipboard = event.clipboardData;
      if (!clipboard) return;

      const html = clipboard.getData('text/html');
      const text = clipboard.getData('text/plain');

      if ((!html || !html.trim()) && (!text || !text.trim())) return;

      // Read the clipboard now; the event data is gone after an await.
      event.preventDefault();
      void (async () => {
        let imported: { plainText: string; hints: PasteHint[] } | null = null;
        if (html && html.trim()) {
          try {
            const { htmlToPlainTextAndHints } = await import('../utils/richTextImport');
            const rich = htmlToPlainTextAndHints(html);
            if (rich.plainText.trim()) imported = { plainText: rich.plainText, hints: rich.hints };
          } catch {
            imported = null;
          }
        }
        if (!imported && text && text.trim()) {
          imported = { plainText: text, hints: [] };
        }
        if (!imported) return;
        onPasteDocument(imported.plainText, imported.hints);
      })();
    };

    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [onPasteDocument, scrollRef]);

  /* ------------------------------------------------------------------ */
  /* Render                                                              */
  /* ------------------------------------------------------------------ */

  const scaledWidth = Math.round(sheetWidth * scale);
  const scaledHeight = unscaledHeight > 0 ? Math.ceil(unscaledHeight * scale) : undefined;
  const pagePadding = `${docStyle.marginsPx.top}px ${docStyle.marginsPx.right}px ${docStyle.marginsPx.bottom}px ${docStyle.marginsPx.left}px`;
  const examples = SAMPLE_CHAPTERS.slice(0, 2);

  return (
    <div className="workspace-print-root relative flex-1 min-h-0 bg-[#EFEDE8] overflow-hidden">
      <div
        ref={scrollRef}
        data-workspace-scroller
        onClick={() => {
          if (suppressPinchClickRef.current) {
            suppressPinchClickRef.current = false;
            return;
          }
          onBackgroundClick();
        }}
        className="h-full w-full overflow-auto overscroll-contain focus:outline-none workspace-scroller"
        style={{
          padding: isPhone
            ? '12px 8px calc(36px + env(safe-area-inset-bottom, 0px) + var(--app-keyboard-inset, 0px))'
            : '28px 28px 48px'
        }}
      >
        {!isEmptyDoc && previewDevice !== 'pages' ? (
          <div
            className="mx-auto w-full"
            style={{ maxWidth: previewDevice === 'phone' ? 390 : 768 }}
            data-device-preview={previewDevice}
          >
            <TextbookRenderer
              metadata={metadata}
              blocks={blocks}
              config={config}
              mode="fluid-mobile"
            />
            <p className="mt-3 text-center text-[11px] text-neutral-500">
              {previewDevice === 'phone' ? 'Phone' : 'Tablet'} preview · switch to Pages to edit
            </p>
          </div>
        ) : (
        <div
          data-print-frame
          className="mx-auto shrink-0"
          style={{
            width: `${scaledWidth}px`,
            height: scaledHeight ? `${scaledHeight}px` : undefined
          }}
        >
          <div
            ref={contentRef}
            id="textbook-print-container"
            className="print:m-0 print:p-0 print:transform-none print:block"
            style={{
              transform: scale !== 1 ? `scale(${scale})` : 'none',
              transformOrigin: 'top left',
              width: `${sheetWidth}px`
            }}
          >
            <div id="manual-textbook-sheet" className="w-full flex flex-col items-center">
              {isEmptyDoc ? (
                <div
                  className="textbook-page-sheet bg-white rounded-sm shadow-xl shadow-black/10 border border-[#D4D4CC] relative flex flex-col"
                  style={{
                    ...cssVars,
                    width: `${pageDims.width}px`,
                    minHeight: `${pageDims.height}px`,
                    height: `${pageDims.height}px`,
                    maxHeight: `${pageDims.height}px`,
                    boxSizing: 'border-box',
                    padding: pagePadding,
                    backgroundColor: docStyle.pageBg,
                    color: docStyle.bodyTextColor,
                    fontFamily: docStyle.bodyFont,
                    overflow: 'hidden',
                    position: 'relative'
                  }}
                >
                  <div className="flex-1 flex flex-col items-center justify-center text-center w-full max-w-[540px] mx-auto py-6">
                    <span
                      className="text-xs font-bold tracking-[0.25em] uppercase px-3 py-1 rounded mb-4"
                      style={{
                        color: theme.badgeText || theme.primaryColor,
                        backgroundColor: theme.badgeBg,
                        fontFamily: docStyle.headingFont
                      }}
                    >
                      {metadata.chapterNumber || 'NEW CHAPTER'}
                    </span>
                    <h1 className="font-bold mb-2.5" style={headingToCss(docStyle.chapterTitle)}>
                      {metadata.chapterTitle || 'Your chapter'}
                    </h1>
                    <p
                      className="text-sm italic mb-6 font-serif leading-relaxed"
                      style={{ color: theme.secondaryColor }}
                    >
                      Type or paste your chapter here. PixelHint shapes it into pages as you go, and
                      your words stay exactly as you wrote them.
                    </p>

                    <textarea
                      value={draft}
                      onChange={(e) => handleDraftChange(e.target.value)}
                      onFocus={() => onEmptyTypingChange(true)}
                      onBlur={() => {
                        onEmptyTypingChange(false);
                        if (draftRef.current.trim()) flushDraft();
                      }}
                      placeholder="Start typing, or paste your text here…"
                      aria-label="Start your chapter"
                      spellCheck
                      autoFocus={false}
                      className="tb-body-type w-full min-h-[190px] resize-none rounded-lg border border-dashed px-4 py-3 text-left outline-none focus:border-solid focus:bg-white/70"
                      style={{
                        borderColor: theme.borderColor,
                        color: docStyle.bodyTextColor,
                        fontFamily: docStyle.bodyFont,
                        lineHeight: docStyle.bodyLineHeight,
                        backgroundColor: 'rgba(255,255,255,0.45)'
                      }}
                    />

                    <div className="mt-6 text-[11px] font-sans text-neutral-500">
                      Or start from a template
                    </div>
                    <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
                      {DOCUMENT_TEMPLATES.map((template) => (
                        <button
                          key={template.id}
                          type="button"
                          title={template.description}
                          onClick={(e) => {
                            e.stopPropagation();
                            onLoadTemplate(template.id);
                          }}
                          className="px-3 py-1.5 rounded-full border bg-white text-[11px] font-semibold text-neutral-700 hover:text-neutral-950 shadow-2xs cursor-pointer transition-colors"
                          style={{ borderColor: theme.borderColor, fontFamily: "'Plus Jakarta Sans', sans-serif" }}
                        >
                          {template.name}
                        </button>
                      ))}
                    </div>
                    <div className="mt-4 text-[11px] font-sans text-neutral-500">
                      Or load an example chapter
                    </div>
                    <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
                      {examples.map((sample) => (
                        <button
                          key={sample.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onLoadSample(sample.id);
                          }}
                          className="px-3 py-1.5 rounded-full border bg-white text-[11px] font-semibold text-neutral-700 hover:text-neutral-950 shadow-2xs cursor-pointer transition-colors"
                          style={{ borderColor: theme.borderColor, fontFamily: "'Plus Jakarta Sans', sans-serif" }}
                        >
                          {sample.name}
                        </button>
                      ))}
                    </div>

                    <p className="mt-7 text-[10px] font-sans text-neutral-400">
                      Saved in this browser only · nothing is uploaded
                    </p>
                  </div>
                </div>
              ) : (
                <TextbookRenderer
                  metadata={metadata}
                  blocks={blocks}
                  config={config}
                  mode="sheets"
                  onBlockTypeChoice={onBlockTypeChoice}
                  boxMenu={boxMenu}
                  editing={editing}
                  onPageCountChange={onPageCountChange}
                  blankRectoPage={blankRectoPage}
                />
              )}
            </div>
          </div>
        </div>
        )}
      </div>
    </div>
  );
};
