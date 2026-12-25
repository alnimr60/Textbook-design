import React, { useState, useEffect, useRef } from 'react';
import { ZoomIn, ZoomOut, BookOpen, Maximize2, Minimize2, Smartphone, FileText, Download } from 'lucide-react';
import { BlockTypeChoice, ChapterMetadata, ParsedBlock, TextbookConfig } from '../types';
import { TextbookRenderer } from './TextbookRenderer';
import { getPageDimensionsPx } from '../utils/pageSizes';

interface TextbookPreviewProps {
  metadata: ChapterMetadata;
  blocks: ParsedBlock[];
  config: TextbookConfig;
  onChangeConfig?: (newConfig: TextbookConfig) => void;
  onPrint?: () => void;
  onExportPdf?: () => void;
  isExporting?: boolean;
  onBlockTypeChoice?: (overrideKey: string, choice: BlockTypeChoice) => void;
}

export const TextbookPreview: React.FC<TextbookPreviewProps> = ({
  metadata,
  blocks,
  config,
  onExportPdf,
  isExporting,
  onBlockTypeChoice
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [zoomLevel, setZoomLevel] = useState<number>(100);
  const [isMobile, setIsMobile] = useState<boolean>(false);
  const [fitZoom, setFitZoom] = useState<number>(48);
  const [mobileViewFormat, setMobileViewFormat] = useState<'mobile-book' | 'a4-sheets'>('a4-sheets');
  const [unscaledHeight, setUnscaledHeight] = useState<number>(0);

  const pageDims = getPageDimensionsPx(config.pageFormat, config.pageOrientation || 'portrait');
  const sheetWidth = pageDims.width;

  // Auto-fit textbook page on mobile / iPhone viewport
  useEffect(() => {
    const handleResize = () => {
      const width = window.innerWidth;
      const mobile = width < 768;
      setIsMobile(mobile);

      const horizontalPadding = mobile ? 16 : 64;
      const availableWidth = Math.max(
        280,
        Math.floor((containerRef.current?.clientWidth || width) - horizontalPadding)
      );
      const calculatedFit = Math.min(
        100,
        Math.max(30, Math.floor((availableWidth / sheetWidth) * 100))
      );
      setFitZoom(calculatedFit);

      if (mobile || sheetWidth > availableWidth) {
        setZoomLevel(calculatedFit);
      } else {
        setZoomLevel(100);
      }
    };

    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [sheetWidth]);

  // Track unscaled sheet stack height so scaled preview wraps cleanly without dead vertical whitespace
  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;

    const updateHeight = () => {
      const h = Math.ceil(el.scrollHeight || el.offsetHeight || 0);
      if (h > 0) {
        setUnscaledHeight((prev) => (prev === h ? prev : h));
      }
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
  }, [blocks, config, metadata.chapterTitle, metadata.chapterSubtitle, mobileViewFormat]);

  const handleZoom = (delta: number) => {
    setZoomLevel((prev) => Math.min(150, Math.max(30, prev + delta)));
  };

  const handleToggleFit = () => {
    if (Math.abs(zoomLevel - fitZoom) < 4) {
      setZoomLevel(100);
    } else {
      setZoomLevel(fitZoom);
    }
  };

  const scale = zoomLevel / 100;
  const isSheetMode = !isMobile || mobileViewFormat === 'a4-sheets';
  const scaledWidth = Math.round(sheetWidth * scale);
  const scaledHeight = unscaledHeight > 0 ? Math.ceil(unscaledHeight * scale) : undefined;

  return (
    <div
      ref={containerRef}
      className="relative flex-1 h-full bg-[#F5F4F0] overflow-x-auto overflow-y-auto flex flex-col p-2 sm:p-8 select-none print:p-0 print:m-0 print:bg-white print:overflow-visible print:block overscroll-contain"
    >
      {/* Mobile-Only Format Bar (Print Pages vs Mobile Reader) */}
      <div className="sm:hidden w-full max-w-sm mx-auto mb-3 flex items-center justify-between bg-white/95 backdrop-blur-md p-1.5 rounded-xl border border-neutral-200/80 shadow-xs z-10 sticky top-0 shrink-0">
        <div className="flex p-0.5 rounded-lg bg-neutral-100 border border-neutral-200/60 text-xs flex-1 mr-2">
          <button
            type="button"
            onClick={() => setMobileViewFormat('a4-sheets')}
            className={`flex-1 py-1 px-2 rounded-md font-medium text-[11px] flex items-center justify-center gap-1 transition-all cursor-pointer ${
              mobileViewFormat === 'a4-sheets'
                ? 'bg-white text-neutral-900 shadow-2xs font-bold'
                : 'text-neutral-500'
            }`}
          >
            <FileText className="w-3 h-3" />
            <span>Print Pages</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileViewFormat('mobile-book')}
            className={`flex-1 py-1 px-2 rounded-md font-medium text-[11px] flex items-center justify-center gap-1 transition-all cursor-pointer ${
              mobileViewFormat === 'mobile-book'
                ? 'bg-white text-neutral-900 shadow-2xs font-bold'
                : 'text-neutral-500'
            }`}
          >
            <Smartphone className="w-3 h-3" />
            <span>Reader</span>
          </button>
        </div>

        {onExportPdf && (
          <button
            type="button"
            onClick={onExportPdf}
            disabled={isExporting}
            className="px-2.5 py-1 bg-neutral-900 text-white rounded-lg text-[11px] font-semibold flex items-center gap-1 shadow-2xs disabled:opacity-50"
          >
            <Download className="w-3 h-3" />
            <span>PDF</span>
          </button>
        )}
      </div>

      {/* Optional Mobile Reader Flow View */}
      {isMobile && mobileViewFormat === 'mobile-book' ? (
        <div className="w-full max-w-xl mx-auto pb-24 print:hidden">
          {blocks.length === 0 ? (
            <div className="bg-white text-neutral-900 rounded-xl p-12 border border-neutral-200 text-center">
              <BookOpen className="w-8 h-8 text-neutral-300 mx-auto mb-2" />
              <p className="text-xs text-neutral-500 font-medium">No chapter content yet</p>
            </div>
          ) : (
            <TextbookRenderer
              metadata={metadata}
              blocks={blocks}
              config={config}
              mode="fluid-mobile"
              onBlockTypeChoice={onBlockTypeChoice}
            />
          )}
        </div>
      ) : null}

      {/* Exact Publication Sheet Container (Default on both PC & Mobile for 1:1 parity) */}
      <div
        className={`mx-auto pb-24 sm:pb-16 print:pb-0 print:m-0 print:p-0 print:block shrink-0 ${
          isMobile && mobileViewFormat === 'mobile-book'
            ? 'fixed -left-[99999px] top-0 opacity-0 pointer-events-none print:static print:opacity-100 print:pointer-events-auto print:block'
            : 'block'
        }`}
        style={{
          width: `${scaledWidth}px`,
          height: scaledHeight ? `${scaledHeight}px` : undefined
        }}
      >
        <div
          ref={contentRef}
          id="textbook-print-container"
          className="transition-transform duration-150 print:m-0 print:p-0 print:transform-none print:block"
          style={{
            transform: scale !== 1 ? `scale(${scale})` : 'none',
            transformOrigin: 'top left',
            width: `${sheetWidth}px`
          }}
        >
          <div id="manual-textbook-sheet" className="w-full flex flex-col items-center print:m-0 print:p-0 print:block">
            {blocks.length === 0 ? (
              <div
                className="textbook-page-sheet bg-white text-neutral-900 rounded-sm shadow-xl shadow-black/5 border border-neutral-200/60 flex flex-col items-center justify-center py-36 text-center"
                style={{ width: `${pageDims.width}px`, minHeight: `${pageDims.height}px` }}
              >
                <BookOpen className="w-9 h-9 text-neutral-300 mb-3 stroke-[1.25]" />
                <h3 className="text-sm font-medium text-neutral-600 font-serif">No Chapter Content</h3>
                <p className="text-xs text-neutral-400 max-w-xs mt-1">
                  Write or paste text in the Editor to generate your textbook pages.
                </p>
              </div>
            ) : (
              <TextbookRenderer
                metadata={metadata}
                blocks={blocks}
                config={config}
                mode="sheets"
                onBlockTypeChoice={onBlockTypeChoice}
              />
            )}
          </div>
        </div>
      </div>

      {/* Floating Zoom & Fit Controls (Only in A4 Sheet mode) */}
      {isSheetMode && (
        <div className="fixed bottom-16 sm:bottom-4 right-3 sm:right-6 no-print z-20 flex items-center gap-2">
          <div className="flex items-center bg-white/95 backdrop-blur-md border border-neutral-200/90 rounded-full px-2 py-1 shadow-md text-xs text-neutral-600 gap-1.5">
            <button
              type="button"
              onClick={handleToggleFit}
              className="px-2.5 py-1 text-[11px] font-bold text-neutral-800 hover:bg-neutral-100 rounded-full transition-colors cursor-pointer flex items-center gap-1 border-r border-neutral-200 pr-2.5"
              title="Toggle Fit to Screen / 100%"
            >
              {zoomLevel >= 90 ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5 text-neutral-600" />
                  <span>Fit Screen</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5 text-neutral-600" />
                  <span>100% Zoom</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => handleZoom(-10)}
              className="p-1.5 hover:text-neutral-900 hover:bg-neutral-100 rounded-full transition-colors cursor-pointer active:scale-95"
              title="Zoom Out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono text-[11px] min-w-[32px] text-center select-none text-neutral-700 font-semibold">
              {zoomLevel}%
            </span>
            <button
              type="button"
              onClick={() => handleZoom(10)}
              className="p-1.5 hover:text-neutral-900 hover:bg-neutral-100 rounded-full transition-colors cursor-pointer active:scale-95"
              title="Zoom In"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
