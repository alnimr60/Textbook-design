import React, { useState } from 'react';
import {
  X,
  SlidersHorizontal,
  Palette,
  Type,
  LayoutGrid,
  Check,
  Sparkles
} from 'lucide-react';
import { TextbookConfig, TextbookTheme, PageFormat, PaperTone, TableStyle } from '../types';
import { THEMES, FONT_PAIRS, PAGE_SPECS, PAPER_TONES, TABLE_STYLES } from '../utils/themeData';

interface StyleDrawerModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: TextbookConfig;
  onChangeConfig: (newConfig: TextbookConfig) => void;
}

const THEME_DEFAULTS: Record<TextbookTheme, { fontFamily: TextbookConfig['fontFamily']; paperTone: PaperTone }> = {
  'editorial-aesthetic': { fontFamily: 'newsreader', paperTone: 'warm-ivory' },
  'oxford-classic': { fontFamily: 'garamond', paperTone: 'warm-ivory' },
  'cambridge-crimson': { fontFamily: 'crimson', paperTone: 'warm-ivory' },
  'mit-stem': { fontFamily: 'sans', paperTone: 'pure-white' },
  'springer-emerald': { fontFamily: 'serif4', paperTone: 'pure-white' },
  'norton-editorial': { fontFamily: 'newsreader', paperTone: 'natural-cream' },
  'monochrome-modern': { fontFamily: 'sans', paperTone: 'pure-white' },
  'vintage-field-guide': { fontFamily: 'garamond', paperTone: 'natural-cream' },
  'brutalist-architect': { fontFamily: 'grotesk', paperTone: 'pure-white' },
  'avant-garde-fashion': { fontFamily: 'didot', paperTone: 'pure-white' },
  'retro-computational': { fontFamily: 'monospace', paperTone: 'pure-white' },
  'nordic-minimal': { fontFamily: 'newsreader', paperTone: 'cool-slate' },
  'medical-clinical': { fontFamily: 'baskerville', paperTone: 'pure-white' },
  'blackstone-legal': { fontFamily: 'baskerville', paperTone: 'warm-ivory' },
  'wabi-sabi-zen': { fontFamily: 'newsreader', paperTone: 'natural-cream' },
  'quantum-monograph': { fontFamily: 'serif4', paperTone: 'pure-white' }
};

export const StyleDrawerModal: React.FC<StyleDrawerModalProps> = ({
  isOpen,
  onClose,
  config,
  onChangeConfig
}) => {
  const [activeTab, setActiveTab] = useState<'themes' | 'type' | 'layout'>('themes');

  if (!isOpen) return null;

  const currentTheme = THEMES[config.theme] || THEMES['oxford-classic'];

  const handleUpdate = (patch: Partial<TextbookConfig>) => {
    onChangeConfig({
      ...config,
      ...patch
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-start justify-center sm:justify-end p-0 sm:p-4 select-none pointer-events-none">
      {/* Click-outside backdrop: Dimmed on mobile, invisible on PC so live preview stays visible */}
      <div
        className="fixed inset-0 bg-black/60 sm:bg-transparent backdrop-blur-xs sm:backdrop-blur-none transition-opacity animate-in fade-in duration-150 pointer-events-auto"
        onClick={onClose}
      />

      {/* Desktop Inspector / Mobile Sheet Container */}
      <div
        className="relative w-full sm:w-[420px] bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-neutral-200 z-10 max-h-[85vh] sm:max-h-[80vh] sm:mt-10 flex flex-col overflow-hidden animate-in slide-in-from-bottom-4 sm:slide-in-from-top-2 sm:zoom-in-95 duration-150 pointer-events-auto"
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
      >
        {/* Header with Title and Done Button */}
        <div className="px-5 pt-4 pb-3 border-b border-neutral-100 flex items-center justify-between bg-white shrink-0">
          <div className="flex items-center gap-2.5">
            <span
              className="w-3.5 h-3.5 rounded-full border border-black/15 shadow-2xs"
              style={{ backgroundColor: currentTheme.primaryColor }}
            />
            <h2 className="font-bold text-base text-neutral-900 font-sans tracking-tight">
              Design & Typography
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 bg-neutral-900 text-white hover:bg-neutral-800 active:scale-95 text-xs font-semibold rounded-full cursor-pointer transition-all shadow-xs"
          >
            Done
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="px-5 pt-3 pb-2 flex gap-1.5 border-b border-neutral-100 bg-neutral-50/70 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('themes')}
            className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'themes'
                ? 'bg-white text-neutral-950 shadow-xs border border-neutral-200/80 font-bold'
                : 'text-neutral-500 hover:text-neutral-900'
            }`}
          >
            <Palette className="w-3.5 h-3.5" />
            <span>Themes</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('type')}
            className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'type'
                ? 'bg-white text-neutral-950 shadow-xs border border-neutral-200/80 font-bold'
                : 'text-neutral-500 hover:text-neutral-900'
            }`}
          >
            <Type className="w-3.5 h-3.5" />
            <span>Type & Paper</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('layout')}
            className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'layout'
                ? 'bg-white text-neutral-950 shadow-xs border border-neutral-200/80 font-bold'
                : 'text-neutral-500 hover:text-neutral-900'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>Layout & Rules</span>
          </button>
        </div>

        {/* Scrollable Content Area */}
        <div className="p-5 overflow-y-auto overscroll-contain flex-1 space-y-5 text-neutral-800">
          {/* TAB 1: CURATED THEMES */}
          {activeTab === 'themes' && (
            <div>
              <div className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider mb-2.5">
                Curated Academic Themes ({Object.keys(THEMES).length})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {(Object.keys(THEMES) as TextbookTheme[]).map((tKey) => {
                  const th = THEMES[tKey];
                  const isSelected = config.theme === tKey;
                  return (
                    <button
                      key={tKey}
                      type="button"
                      onClick={() => {
                        const defaults = THEME_DEFAULTS[tKey];
                        handleUpdate({
                          theme: tKey,
                          fontFamily: defaults?.fontFamily || 'garamond',
                          paperTone: defaults?.paperTone || 'warm-ivory'
                        });
                      }}
                      className={`flex items-center gap-3 p-3 rounded-xl text-left transition-all cursor-pointer border active:scale-[0.98] ${
                        isSelected
                          ? 'bg-neutral-950 text-white border-neutral-950 shadow-md font-semibold'
                          : 'bg-white hover:bg-neutral-50 border-neutral-200 text-neutral-800'
                      }`}
                    >
                      <span
                        className="w-4 h-4 rounded-full shrink-0 border border-white/20 shadow-2xs"
                        style={{ backgroundColor: th.primaryColor }}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-bold truncate">{th.name}</div>
                        <div className={`text-[10px] truncate mt-0.5 ${isSelected ? 'text-neutral-300' : 'text-neutral-400'}`}>
                          {th.tagline}
                        </div>
                      </div>
                      {isSelected && <Check className="w-4 h-4 text-white shrink-0 ml-1" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 2: TYPOGRAPHY & PAPER */}
          {activeTab === 'type' && (
            <div className="space-y-4">
              {/* Font Family Pairing */}
              <div>
                <label className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider block mb-1.5">
                  Academic Font Pairing
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {FONT_PAIRS.map((fp) => {
                    const isSelected = config.fontFamily === fp.id;
                    return (
                      <button
                        key={fp.id}
                        type="button"
                        onClick={() => handleUpdate({ fontFamily: fp.id as any })}
                        className={`p-3 rounded-xl border text-left transition-all cursor-pointer active:scale-[0.98] flex items-center justify-between ${
                          isSelected
                            ? 'bg-neutral-950 text-white border-neutral-950 shadow-md font-semibold'
                            : 'bg-white hover:bg-neutral-50 border-neutral-200 text-neutral-800'
                        }`}
                      >
                        <div>
                          <div className="text-xs font-bold">{fp.name}</div>
                          <div className={`text-[10px] ${isSelected ? 'text-neutral-300' : 'text-neutral-400'}`}>
                            {fp.header} &bull; {fp.body}
                          </div>
                        </div>
                        {isSelected && <Check className="w-4 h-4 text-white shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Body Type Scale */}
              <div>
                <label className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider block mb-1.5">
                  Body Typography Scale
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['sm', 'base', 'lg'] as const).map((sz) => {
                    const isSelected = config.fontSize === sz;
                    return (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => handleUpdate({ fontSize: sz })}
                        className={`py-2 px-3 text-xs font-semibold rounded-xl border text-center transition-all cursor-pointer active:scale-95 ${
                          isSelected
                            ? 'bg-neutral-950 text-white border-neutral-950 shadow-sm'
                            : 'bg-white hover:bg-neutral-50 border-neutral-200 text-neutral-700'
                        }`}
                      >
                        {sz === 'sm' ? 'Compact (12.5pt)' : sz === 'base' ? 'Standard (14pt)' : 'Large (15.5pt)'}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Archival Paper Tone */}
              <div>
                <label className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider block mb-1.5">
                  Archival Paper Tone
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {PAPER_TONES.map((pt) => {
                    const isSelected = (config.paperTone || 'warm-ivory') === pt.id;
                    return (
                      <button
                        key={pt.id}
                        type="button"
                        onClick={() => handleUpdate({ paperTone: pt.id as PaperTone })}
                        className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-left cursor-pointer transition-all active:scale-[0.98] ${
                          isSelected
                            ? 'bg-neutral-100 border-neutral-900 font-bold shadow-xs'
                            : 'bg-white hover:bg-neutral-50 border-neutral-200 text-neutral-700'
                        }`}
                      >
                        <span
                          className="w-4 h-4 rounded-full border border-black/15 shrink-0 shadow-2xs"
                          style={{ backgroundColor: pt.bg }}
                        />
                        <span className="text-xs truncate flex-1">{pt.name}</span>
                        {isSelected && <Check className="w-3.5 h-3.5 text-neutral-900 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Citation Style */}
              <div>
                <label className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider block mb-1.5">
                  Citations & Reference Markers
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'superscript', label: 'Superscript [1]' },
                    { id: 'bracket', label: 'Inline [1]' },
                    { id: 'pill', label: 'Badge Pill' },
                    { id: 'hidden', label: 'Hidden (Clean)' }
                  ].map((cs) => {
                    const isSelected = (config.citationStyle || 'superscript') === cs.id;
                    return (
                      <button
                        key={cs.id}
                        type="button"
                        onClick={() => handleUpdate({ citationStyle: cs.id as any })}
                        className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer active:scale-95 flex items-center justify-between ${
                          isSelected
                            ? 'bg-neutral-950 text-white border-neutral-950 font-bold shadow-xs'
                            : 'bg-white hover:bg-neutral-50 text-neutral-700 border-neutral-200 text-xs'
                        }`}
                      >
                        <span className="text-xs">{cs.label}</span>
                        {isSelected && <Check className="w-3.5 h-3.5 text-white" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: LAYOUT & RULES */}
          {activeTab === 'layout' && (
            <div className="space-y-4">
              {/* Content Mode (Adapted vs Verbatim) */}
              <div>
                <label className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider block mb-1.5">
                  Content Mode
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleUpdate({ contentMode: 'adapted' })}
                    className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer active:scale-95 ${
                      (config.contentMode || 'adapted') === 'adapted'
                        ? 'bg-neutral-950 text-white border-neutral-950 font-bold shadow-xs'
                        : 'bg-white hover:bg-neutral-50 text-neutral-700 border-neutral-200'
                    }`}
                  >
                    <div className="text-xs font-bold">Smart Adapted</div>
                    <div
                      className={`text-[10px] mt-0.5 leading-snug ${
                        (config.contentMode || 'adapted') === 'adapted' ? 'text-neutral-300' : 'text-neutral-400'
                      }`}
                    >
                      Links answer keys to cards & refines layout
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleUpdate({ contentMode: 'verbatim' })}
                    className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer active:scale-95 ${
                      config.contentMode === 'verbatim'
                        ? 'bg-neutral-950 text-white border-neutral-950 font-bold shadow-xs'
                        : 'bg-white hover:bg-neutral-50 text-neutral-700 border-neutral-200'
                    }`}
                  >
                    <div className="text-xs font-bold">Exact Verbatim</div>
                    <div
                      className={`text-[10px] mt-0.5 leading-snug ${
                        config.contentMode === 'verbatim' ? 'text-neutral-300' : 'text-neutral-400'
                      }`}
                    >
                      100% pasted text in exact order with design
                    </div>
                  </button>
                </div>
              </div>

              {/* Page Trim Size */}
              <div>
                <label className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider block mb-1.5">
                  Page Trim Spec
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {(Object.keys(PAGE_SPECS) as PageFormat[]).map((pf) => {
                    const isSelected = config.pageFormat === pf;
                    return (
                      <button
                        key={pf}
                        type="button"
                        onClick={() => handleUpdate({ pageFormat: pf })}
                        className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer active:scale-95 ${
                          isSelected
                            ? 'bg-neutral-950 text-white border-neutral-950 font-bold shadow-xs'
                            : 'bg-white hover:bg-neutral-50 text-neutral-700 border-neutral-200'
                        }`}
                      >
                        <div className="text-xs font-bold">{PAGE_SPECS[pf].name}</div>
                        <div className={`text-[10px] ${isSelected ? 'text-neutral-300' : 'text-neutral-400'}`}>
                          {PAGE_SPECS[pf].widthMm} × {PAGE_SPECS[pf].heightMm} mm
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Column Architecture & Alignment */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider block mb-1.5">
                    Print Columns
                  </label>
                  <div className="flex rounded-xl bg-neutral-100 p-1 border border-neutral-200">
                    <button
                      type="button"
                      onClick={() => handleUpdate({ columnLayout: 'single-column' })}
                      className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                        config.columnLayout === 'single-column'
                          ? 'bg-white text-neutral-950 shadow-xs font-bold'
                          : 'text-neutral-500 hover:text-neutral-900'
                      }`}
                    >
                      1 Column
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUpdate({ columnLayout: 'two-column' })}
                      className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                        config.columnLayout === 'two-column'
                          ? 'bg-white text-neutral-950 shadow-xs font-bold'
                          : 'text-neutral-500 hover:text-neutral-900'
                      }`}
                    >
                      2 Column
                    </button>
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider block mb-1.5">
                    Text Alignment
                  </label>
                  <div className="flex rounded-xl bg-neutral-100 p-1 border border-neutral-200">
                    <button
                      type="button"
                      onClick={() => handleUpdate({ textAlignment: 'justify' })}
                      className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                        config.textAlignment === 'justify'
                          ? 'bg-white text-neutral-950 shadow-xs font-bold'
                          : 'text-neutral-500 hover:text-neutral-900'
                      }`}
                    >
                      Justify
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUpdate({ textAlignment: 'left' })}
                      className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                        config.textAlignment === 'left'
                          ? 'bg-white text-neutral-950 shadow-xs font-bold'
                          : 'text-neutral-500 hover:text-neutral-900'
                      }`}
                    >
                      Left
                    </button>
                  </div>
                </div>
              </div>

              {/* Table Style */}
              <div>
                <label className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider block mb-1.5">
                  Academic Table Architecture
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {TABLE_STYLES.map((ts) => {
                    const isSelected = (config.tableStyle || 'booktabs') === ts.id;
                    return (
                      <button
                        key={ts.id}
                        type="button"
                        onClick={() => handleUpdate({ tableStyle: ts.id as TableStyle })}
                        className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer active:scale-95 ${
                          isSelected
                            ? 'bg-neutral-950 text-white border-neutral-950 font-bold shadow-xs'
                            : 'bg-white hover:bg-neutral-50 text-neutral-700 border-neutral-200'
                        }`}
                      >
                        <div className="text-xs font-bold">{ts.name}</div>
                        <div className={`text-[10px] ${isSelected ? 'text-neutral-300' : 'text-neutral-400'}`}>
                          {ts.description}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Switches */}
              <div className="space-y-2 pt-2 border-t border-neutral-100">
                <label className="flex items-center justify-between p-2.5 rounded-xl bg-neutral-50 border border-neutral-200/80 cursor-pointer">
                  <span className="text-xs font-semibold text-neutral-800">Chapter Drop Cap</span>
                  <input
                    type="checkbox"
                    checked={config.enableDropCap}
                    onChange={(e) => handleUpdate({ enableDropCap: e.target.checked })}
                    className="w-4 h-4 rounded text-neutral-900 focus:ring-0 cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between p-2.5 rounded-xl bg-neutral-50 border border-neutral-200/80 cursor-pointer">
                  <span className="text-xs font-semibold text-neutral-800">Auto Section Numbers (1.1, 1.2)</span>
                  <input
                    type="checkbox"
                    checked={config.enableSectionNumbers}
                    onChange={(e) => handleUpdate({ enableSectionNumbers: e.target.checked })}
                    className="w-4 h-4 rounded text-neutral-900 focus:ring-0 cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between p-2.5 rounded-xl bg-neutral-50 border border-neutral-200/80 cursor-pointer">
                  <span className="text-xs font-semibold text-neutral-800">Running Header & Footer</span>
                  <input
                    type="checkbox"
                    checked={config.enableRunningHeader}
                    onChange={(e) => handleUpdate({
                      enableRunningHeader: e.target.checked,
                      enableRunningFooter: e.target.checked
                    })}
                    className="w-4 h-4 rounded text-neutral-900 focus:ring-0 cursor-pointer"
                  />
                </label>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
