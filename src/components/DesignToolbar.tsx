import React, { useState } from 'react';
import {
  Palette,
  Columns,
  Type,
  AlignJustify,
  AlignLeft,
  ChevronDown,
  Check,
  Sliders,
  Bookmark,
  Eye,
  EyeOff
} from 'lucide-react';
import { TextbookConfig, TextbookTheme, PageFormat, ColumnLayout, CitationStyle } from '../types';
import { THEMES, PAGE_SPECS, FONT_PAIRS } from '../utils/themeData';

interface DesignToolbarProps {
  config: TextbookConfig;
  onChangeConfig: (newConfig: TextbookConfig) => void;
}

export const DesignToolbar: React.FC<DesignToolbarProps> = ({ config, onChangeConfig }) => {
  const [showThemeMenu, setShowThemeMenu] = useState(false);
  const currentTheme = THEMES[config.theme] || THEMES['editorial-aesthetic'];

  return (
    <div className="bg-[#FAF9F6] border-b border-[#E2E2DC] px-4 py-1.5 no-print flex flex-wrap items-center justify-between gap-2 text-xs">
      {/* Left controls: Theme, Font, Layout, Alignment */}
      <div className="flex flex-wrap items-center gap-2">
        {/* Theme Picker Dropdown */}
        <div className="relative">
          <button
            onClick={() => setShowThemeMenu(!showThemeMenu)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white border border-[#DCDCD4] rounded-md shadow-xs hover:bg-[#F6F5F0] transition-colors cursor-pointer text-[#1C1C1A]"
          >
            <div
              className="w-2.5 h-2.5 rounded-full border border-black/10 shadow-xs"
              style={{ backgroundColor: currentTheme.primaryColor }}
            />
            <span className="font-medium">{currentTheme.name}</span>
            <ChevronDown className="w-3 h-3 text-[#7A7A70]" />
          </button>

          {showThemeMenu && (
            <div
              className="absolute left-0 top-full mt-1 w-56 bg-white rounded-lg shadow-xl border border-[#E2E2DA] p-1 z-50 animate-in fade-in zoom-in-95 duration-100"
              onMouseLeave={() => setShowThemeMenu(false)}
            >
              <div className="px-2.5 py-1 text-[10px] font-bold text-[#8A8A7E] uppercase tracking-wider">
                Edition Theme
              </div>
              {(Object.keys(THEMES) as TextbookTheme[]).map((tKey) => {
                const th = THEMES[tKey];
                const isSelected = config.theme === tKey;
                return (
                  <button
                    key={tKey}
                    onClick={() => {
                      onChangeConfig({ ...config, theme: tKey });
                      setShowThemeMenu(false);
                    }}
                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded text-left transition-colors cursor-pointer ${
                      isSelected ? 'bg-[#9A3412]/10 text-[#9A3412] font-semibold' : 'hover:bg-[#F6F5F0] text-[#2A2A24]'
                    }`}
                  >
                    <div className="flex items-center gap-2 truncate">
                      <div
                        className="w-2.5 h-2.5 rounded-full border border-black/10 shrink-0"
                        style={{ backgroundColor: th.primaryColor }}
                      />
                      <span className="truncate">{th.name}</span>
                    </div>
                    {isSelected && <Check className="w-3.5 h-3.5 text-[#9A3412] shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Font Pair Selector */}
        <select
          value={config.fontFamily}
          onChange={(e) => onChangeConfig({ ...config, fontFamily: e.target.value as any })}
          className="bg-white border border-[#DCDCD4] rounded-md px-2 py-1 text-xs text-[#1C1C1A] focus:outline-none focus:border-[#9A3412] shadow-xs cursor-pointer font-serif"
        >
          {FONT_PAIRS.map((fp) => (
            <option key={fp.id} value={fp.id}>
              {fp.name}
            </option>
          ))}
        </select>

        {/* Layout Segmented Group */}
        <div className="inline-flex p-0.5 rounded-md bg-[#EAE8E2] border border-[#DDDCD4]">
          <button
            onClick={() => onChangeConfig({ ...config, columnLayout: 'two-column' })}
            className={`px-2 py-0.5 rounded text-xs transition-all cursor-pointer ${
              config.columnLayout === 'two-column'
                ? 'bg-white text-[#1C1C1A] shadow-xs font-semibold'
                : 'text-[#66665E] hover:text-[#1C1C1A]'
            }`}
          >
            2-Col
          </button>
          <button
            onClick={() => onChangeConfig({ ...config, columnLayout: 'single-column' })}
            className={`px-2 py-0.5 rounded text-xs transition-all cursor-pointer ${
              config.columnLayout === 'single-column'
                ? 'bg-white text-[#1C1C1A] shadow-xs font-semibold'
                : 'text-[#66665E] hover:text-[#1C1C1A]'
            }`}
          >
            1-Col
          </button>
          <button
            onClick={() => onChangeConfig({ ...config, columnLayout: 'margin-layout' })}
            className={`px-2 py-0.5 rounded text-xs transition-all cursor-pointer ${
              config.columnLayout === 'margin-layout'
                ? 'bg-white text-[#1C1C1A] shadow-xs font-semibold'
                : 'text-[#66665E] hover:text-[#1C1C1A]'
            }`}
          >
            Margin
          </button>
        </div>

        {/* Alignment Segmented Group */}
        <div className="inline-flex rounded-md border border-[#DCDCD4] bg-white shadow-xs overflow-hidden">
          <button
            onClick={() => onChangeConfig({ ...config, textAlignment: 'justify' })}
            className={`p-1 transition-colors cursor-pointer ${
              config.textAlignment === 'justify' ? 'bg-[#9A3412]/10 text-[#9A3412]' : 'text-[#66665E] hover:bg-[#F6F5F0]'
            }`}
            title="Justified"
          >
            <AlignJustify className="w-3 h-3" />
          </button>
          <button
            onClick={() => onChangeConfig({ ...config, textAlignment: 'left' })}
            className={`p-1 transition-colors border-l border-[#DCDCD4] cursor-pointer ${
              config.textAlignment === 'left' ? 'bg-[#9A3412]/10 text-[#9A3412]' : 'text-[#66665E] hover:bg-[#F6F5F0]'
            }`}
            title="Left-Aligned"
          >
            <AlignLeft className="w-3 h-3" />
          </button>
        </div>

        {/* Citations Segmented Group */}
        <div className="inline-flex rounded-md border border-[#DCDCD4] bg-white shadow-xs overflow-hidden">
          <button
            onClick={() => {
              const isHidden = config.citationStyle === 'hidden';
              onChangeConfig({ ...config, citationStyle: isHidden ? 'superscript' : 'hidden' });
            }}
            className={`px-2 py-1 text-xs transition-colors cursor-pointer flex items-center gap-1 ${
              config.citationStyle !== 'hidden'
                ? 'bg-[#9A3412]/10 text-[#9A3412] font-semibold'
                : 'text-[#66665E] hover:bg-[#F6F5F0]'
            }`}
            title={config.citationStyle === 'hidden' ? 'Enable Citations' : 'Disable Citations'}
          >
            {config.citationStyle === 'hidden' ? (
              <EyeOff className="w-3 h-3 text-[#8A8A7E]" />
            ) : (
              <Eye className="w-3 h-3 text-[#9A3412]" />
            )}
            <span>{config.citationStyle === 'hidden' ? 'Citations Off' : 'Citations [1]'}</span>
          </button>
        </div>
      </div>

      {/* Right controls: Grouped Feature Toggles */}
      <div className="inline-flex p-0.5 rounded-md bg-[#EAE8E2] border border-[#DDDCD4]">
        <button
          onClick={() => onChangeConfig({ ...config, enableDropCap: !config.enableDropCap })}
          className={`px-2 py-0.5 rounded text-xs transition-all cursor-pointer ${
            config.enableDropCap
              ? 'bg-white text-[#9A3412] shadow-xs font-semibold'
              : 'text-[#66665E] hover:text-[#1C1C1A]'
          }`}
        >
          Drop Cap
        </button>

        <button
          onClick={() => onChangeConfig({ ...config, enableRunningHeader: !config.enableRunningHeader })}
          className={`px-2 py-0.5 rounded text-xs transition-all cursor-pointer ${
            config.enableRunningHeader
              ? 'bg-white text-[#9A3412] shadow-xs font-semibold'
              : 'text-[#66665E] hover:text-[#1C1C1A]'
          }`}
        >
          Header
        </button>

        <button
          onClick={() => onChangeConfig({ ...config, enableRunningFooter: !config.enableRunningFooter })}
          className={`px-2 py-0.5 rounded text-xs transition-all cursor-pointer ${
            config.enableRunningFooter
              ? 'bg-white text-[#9A3412] shadow-xs font-semibold'
              : 'text-[#66665E] hover:text-[#1C1C1A]'
          }`}
        >
          Footer
        </button>

        <button
          onClick={() => onChangeConfig({ ...config, showDecorators: !config.showDecorators })}
          className={`px-2 py-0.5 rounded text-xs transition-all cursor-pointer ${
            config.showDecorators
              ? 'bg-white text-[#9A3412] shadow-xs font-semibold'
              : 'text-[#66665E] hover:text-[#1C1C1A]'
          }`}
        >
          Ornaments
        </button>
      </div>
    </div>
  );
};
