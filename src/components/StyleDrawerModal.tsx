import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Palette,
  Type,
  LayoutGrid,
  Check,
  Bookmark,
  Trash2,
  RotateCcw,
  Heading,
  Droplets,
  PanelTop,
  FileText
} from 'lucide-react';
import {
  TextbookConfig,
  TextbookTheme,
  PageFormat,
  PageOrientation,
  PaperTone,
  TableStyle,
  FontPairId,
  StyleOverrides,
  StyleColors,
  HeadingStyleOverride,
  SavedStylePreset,
  RunningBarStyleOverride
} from '../types';
import { THEMES, FONT_PAIRS, PAGE_SPECS, PAPER_TONES, TABLE_STYLES } from '../utils/themeData';
import {
  DEFAULT_PAGE_MARGIN_MM,
  DEFAULT_WATERMARK,
  CALLOUT_TYPES,
  resolveDocumentStyle
} from '../utils/styleTokens';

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

const PRESET_STORAGE_KEY = 'pixelhint:style-presets:v1';

type InspectorTab = 'presets' | 'page' | 'text' | 'headings' | 'colours' | 'header';

const TABS: Array<{ id: InspectorTab; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'presets', label: 'Themes', icon: Palette },
  { id: 'page', label: 'Page', icon: LayoutGrid },
  { id: 'text', label: 'Text', icon: Type },
  { id: 'headings', label: 'Headings', icon: Heading },
  { id: 'colours', label: 'Colours', icon: Droplets },
  { id: 'header', label: 'Header', icon: PanelTop }
];

function normalizeHex(color: string | undefined, fallback: string): string {
  if (color && /^#[0-9a-fA-F]{6}$/.test(color)) return color;
  if (fallback && /^#[0-9a-fA-F]{6}$/.test(fallback)) return fallback;
  return '#000000';
}

function pickPresetConfig(config: TextbookConfig): SavedStylePreset['config'] {
  return {
    theme: config.theme,
    pageFormat: config.pageFormat,
    pageOrientation: config.pageOrientation,
    columnLayout: config.columnLayout,
    fontFamily: config.fontFamily,
    fontSize: config.fontSize,
    paperTone: config.paperTone,
    tableStyle: config.tableStyle,
    citationStyle: config.citationStyle,
    enableDropCap: config.enableDropCap,
    enableRunningHeader: config.enableRunningHeader,
    enableRunningFooter: config.enableRunningFooter,
    enableSectionNumbers: config.enableSectionNumbers,
    textAlignment: config.textAlignment,
    showDecorators: config.showDecorators,
    styleOverrides: config.styleOverrides
  };
}

function loadPresets(): SavedStylePreset[] {
  try {
    const raw = window.localStorage.getItem(PRESET_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const Label: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider block mb-1.5">
    {children}
  </span>
);

const Section: React.FC<{ title?: string; children: React.ReactNode; className?: string }> = ({
  title,
  children,
  className = ''
}) => (
  <div className={className}>
    {title && <Label>{title}</Label>}
    {children}
  </div>
);

const ToggleRow: React.FC<{
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}> = ({ label, hint, checked, onChange }) => (
  <label className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-neutral-50 border border-neutral-200/80 cursor-pointer">
    <span>
      <span className="block text-xs font-semibold text-neutral-800">{label}</span>
      {hint && <span className="block text-[10px] text-neutral-400 mt-0.5">{hint}</span>}
    </span>
    <input
      type="checkbox"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      className="w-4 h-4 rounded accent-neutral-900 cursor-pointer shrink-0"
    />
  </label>
);

const PillChoice: React.FC<{
  options: Array<{ id: string; label: string }>;
  value: string;
  onChange: (id: string) => void;
  columns?: number;
}> = ({ options, value, onChange, columns = 2 }) => (
  <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
    {options.map((opt) => {
      const selected = opt.id === value;
      return (
        <button
          key={opt.id}
          type="button"
          onClick={() => onChange(opt.id)}
          className={`px-2.5 py-2 rounded-xl border text-xs transition-all cursor-pointer active:scale-95 ${
            selected
              ? 'bg-neutral-950 text-white border-neutral-950 font-bold shadow-xs'
              : 'bg-white hover:bg-neutral-50 text-neutral-700 border-neutral-200'
          }`}
        >
          {opt.label}
        </button>
      );
    })}
  </div>
);

const ColorField: React.FC<{
  label: string;
  value: string | undefined;
  fallback: string;
  onChange: (value: string | undefined) => void;
}> = ({ label, value, fallback, onChange }) => {
  const effective = value || fallback;
  const hex = normalizeHex(effective, fallback);
  return (
    <div className="flex items-center justify-between gap-2 py-1.5">
      <span className="text-xs text-neutral-700 flex-1 min-w-0 truncate">{label}</span>
      <div className="flex items-center gap-1.5 shrink-0">
        {value && (
          <button
            type="button"
            onClick={() => onChange(undefined)}
            title={`Reset to theme (${fallback})`}
            className="p-1 text-neutral-400 hover:text-neutral-700 rounded cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
          </button>
        )}
        <span
          className="w-5 h-5 rounded-md border border-black/15 shadow-2xs shrink-0"
          style={{ backgroundColor: effective }}
        />
        <input
          type="color"
          value={hex}
          onChange={(e) => onChange(e.target.value)}
          aria-label={label}
          className="w-7 h-7 rounded cursor-pointer border border-neutral-200 bg-white p-0.5"
        />
        <input
          type="text"
          value={value ?? ''}
          placeholder={fallback}
          onChange={(e) => onChange(e.target.value.trim() || undefined)}
          className="w-[78px] text-[11px] font-mono px-1.5 py-1 rounded-md border border-neutral-200 bg-white text-neutral-700 focus:outline-none focus:border-neutral-400"
        />
      </div>
    </div>
  );
};

const NumberField: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (value: number) => void;
}> = ({ label, value, min, max, step = 1, unit = '', onChange }) => (
  <label className="flex flex-col gap-1">
    <span className="text-[10px] font-semibold text-neutral-500">{label}</span>
    <div className="flex items-center gap-1">
      <input
        type="number"
        value={Number.isFinite(value) ? Number(value.toFixed(2)) : ''}
        min={min}
        max={max}
        step={step}
        onChange={(e) => {
          const n = parseFloat(e.target.value);
          if (Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n)));
        }}
        className="w-full text-xs px-2 py-1.5 rounded-lg border border-neutral-200 bg-white text-neutral-800 focus:outline-none focus:border-neutral-500"
      />
      {unit && <span className="text-[10px] text-neutral-400 w-6 shrink-0">{unit}</span>}
    </div>
  </label>
);

const HeadingEditor: React.FC<{
  title: string;
  value: HeadingStyleOverride | undefined;
  resolved: { size: number; color: string; weight: number; align: string; uppercase: boolean; letterSpacing: number };
  onChange: (patch: Partial<HeadingStyleOverride>) => void;
  onReset: () => void;
}> = ({ title, value, resolved, onChange, onReset }) => {
  const hasOverride = Boolean(value && Object.keys(value).length > 0);
  return (
    <div className="rounded-xl border border-neutral-200 p-3 space-y-2.5 bg-white">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-neutral-800">{title}</span>
        {hasOverride && (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1 text-[10px] text-neutral-500 hover:text-neutral-900 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" /> Reset
          </button>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <NumberField
          label="Size"
          value={resolved.size}
          min={9}
          max={64}
          step={0.5}
          unit="px"
          onChange={(v) => onChange({ size: v })}
        />
        <NumberField
          label="Weight"
          value={resolved.weight}
          min={300}
          max={900}
          step={100}
          onChange={(v) => onChange({ weight: v })}
        />
        <NumberField
          label="Letter spacing"
          value={resolved.letterSpacing}
          min={-0.08}
          max={0.3}
          step={0.005}
          unit="em"
          onChange={(v) => onChange({ letterSpacing: v })}
        />
        <label className="flex flex-col gap-1">
          <span className="text-[10px] font-semibold text-neutral-500">Align</span>
          <select
            value={resolved.align}
            onChange={(e) => onChange({ align: e.target.value as HeadingStyleOverride['align'] })}
            className="w-full text-xs px-2 py-[7px] rounded-lg border border-neutral-200 bg-white text-neutral-800"
          >
            <option value="left">Left</option>
            <option value="center">Center</option>
            <option value="right">Right</option>
          </select>
        </label>
      </div>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-semibold text-neutral-500">Colour</span>
          <input
            type="color"
            value={normalizeHex(value?.color || resolved.color, '#000000')}
            onChange={(e) => onChange({ color: e.target.value })}
            className="w-7 h-7 rounded cursor-pointer border border-neutral-200 bg-white p-0.5"
          />
          {value?.color && (
            <button
              type="button"
              onClick={() => onChange({ color: undefined })}
              className="text-[10px] text-neutral-400 hover:text-neutral-700 cursor-pointer"
            >
              theme
            </button>
          )}
        </div>
        <label className="inline-flex items-center gap-1.5 text-[11px] text-neutral-700 cursor-pointer">
          <input
            type="checkbox"
            checked={resolved.uppercase}
            onChange={(e) => onChange({ uppercase: e.target.checked })}
            className="w-3.5 h-3.5 accent-neutral-900 cursor-pointer"
          />
          UPPERCASE
        </label>
      </div>
    </div>
  );
};

export const StyleDrawerModal: React.FC<StyleDrawerModalProps> = ({
  isOpen,
  onClose,
  config,
  onChangeConfig
}) => {
  const [activeTab, setActiveTab] = useState<InspectorTab>('presets');
  const [presets, setPresets] = useState<SavedStylePreset[]>([]);
  const [presetName, setPresetName] = useState('');

  useEffect(() => {
    if (isOpen) setPresets(loadPresets());
  }, [isOpen]);

  const resolved = useMemo(() => resolveDocumentStyle(config), [config]);

  if (!isOpen) return null;

  const currentTheme = resolved.theme;
  const overrides: StyleOverrides = config.styleOverrides || {};
  const colors: StyleColors = overrides.colors || {};
  const pageMargin = { ...DEFAULT_PAGE_MARGIN_MM, ...(overrides.pageMargin || {}) };
  const watermark = { ...DEFAULT_WATERMARK, ...(overrides.watermark || {}) };

  const handleUpdate = (patch: Partial<TextbookConfig>) => {
    onChangeConfig({ ...config, ...patch });
  };

  const updateOverrides = (patch: Partial<StyleOverrides>) => {
    handleUpdate({ styleOverrides: { ...overrides, ...patch } });
  };

  const updateColors = (patch: Partial<StyleColors>) => {
    updateOverrides({ colors: { ...colors, ...patch } });
  };

  const updateHeading = (
    key: 'chapterTitle' | 'heading1' | 'heading2' | 'heading3',
    patch: Partial<HeadingStyleOverride>
  ) => {
    updateOverrides({ [key]: { ...(overrides[key] || {}), ...patch } });
  };

  const resetHeading = (key: 'chapterTitle' | 'heading1' | 'heading2' | 'heading3') => {
    const next = { ...overrides };
    delete next[key];
    updateOverrides(next);
  };

  const updateRunningBar = (key: 'header' | 'footer', patch: Partial<RunningBarStyleOverride>) => {
    updateOverrides({ [key]: { ...(overrides[key] || {}), ...patch } });
  };

  const updateWatermark = (patch: Partial<typeof DEFAULT_WATERMARK>) => {
    updateOverrides({ watermark: { ...(overrides.watermark || {}), ...patch } });
  };

  const resetAllOverrides = () => handleUpdate({ styleOverrides: {} });

  const handleSavePreset = () => {
    const name = presetName.trim() || `Preset ${presets.length + 1}`;
    const preset: SavedStylePreset = {
      id: `preset-${Date.now()}`,
      name,
      savedAt: Date.now(),
      config: pickPresetConfig(config)
    };
    const next = [preset, ...presets].slice(0, 30);
    setPresets(next);
    setPresetName('');
    try {
      window.localStorage.setItem(PRESET_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // storage may be unavailable (private mode); preset still usable this session
    }
  };

  const handleApplyPreset = (preset: SavedStylePreset) => {
    onChangeConfig({ ...config, ...preset.config });
  };

  const handleDeletePreset = (id: string) => {
    const next = presets.filter((p) => p.id !== id);
    setPresets(next);
    try {
      window.localStorage.setItem(PRESET_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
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
        className="relative w-full sm:w-[450px] bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-neutral-200 z-10 max-h-[88vh] sm:max-h-[86vh] sm:mt-6 flex flex-col overflow-hidden animate-in slide-in-from-bottom-4 sm:slide-in-from-top-2 sm:zoom-in-95 duration-150 pointer-events-auto"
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
              Design &amp; Typography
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
        <div className="px-3 pt-2.5 pb-2 flex gap-1 border-b border-neutral-100 bg-neutral-50/70 shrink-0 overflow-x-auto">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex-1 min-w-[62px] py-1.5 px-2 rounded-lg text-[11px] font-semibold flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-white text-neutral-950 shadow-xs border border-neutral-200/80 font-bold'
                    : 'text-neutral-500 hover:text-neutral-900 border border-transparent'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Content Area */}
        <div className="p-5 overflow-y-auto overscroll-contain flex-1 space-y-5 text-neutral-800">
          {/* TAB: THEMES & PRESETS */}
          {activeTab === 'presets' && (
            <div className="space-y-5">
              <Section title={`Curated Themes (${Object.keys(THEMES).length})`}>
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
                            paperTone: defaults?.paperTone || 'warm-ivory',
                            styleOverrides: {}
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
              </Section>

              <Section title="Saved Presets (this browser)">
                <div className="flex gap-2 mb-2">
                  <input
                    type="text"
                    value={presetName}
                    onChange={(e) => setPresetName(e.target.value)}
                    placeholder="Preset name (e.g. Exam Handbook)"
                    className="flex-1 text-xs px-3 py-2 rounded-xl border border-neutral-200 bg-white focus:outline-none focus:border-neutral-500"
                  />
                  <button
                    type="button"
                    onClick={handleSavePreset}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-neutral-900 text-white text-xs font-semibold hover:bg-neutral-800 cursor-pointer"
                  >
                    <Bookmark className="w-3.5 h-3.5" /> Save
                  </button>
                </div>
                {presets.length === 0 ? (
                  <p className="text-[11px] text-neutral-400">
                    Save your current theme + all visual tweaks and reuse them later.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {presets.map((preset) => (
                      <div
                        key={preset.id}
                        className="flex items-center gap-2 p-2 rounded-xl border border-neutral-200 bg-white"
                      >
                        <button
                          type="button"
                          onClick={() => handleApplyPreset(preset)}
                          className="flex-1 text-left text-xs font-semibold text-neutral-800 hover:text-neutral-950 cursor-pointer truncate"
                        >
                          {preset.name}
                          <span className="block text-[10px] font-normal text-neutral-400">
                            {THEMES[preset.config.theme]?.name || preset.config.theme}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeletePreset(preset.id)}
                          title="Delete preset"
                          className="p-1.5 text-neutral-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </Section>

              {overrides && Object.keys(overrides).length > 0 && (
                <button
                  type="button"
                  onClick={resetAllOverrides}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-neutral-200 text-xs font-semibold text-neutral-600 hover:text-neutral-900 hover:bg-neutral-50 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Reset all visual overrides to theme defaults
                </button>
              )}
            </div>
          )}

          {/* TAB: PAGE */}
          {activeTab === 'page' && (
            <div className="space-y-4">
              <Section title="Page Size & Orientation">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-2">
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
                <PillChoice
                  value={config.pageOrientation || 'portrait'}
                  onChange={(id) => handleUpdate({ pageOrientation: id as PageOrientation })}
                  options={[
                    { id: 'portrait', label: 'Portrait' },
                    { id: 'landscape', label: 'Landscape' }
                  ]}
                />
              </Section>

              <Section title="Page Margins (mm)">
                <div className="grid grid-cols-4 gap-2">
                  <NumberField
                    label="Top"
                    value={pageMargin.top}
                    min={5}
                    max={60}
                    step={0.5}
                    onChange={(v) => updateOverrides({ pageMargin: { ...pageMargin, top: v } })}
                  />
                  <NumberField
                    label="Right"
                    value={pageMargin.right}
                    min={5}
                    max={60}
                    step={0.5}
                    onChange={(v) => updateOverrides({ pageMargin: { ...pageMargin, right: v } })}
                  />
                  <NumberField
                    label="Bottom"
                    value={pageMargin.bottom}
                    min={5}
                    max={60}
                    step={0.5}
                    onChange={(v) => updateOverrides({ pageMargin: { ...pageMargin, bottom: v } })}
                  />
                  <NumberField
                    label="Left"
                    value={pageMargin.left}
                    min={5}
                    max={60}
                    step={0.5}
                    onChange={(v) => updateOverrides({ pageMargin: { ...pageMargin, left: v } })}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => updateOverrides({ pageMargin: undefined })}
                  className="mt-2 text-[10px] text-neutral-500 hover:text-neutral-900 cursor-pointer"
                >
                  Reset margins to default (12.7 mm / 14.8 mm)
                </button>
              </Section>

              <Section title="Paper Tone">
                <div className="grid grid-cols-2 gap-2">
                  {PAPER_TONES.map((pt) => {
                    const isSelected = (config.paperTone || 'warm-ivory') === pt.id && !colors.pageBg;
                    return (
                      <button
                        key={pt.id}
                        type="button"
                        onClick={() => {
                          updateColors({ pageBg: undefined });
                          handleUpdate({ paperTone: pt.id as PaperTone });
                        }}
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
              </Section>

              <Section>
                <div className="rounded-xl border border-neutral-200 px-3 py-1.5">
                  <ColorField
                    label="Custom page background"
                    value={colors.pageBg}
                    fallback={resolved.pageBg}
                    onChange={(v) => updateColors({ pageBg: v })}
                  />
                </div>
              </Section>

              <Section title="Columns & Alignment">
                <div className="grid grid-cols-2 gap-3 mb-3">
                  <div>
                    <Label>Print columns</Label>
                    <div className="flex rounded-xl bg-neutral-100 p-1 border border-neutral-200">
                      {(['single-column', 'two-column'] as const).map((col) => (
                        <button
                          key={col}
                          type="button"
                          onClick={() => handleUpdate({ columnLayout: col })}
                          className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                            config.columnLayout === col
                              ? 'bg-white text-neutral-950 shadow-xs font-bold'
                              : 'text-neutral-500 hover:text-neutral-900'
                          }`}
                        >
                          {col === 'single-column' ? '1 Column' : '2 Column'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <Label>Text alignment</Label>
                    <div className="flex rounded-xl bg-neutral-100 p-1 border border-neutral-200">
                      {(['justify', 'left'] as const).map((al) => (
                        <button
                          key={al}
                          type="button"
                          onClick={() => handleUpdate({ textAlignment: al })}
                          className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                            config.textAlignment === al
                              ? 'bg-white text-neutral-950 shadow-xs font-bold'
                              : 'text-neutral-500 hover:text-neutral-900'
                          }`}
                        >
                          {al === 'justify' ? 'Justify' : 'Left'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <Label>Table style</Label>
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
              </Section>

              <Section title="Switches">
                <div className="space-y-2">
                  <ToggleRow
                    label="Chapter drop cap"
                    checked={config.enableDropCap}
                    onChange={(v) => handleUpdate({ enableDropCap: v })}
                  />
                  <ToggleRow
                    label="Auto section numbers (1.1, 1.2)"
                    checked={config.enableSectionNumbers}
                    onChange={(v) => handleUpdate({ enableSectionNumbers: v })}
                  />
                  <ToggleRow
                    label="Chapter decorators"
                    hint="Fine rules and accents around the chapter badge"
                    checked={config.showDecorators}
                    onChange={(v) => handleUpdate({ showDecorators: v })}
                  />
                </div>
              </Section>
            </div>
          )}

          {/* TAB: TEXT */}
          {activeTab === 'text' && (
            <div className="space-y-4">
              <Section title="Body Font">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => updateOverrides({ bodyFont: undefined })}
                    className={`p-2.5 rounded-xl border text-left text-xs transition-all cursor-pointer ${
                      !overrides.bodyFont
                        ? 'bg-neutral-950 text-white border-neutral-950 font-bold'
                        : 'bg-white hover:bg-neutral-50 border-neutral-200 text-neutral-700'
                    }`}
                  >
                    Theme default
                    <span className={`block text-[10px] font-normal ${!overrides.bodyFont ? 'text-neutral-300' : 'text-neutral-400'}`}>
                      Follows the selected theme / font pairing
                    </span>
                  </button>
                  {FONT_PAIRS.map((fp) => {
                    const isSelected = overrides.bodyFont === fp.id;
                    return (
                      <button
                        key={fp.id}
                        type="button"
                        onClick={() => updateOverrides({ bodyFont: fp.id as FontPairId })}
                        className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer active:scale-[0.98] flex items-center justify-between gap-2 ${
                          isSelected
                            ? 'bg-neutral-950 text-white border-neutral-950 shadow-xs font-bold'
                            : 'bg-white hover:bg-neutral-50 border-neutral-200 text-neutral-800'
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="block text-xs font-bold truncate">{fp.name}</span>
                          <span className={`block text-[10px] truncate ${isSelected ? 'text-neutral-300' : 'text-neutral-400'}`}>
                            {fp.body}
                          </span>
                        </span>
                        {isSelected && <Check className="w-4 h-4 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </Section>

              <Section title="Body Type Scale">
                <div className="grid grid-cols-2 gap-2 mb-2">
                  <NumberField
                    label="Body size"
                    value={overrides.bodyFontSize ?? resolved.bodyFontSize}
                    min={9}
                    max={24}
                    step={0.5}
                    unit="px"
                    onChange={(v) => updateOverrides({ bodyFontSize: v })}
                  />
                  <NumberField
                    label="Line height"
                    value={overrides.bodyLineHeight ?? resolved.bodyLineHeight}
                    min={1.1}
                    max={2.2}
                    step={0.05}
                    onChange={(v) => updateOverrides({ bodyLineHeight: v })}
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(['sm', 'base', 'lg'] as const).map((sz) => {
                    const isSelected =
                      !overrides.bodyFontSize && config.fontSize === sz;
                    return (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => {
                          handleUpdate({
                            fontSize: sz,
                            styleOverrides: { ...overrides, bodyFontSize: undefined, bodyLineHeight: undefined }
                          });
                        }}
                        className={`py-2 px-2 text-[11px] font-semibold rounded-xl border text-center transition-all cursor-pointer active:scale-95 ${
                          isSelected
                            ? 'bg-neutral-950 text-white border-neutral-950 shadow-sm'
                            : 'bg-white hover:bg-neutral-50 border-neutral-200 text-neutral-700'
                        }`}
                      >
                        {sz === 'sm' ? 'Compact 12.5' : sz === 'base' ? 'Standard 14' : 'Large 15.5'}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-2 rounded-xl border border-neutral-200 px-3 py-1.5">
                  <ColorField
                    label="Body text colour"
                    value={overrides.bodyTextColor}
                    fallback="#262626"
                    onChange={(v) => updateOverrides({ bodyTextColor: v })}
                  />
                </div>
              </Section>

              <Section title="Heading Font">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => updateOverrides({ headingFont: undefined })}
                    className={`p-2.5 rounded-xl border text-left text-xs transition-all cursor-pointer ${
                      !overrides.headingFont
                        ? 'bg-neutral-950 text-white border-neutral-950 font-bold'
                        : 'bg-white hover:bg-neutral-50 border-neutral-200 text-neutral-700'
                    }`}
                  >
                    Theme default
                    <span className={`block text-[10px] font-normal ${!overrides.headingFont ? 'text-neutral-300' : 'text-neutral-400'}`}>
                      Follows the selected theme / font pairing
                    </span>
                  </button>
                  {FONT_PAIRS.map((fp) => {
                    const isSelected = overrides.headingFont === fp.id;
                    return (
                      <button
                        key={fp.id}
                        type="button"
                        onClick={() => updateOverrides({ headingFont: fp.id as FontPairId })}
                        className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer active:scale-[0.98] flex items-center justify-between gap-2 ${
                          isSelected
                            ? 'bg-neutral-950 text-white border-neutral-950 shadow-xs font-bold'
                            : 'bg-white hover:bg-neutral-50 border-neutral-200 text-neutral-800'
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="block text-xs font-bold truncate">{fp.name}</span>
                          <span className={`block text-[10px] truncate ${isSelected ? 'text-neutral-300' : 'text-neutral-400'}`}>
                            {fp.header}
                          </span>
                        </span>
                        {isSelected && <Check className="w-4 h-4 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </Section>

              <Section title="Citation Markers">
                <PillChoice
                  value={config.citationStyle || 'superscript'}
                  onChange={(id) => handleUpdate({ citationStyle: id as TextbookConfig['citationStyle'] })}
                  options={[
                    { id: 'superscript', label: 'Superscript [1]' },
                    { id: 'bracket', label: 'Inline [1]' },
                    { id: 'pill', label: 'Badge Pill' },
                    { id: 'hidden', label: 'Hidden' }
                  ]}
                />
              </Section>
            </div>
          )}

          {/* TAB: HEADINGS */}
          {activeTab === 'headings' && (
            <div className="space-y-3">
              <HeadingEditor
                title="Chapter Title"
                value={overrides.chapterTitle}
                resolved={resolved.chapterTitle}
                onChange={(patch) => updateHeading('chapterTitle', patch)}
                onReset={() => resetHeading('chapterTitle')}
              />
              <HeadingEditor
                title="Heading 1"
                value={overrides.heading1}
                resolved={resolved.heading1}
                onChange={(patch) => updateHeading('heading1', patch)}
                onReset={() => resetHeading('heading1')}
              />
              <HeadingEditor
                title="Heading 2"
                value={overrides.heading2}
                resolved={resolved.heading2}
                onChange={(patch) => updateHeading('heading2', patch)}
                onReset={() => resetHeading('heading2')}
              />
              <HeadingEditor
                title="Heading 3 / Subheading"
                value={overrides.heading3}
                resolved={resolved.heading3}
                onChange={(patch) => updateHeading('heading3', patch)}
                onReset={() => resetHeading('heading3')}
              />
            </div>
          )}

          {/* TAB: COLOURS */}
          {activeTab === 'colours' && (
            <div className="space-y-4">
              <Section title="Core Palette">
                <div className="rounded-xl border border-neutral-200 px-3 py-1 divide-y divide-neutral-100">
                  <ColorField label="Primary (headings, rules)" value={colors.primary} fallback={THEMES[config.theme].primaryColor} onChange={(v) => updateColors({ primary: v })} />
                  <ColorField label="Secondary (accents)" value={colors.secondary} fallback={THEMES[config.theme].secondaryColor} onChange={(v) => updateColors({ secondary: v })} />
                  <ColorField label="Accent" value={colors.accent} fallback={THEMES[config.theme].accentColor} onChange={(v) => updateColors({ accent: v })} />
                  <ColorField label="Card background" value={colors.cardBg} fallback={THEMES[config.theme].cardBgColor} onChange={(v) => updateColors({ cardBg: v })} />
                  <ColorField label="Borders & rules" value={colors.border} fallback={THEMES[config.theme].borderColor} onChange={(v) => updateColors({ border: v })} />
                  <ColorField label="Badge background" value={colors.badgeBg} fallback={THEMES[config.theme].badgeBg} onChange={(v) => updateColors({ badgeBg: v })} />
                  <ColorField label="Badge text" value={colors.badgeText} fallback={THEMES[config.theme].badgeText} onChange={(v) => updateColors({ badgeText: v })} />
                </div>
              </Section>

              <Section title="Callout Blocks">
                <div className="rounded-xl border border-neutral-200 px-3 py-1 divide-y divide-neutral-100">
                  <ColorField label="Callout background" value={colors.calloutBg} fallback={THEMES[config.theme].cardBgColor} onChange={(v) => updateColors({ calloutBg: v })} />
                  <ColorField label="Callout border" value={colors.calloutBorder} fallback={THEMES[config.theme].primaryColor} onChange={(v) => updateColors({ calloutBorder: v })} />
                  <ColorField label="Callout title & icon" value={colors.calloutTitle} fallback={THEMES[config.theme].primaryColor} onChange={(v) => updateColors({ calloutTitle: v })} />
                </div>
                <p className="text-[10px] text-neutral-400 mt-1.5">
                  Applies to all {CALLOUT_TYPES.length} callout types; leave a field empty to keep per-type theme colours.
                </p>
              </Section>
            </div>
          )}

          {/* TAB: HEADER & FOOTER */}
          {activeTab === 'header' && (
            <div className="space-y-4">
              <Section title="Running Header">
                <div className="space-y-2">
                  <ToggleRow
                    label="Show running header"
                    checked={config.enableRunningHeader}
                    onChange={(v) => handleUpdate({ enableRunningHeader: v })}
                  />
                  <ToggleRow
                    label="Show page number"
                    checked={resolved.header.showPageNumber}
                    onChange={(v) => updateRunningBar('header', { showPageNumber: v })}
                  />
                  <input
                    type="text"
                    value={overrides.header?.text ?? ''}
                    onChange={(e) => updateRunningBar('header', { text: e.target.value || undefined })}
                    placeholder="Custom header label (blank = auto chapter label)"
                    className="w-full text-xs px-3 py-2 rounded-xl border border-neutral-200 bg-white focus:outline-none focus:border-neutral-500"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <NumberField
                      label="Header size"
                      value={resolved.header.fontSize}
                      min={7}
                      max={16}
                      step={0.5}
                      unit="px"
                      onChange={(v) => updateRunningBar('header', { fontSize: v })}
                    />
                    <div className="flex items-end gap-2 pb-1">
                      <span className="text-[10px] text-neutral-500 pb-1">Colour</span>
                      <input
                        type="color"
                        value={normalizeHex(overrides.header?.color, resolved.header.color)}
                        onChange={(e) => updateRunningBar('header', { color: e.target.value })}
                        className="w-7 h-7 rounded cursor-pointer border border-neutral-200 bg-white p-0.5"
                      />
                      <span className="text-[10px] text-neutral-500 pb-1">Rule</span>
                      <input
                        type="color"
                        value={normalizeHex(overrides.header?.borderColor, resolved.header.borderColor)}
                        onChange={(e) => updateRunningBar('header', { borderColor: e.target.value })}
                        className="w-7 h-7 rounded cursor-pointer border border-neutral-200 bg-white p-0.5"
                      />
                    </div>
                  </div>
                </div>
              </Section>

              <Section title="Running Footer">
                <div className="space-y-2">
                  <ToggleRow
                    label="Show running footer"
                    checked={config.enableRunningFooter}
                    onChange={(v) => handleUpdate({ enableRunningFooter: v })}
                  />
                  <ToggleRow
                    label="Show page number"
                    checked={resolved.footer.showPageNumber}
                    onChange={(v) => updateRunningBar('footer', { showPageNumber: v })}
                  />
                  <input
                    type="text"
                    value={overrides.footer?.note ?? ''}
                    onChange={(e) => updateRunningBar('footer', { note: e.target.value || undefined })}
                    placeholder="Footer centre note (blank = Textbook Edition)"
                    className="w-full text-xs px-3 py-2 rounded-xl border border-neutral-200 bg-white focus:outline-none focus:border-neutral-500"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <NumberField
                      label="Footer size"
                      value={resolved.footer.fontSize}
                      min={7}
                      max={16}
                      step={0.5}
                      unit="px"
                      onChange={(v) => updateRunningBar('footer', { fontSize: v })}
                    />
                    <div className="flex items-end gap-2 pb-1">
                      <span className="text-[10px] text-neutral-500 pb-1">Colour</span>
                      <input
                        type="color"
                        value={normalizeHex(overrides.footer?.color, resolved.footer.color)}
                        onChange={(e) => updateRunningBar('footer', { color: e.target.value })}
                        className="w-7 h-7 rounded cursor-pointer border border-neutral-200 bg-white p-0.5"
                      />
                      <span className="text-[10px] text-neutral-500 pb-1">Rule</span>
                      <input
                        type="color"
                        value={normalizeHex(overrides.footer?.borderColor, resolved.footer.borderColor)}
                        onChange={(e) => updateRunningBar('footer', { borderColor: e.target.value })}
                        className="w-7 h-7 rounded cursor-pointer border border-neutral-200 bg-white p-0.5"
                      />
                    </div>
                  </div>
                </div>
              </Section>

              <Section title="Text Watermark">
                <div className="space-y-2">
                  <ToggleRow
                    label="Enable watermark"
                    hint="Printed on every page and included in the PDF"
                    checked={watermark.enabled}
                    onChange={(v) => updateWatermark({ enabled: v })}
                  />
                  <input
                    type="text"
                    value={watermark.text}
                    onChange={(e) => updateWatermark({ text: e.target.value })}
                    placeholder="DRAFT"
                    className="w-full text-xs px-3 py-2 rounded-xl border border-neutral-200 bg-white focus:outline-none focus:border-neutral-500"
                  />
                  <div className="grid grid-cols-3 gap-2">
                    <NumberField
                      label="Size"
                      value={watermark.size}
                      min={18}
                      max={220}
                      step={2}
                      unit="px"
                      onChange={(v) => updateWatermark({ size: v })}
                    />
                    <NumberField
                      label="Opacity"
                      value={watermark.opacity}
                      min={0.02}
                      max={0.65}
                      step={0.02}
                      onChange={(v) => updateWatermark({ opacity: v })}
                    />
                    <NumberField
                      label="Angle"
                      value={watermark.angle}
                      min={-90}
                      max={90}
                      step={1}
                      unit="°"
                      onChange={(v) => updateWatermark({ angle: v })}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-semibold text-neutral-500">Colour</span>
                      <input
                        type="color"
                        value={normalizeHex(watermark.color, '#6b7280')}
                        onChange={(e) => updateWatermark({ color: e.target.value })}
                        className="w-7 h-7 rounded cursor-pointer border border-neutral-200 bg-white p-0.5"
                      />
                    </div>
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-neutral-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={watermark.tiled}
                        onChange={(e) => updateWatermark({ tiled: e.target.checked })}
                        className="w-3.5 h-3.5 accent-neutral-900 cursor-pointer"
                      />
                      Tile across page
                    </label>
                  </div>
                </div>
              </Section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
