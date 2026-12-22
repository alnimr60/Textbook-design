import React, { useState, useRef, useEffect } from 'react';
import {
  SlidersHorizontal,
  ChevronDown,
  Download,
  Check,
  Palette,
  Type,
  LayoutGrid,
  Printer,
  Loader2
} from 'lucide-react';
import { TextbookConfig, TextbookTheme, PageFormat, PaperTone, TableStyle } from '../types';
import { THEMES, FONT_PAIRS, PAGE_SPECS, PAPER_TONES, TABLE_STYLES } from '../utils/themeData';
import { SAMPLE_CHAPTERS } from '../utils/sampleChapters';

interface NavbarProps {
  viewMode: 'write' | 'split' | 'read';
  onChangeViewMode: (mode: 'write' | 'split' | 'read') => void;
  config: TextbookConfig;
  onChangeConfig: (newConfig: TextbookConfig) => void;
  onSelectSample: (sampleId: string) => void;
  onExportPdf: () => void;
  onPrint?: () => void;
  isExporting: boolean;
  exportProgress?: { current: number; total: number; message?: string } | null;
  exportSuccess?: string | null;
  onReset: () => void;
  onOpenStyles: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  viewMode,
  onChangeViewMode,
  config,
  onChangeConfig,
  onSelectSample,
  onExportPdf,
  onPrint,
  isExporting,
  exportProgress,
  exportSuccess,
  onOpenStyles
}) => {
  const [showSampleMenu, setShowSampleMenu] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const sampleMenuRef = useRef<HTMLDivElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  // Close menus on outside click
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (sampleMenuRef.current && !sampleMenuRef.current.contains(e.target as Node)) {
        setShowSampleMenu(false);
      }
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setShowExportMenu(false);
      }
    }
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, []);

  const currentTheme = THEMES[config.theme] || THEMES['oxford-classic'];

  return (
    <header className="h-12 border-b border-neutral-200/70 bg-white/95 backdrop-blur-sm px-3 sm:px-4 flex items-center justify-between sticky top-0 z-40 no-print select-none shrink-0">
      {/* Brand & Examples */}
      <div className="flex items-center gap-2.5">
        <div className="flex items-baseline gap-1.5">
          <span className="font-serif font-bold text-sm sm:text-[15px] tracking-tight text-neutral-900">
            PixelHint
          </span>
          <span className="w-1.5 h-1.5 rounded-full bg-neutral-900 shrink-0" />
        </div>

        {/* Subtle Sample Picker */}
        <div className="relative" ref={sampleMenuRef}>
          <button
            type="button"
            onClick={() => setShowSampleMenu(!showSampleMenu)}
            className="text-xs text-neutral-600 hover:text-neutral-900 px-2 py-1 rounded-md hover:bg-neutral-100 transition-colors flex items-center gap-1 cursor-pointer"
          >
            <span>Examples</span>
            <ChevronDown className="w-3 h-3 text-neutral-400" />
          </button>

          {showSampleMenu && (
            <>
              <div
                className="fixed inset-0 bg-black/40 backdrop-blur-xs z-40 sm:hidden"
                onClick={() => setShowSampleMenu(false)}
              />
              <div className="fixed inset-x-4 top-14 sm:inset-auto sm:absolute sm:left-0 sm:top-full mt-1.5 w-auto sm:w-56 bg-white rounded-2xl sm:rounded-lg shadow-2xl sm:shadow-lg border border-neutral-200/90 py-1.5 z-50 text-xs animate-in fade-in zoom-in-95 duration-100 max-h-[75vh] overflow-y-auto">
                <div className="px-3 py-1.5 text-[10px] font-bold text-neutral-400 uppercase tracking-wider border-b border-neutral-100 sm:hidden">
                  Select Example Chapter
                </div>
                {SAMPLE_CHAPTERS.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      onSelectSample(s.id);
                      setShowSampleMenu(false);
                    }}
                    className="w-full text-left px-3.5 py-2 sm:py-1.5 hover:bg-neutral-50 text-neutral-700 hover:text-neutral-900 transition-colors cursor-pointer flex flex-col"
                  >
                    <span className="font-medium text-[13px] sm:text-[12px]">{s.name}</span>
                    <span className="text-[10.5px] sm:text-[10px] text-neutral-400">{s.field}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Center: Minimal View Switcher (Desktop only; on mobile it's in bottom bar) */}
      <div className="hidden md:inline-flex p-0.5 rounded-md bg-neutral-100 border border-neutral-200/60 text-xs">
        <button
          type="button"
          onClick={() => onChangeViewMode('write')}
          className={`px-3 py-1 rounded transition-all cursor-pointer ${
            viewMode === 'write'
              ? 'bg-white text-neutral-900 shadow-2xs font-medium'
              : 'text-neutral-500 hover:text-neutral-900'
          }`}
        >
          Write
        </button>
        <button
          type="button"
          onClick={() => onChangeViewMode('split')}
          className={`px-3 py-1 rounded transition-all cursor-pointer ${
            viewMode === 'split'
              ? 'bg-white text-neutral-900 shadow-2xs font-medium'
              : 'text-neutral-500 hover:text-neutral-900'
          }`}
        >
          Split
        </button>
        <button
          type="button"
          onClick={() => onChangeViewMode('read')}
          className={`px-3 py-1 rounded transition-all cursor-pointer ${
            viewMode === 'read'
              ? 'bg-white text-neutral-900 shadow-2xs font-medium'
              : 'text-neutral-500 hover:text-neutral-900'
          }`}
        >
          Read
        </button>
      </div>

      {/* Right: Style button & Export */}
      <div className="flex items-center gap-2">
        {/* Style trigger button (opens rock-solid StyleDrawerModal) */}
        <button
          type="button"
          onClick={onOpenStyles}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md border border-neutral-200/80 bg-white hover:bg-neutral-50 text-neutral-800 transition-all cursor-pointer active:scale-95 shadow-2xs"
        >
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/15"
            style={{ backgroundColor: currentTheme.primaryColor }}
          />
          <span className="hidden sm:inline font-medium">Design & Styles</span>
          <span className="sm:hidden text-xs font-medium">Styles</span>
          <SlidersHorizontal className="w-3 h-3 text-neutral-500" />
        </button>

        {/* Direct Download PDF & Export Options Group */}
        <div className="relative flex items-center gap-1.5" ref={exportMenuRef}>
          {/* Quick Print Vector PDF (Desktop) */}
          {onPrint && (
            <button
              type="button"
              onClick={onPrint}
              disabled={isExporting}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-neutral-800 bg-neutral-100 hover:bg-neutral-200 border border-neutral-300/80 rounded-md transition-colors cursor-pointer shadow-2xs disabled:opacity-60 hidden sm:inline-flex"
              title="Print textbook or export as PDF"
            >
              {isExporting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-neutral-700" />
              ) : (
                <Printer className="w-3.5 h-3.5 text-neutral-700" />
              )}
              <span>{isExporting ? 'Exporting...' : 'Print / PDF'}</span>
            </button>
          )}

          <div className="inline-flex rounded-md shadow-xs bg-neutral-900 overflow-hidden">
            {/* Direct PDF Download */}
            <button
              type="button"
              onClick={onExportPdf}
              disabled={isExporting}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 text-xs font-semibold text-white hover:bg-neutral-800 disabled:opacity-60 transition-colors cursor-pointer"
              title="Download PDF directly (.pdf file)"
            >
              <Download className="w-3.5 h-3.5 text-neutral-200" />
              <span className="hidden xs:inline">{isExporting ? 'Exporting...' : 'Get PDF'}</span>
              <span className="xs:hidden">{isExporting ? '...' : 'PDF'}</span>
            </button>

            {/* Split Dropdown Trigger */}
            <button
              type="button"
              onClick={() => setShowExportMenu(!showExportMenu)}
              disabled={isExporting}
              className="px-1.5 py-1 text-neutral-400 hover:text-white hover:bg-neutral-800 border-l border-neutral-700/80 transition-colors cursor-pointer disabled:opacity-60"
              title="More export options"
            >
              <ChevronDown className="w-3 h-3" />
            </button>
          </div>

          {/* Export Options Dropdown */}
          {showExportMenu && (
            <>
              <div
                className="fixed inset-0 bg-black/40 backdrop-blur-xs z-40 sm:hidden"
                onClick={() => setShowExportMenu(false)}
              />
              <div className="fixed inset-x-3 bottom-6 sm:inset-auto sm:absolute sm:right-0 sm:top-full mt-1.5 w-auto sm:w-72 bg-white rounded-2xl sm:rounded-xl shadow-2xl sm:shadow-xl border border-neutral-200/90 py-2 sm:py-1.5 z-50 text-xs animate-in fade-in zoom-in-95 duration-100">
                <div className="px-3 py-1.5 text-[10px] font-semibold text-neutral-400 uppercase tracking-wider border-b border-neutral-100 flex items-center justify-between">
                  <span>PDF Export Options</span>
                  <span className="text-[9px] text-neutral-400 font-normal lowercase">vector vs raster</span>
                </div>

                {/* Native Vector Print Option */}
                {onPrint && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowExportMenu(false);
                      onPrint();
                    }}
                    className="w-full text-left px-3 py-2.5 hover:bg-neutral-50 flex items-start gap-2.5 transition-colors cursor-pointer group"
                  >
                    <div className="p-1.5 rounded-md bg-blue-50 text-blue-700 group-hover:bg-blue-100 mt-0.5 shrink-0 transition-colors">
                      <Printer className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div className="font-medium text-neutral-900 flex items-center gap-1.5">
                        <span>Save as Vector PDF / Print</span>
                        <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-blue-100 text-blue-800 uppercase tracking-wide">
                          Recommended
                        </span>
                      </div>
                      <div className="text-[11px] text-neutral-500 mt-0.5 leading-snug">
                        <span className="font-semibold text-blue-900">Instant &bull; Infinite Zoom &bull; ~200KB</span>. Opens preview — choose <strong className="text-neutral-700">"Save as PDF"</strong> in your browser print prompt.
                      </div>
                    </div>
                  </button>
                )}

                {/* Direct PDF Option */}
                <button
                  type="button"
                  onClick={() => {
                    setShowExportMenu(false);
                    onExportPdf();
                  }}
                  className="w-full text-left px-3 py-2.5 hover:bg-neutral-50 flex items-start gap-2.5 transition-colors cursor-pointer border-t border-neutral-100 group"
                >
                  <div className="p-1.5 rounded-md bg-neutral-100 text-neutral-800 group-hover:bg-neutral-200 mt-0.5 shrink-0 transition-colors">
                    <Download className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <div className="font-medium text-neutral-900 flex items-center gap-1.5">
                      <span>Direct File Download (.pdf)</span>
                      <span className="text-[9px] font-semibold px-1.5 py-0.2 rounded bg-neutral-200 text-neutral-700">
                        Standalone
                      </span>
                    </div>
                    <div className="text-[11px] text-neutral-500 mt-0.5 leading-snug">
                      Downloads an immediate file without opening browser print dialog (~220 DPI with selectable text layer).
                    </div>
                  </div>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
};
