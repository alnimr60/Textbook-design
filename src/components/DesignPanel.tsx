import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  ChevronDown,
  Search,
  Palette,
  Type,
  LayoutGrid,
  Check,
  Bookmark,
  Pencil,
  Trash2,
  RotateCcw,
  Heading,
  Droplets,
  PanelTop,
  FileText,
  StickyNote,
  Plus,
  ArrowUpToLine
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
  LayoutSettings,
  StyleColors,
  HeadingStyleOverride,
  SavedStylePreset,
  RunningBarStyleOverride,
  BoxSettings,
  BuiltinBoxSetting,
  CustomCalloutBox,
  CalloutColorSet,
  BlockTypeChoice,
  CalloutType,
  ParsedBlock
} from '../types';
import { THEMES, FONT_PAIRS, PAGE_SPECS, PAPER_TONES, TABLE_STYLES } from '../utils/themeData';
import {
  DEFAULT_PAGE_MARGIN_MM,
  DEFAULT_WATERMARK,
  CALLOUT_TYPES,
  resolveDocumentStyle,
  type ResolvedCalloutStyle
} from '../utils/styleTokens';
import {
  BUILTIN_BOX_LABELS,
  CALLOUT_TYPE_ORDER,
  DEFAULT_BOX_TRIGGERS,
  LEGACY_EXCLUDED_LABELS,
  buildBoxMenu,
  makeCustomBoxId,
  resolveCalloutConfig
} from '../utils/calloutRules';
import {
  QUICK_SETS_EVENT,
  QUICK_SET_SCOPES,
  QUICK_SET_SCOPE_LABELS,
  applyQuickSet,
  createQuickSet,
  doesSetMatchLook,
  isSameLook,
  loadQuickSetState,
  parseQuickSetsFile,
  saveQuickSetState,
  serializeQuickSets,
  sliceConfig,
  summarizeQuickSet,
  type QuickSet,
  type QuickSetScope,
  type QuickSetState
} from '../utils/quickSets';
import { createDefaultConfig } from '../utils/chapterStorage';
import { resolveLayoutSettings } from '../utils/layoutRules';
import { STARTER_LOOKS, type StarterLook } from '../utils/starterLooks';

export type DesignTab = 'theme' | 'page' | 'text' | 'headings' | 'boxes' | 'header';

export interface DesignPanelProps {
  config: TextbookConfig;
  onChangeConfig: (newConfig: TextbookConfig) => void;
  activeTab: DesignTab;
  onActiveTabChange: (tab: DesignTab) => void;
  /** Block currently selected on the page; its settings card is pinned at the top of the panel. */
  selectedBlock?: ParsedBlock | null;
  onApplySelectedType?: (choice: BlockTypeChoice) => void;
  onClearSelection?: () => void;
  /** Page-break flags for the selected block (new page before it, keep with next). */
  onUpdateSelectedBlock?: (patch: Partial<ParsedBlock>) => void;
  /** Opens the file picker to put a new picture in the selected image block. */
  onReplaceImage?: (blockId: string) => void;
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

const TABS: Array<{ id: DesignTab; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'theme', label: 'Theme', icon: Palette },
  { id: 'page', label: 'Page', icon: LayoutGrid },
  { id: 'text', label: 'Text', icon: Type },
  { id: 'headings', label: 'Headings', icon: Heading },
  { id: 'boxes', label: 'Boxes', icon: StickyNote },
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
    styleOverrides: config.styleOverrides,
    boxes: config.boxes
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
  <label className="flex items-center justify-between gap-3 p-2.5 min-h-[44px] rounded-xl bg-neutral-50 border border-neutral-200/80 cursor-pointer">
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
          className={`min-h-[44px] sm:min-h-0 px-2.5 py-2 rounded-xl border text-[13px] sm:text-xs transition-all cursor-pointer active:scale-95 ${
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
            className="p-2 sm:p-1 text-neutral-400 hover:text-neutral-700 rounded cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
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
          className="w-9 h-9 sm:w-7 sm:h-7 rounded cursor-pointer border border-neutral-200 bg-white p-0.5"
        />
        <input
          type="text"
          value={value ?? ''}
          placeholder={fallback}
          onChange={(e) => onChange(e.target.value.trim() || undefined)}
          className="w-[78px] min-h-[44px] sm:min-h-0 text-[11px] font-mono px-1.5 py-1 rounded-md border border-neutral-200 bg-white text-neutral-700 focus:outline-none focus:border-neutral-400"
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
        className="w-full min-h-[44px] sm:min-h-0 text-xs px-2 py-1.5 rounded-lg border border-neutral-200 bg-white text-neutral-800 focus:outline-none focus:border-neutral-500"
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

const BoxColorRow: React.FC<{
  colors: CalloutColorSet | undefined;
  resolved: ResolvedCalloutStyle;
  onChange: (patch: Partial<CalloutColorSet>) => void;
  onReset: () => void;
}> = ({ colors, resolved, onChange, onReset }) => {
  const hasOverride = Boolean(colors && (colors.bg || colors.border || colors.titleColor));
  const fields: Array<{ key: 'bg' | 'border' | 'titleColor'; label: string; fallback: string }> = [
    { key: 'bg', label: 'Background', fallback: resolved.bg },
    { key: 'border', label: 'Border', fallback: resolved.border },
    { key: 'titleColor', label: 'Title & icon', fallback: resolved.titleColor }
  ];
  return (
    <div className="rounded-lg border border-neutral-200 bg-neutral-50/60 p-2">
      <div className="grid grid-cols-3 gap-2">
        {fields.map((f) => (
          <label key={f.key} className="flex flex-col gap-1 text-[10px] font-semibold text-neutral-500">
            {f.label}
            <span className="flex items-center gap-1">
              <input
                type="color"
                value={normalizeHex(colors?.[f.key], f.fallback)}
                onChange={(e) => onChange({ [f.key]: e.target.value } as Partial<CalloutColorSet>)}
                className="w-7 h-7 rounded cursor-pointer border border-neutral-200 bg-white p-0.5 shrink-0"
                aria-label={`${f.label} colour`}
              />
              <span className="text-[9px] font-mono text-neutral-400 truncate">
                {colors?.[f.key] ? colors[f.key]!.toUpperCase() : 'Theme'}
              </span>
            </span>
          </label>
        ))}
      </div>
      {hasOverride && (
        <button
          type="button"
          onClick={onReset}
          className="mt-2 text-[10px] font-semibold text-neutral-500 hover:text-neutral-900 underline decoration-dotted cursor-pointer"
        >
          Use theme colours again
        </button>
      )}
    </div>
  );
};

const BuiltinBoxCard: React.FC<{
  type: CalloutType;
  setting: BuiltinBoxSetting | undefined;
  resolvedStyle: ResolvedCalloutStyle;
  onUpdate: (patch: Partial<BuiltinBoxSetting>) => void;
  onUpdateColors: (patch: Partial<CalloutColorSet>) => void;
  onResetColors: () => void;
}> = ({ type, setting, resolvedStyle, onUpdate, onUpdateColors, onResetColors }) => {
  const isLegacy = type === 'so-what';
  const triggerSet = setting?.triggers;
  const enabled = setting?.enabled === false
    ? false
    : isLegacy
    ? setting?.enabled === true || (triggerSet !== undefined && triggerSet.length > 0)
    : true;
  const [titleDraft, setTitleDraft] = useState(setting?.title || '');
  const [triggerDraft, setTriggerDraft] = useState((triggerSet ?? DEFAULT_BOX_TRIGGERS[type]).join(', '));
  const triggersKey = (triggerSet ?? DEFAULT_BOX_TRIGGERS[type]).join('\u0001');

  useEffect(() => {
    setTitleDraft(setting?.title || '');
  }, [setting?.title]);

  useEffect(() => {
    setTriggerDraft(triggersKey.split('\u0001').join(', '));
  }, [triggersKey]);

  const commitTriggers = () => {
    const list = triggerDraft
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    if (list.join('\u0001') !== triggersKey) onUpdate({ triggers: list });
  };

  const defaultTitle = BUILTIN_BOX_LABELS[type];
  const triggerCount = (triggerSet ?? DEFAULT_BOX_TRIGGERS[type]).length;

  return (
    <div
      className={`rounded-xl border p-3 space-y-2 transition-colors ${
        enabled ? 'border-neutral-200 bg-white' : 'border-neutral-200 bg-neutral-50/70'
      }`}
      data-box-card={type}
    >
      <div className="flex items-center justify-between gap-2">
        <label className="flex items-center gap-2 cursor-pointer min-w-0">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => onUpdate({ enabled: e.target.checked })}
            className="w-4 h-4 accent-neutral-900 cursor-pointer shrink-0"
            aria-label={`Enable ${defaultTitle} box`}
          />
          <span className="text-xs font-bold text-neutral-900 truncate">{defaultTitle}</span>
          {isLegacy && (
            <span className="text-[9px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-neutral-100 text-neutral-500 shrink-0">
              Optional
            </span>
          )}
        </label>
        <span className="text-[10px] text-neutral-400 shrink-0">{triggerCount} triggers</span>
      </div>

      {!enabled && (
        <p className="text-[10px] text-neutral-500">
          {isLegacy
            ? 'Off by default. Switch it on to box lines like “So what?” or “THE “SO WHAT?” FACTOR: …”.'
            : 'Off: these labels stay plain text (you can still apply this box by hand from a block’s type tag).'}
        </p>
      )}

      <div className="space-y-1.5">
        <label className="block">
          <span className="text-[10px] font-semibold text-neutral-500">Title (blank = show the typed label)</span>
          <input
            type="text"
            value={titleDraft}
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={() => {
              const next = titleDraft.trim();
              if (next !== (setting?.title || '')) onUpdate({ title: next || undefined });
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur();
            }}
            placeholder={defaultTitle}
            className="mt-1 w-full text-xs px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white focus:outline-none focus:border-neutral-500"
          />
        </label>
        <label className="block">
          <span className="text-[10px] font-semibold text-neutral-500">Trigger words (comma separated)</span>
          <input
            type="text"
            value={triggerDraft}
            onChange={(e) => setTriggerDraft(e.target.value)}
            onBlur={commitTriggers}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur();
            }}
            placeholder={DEFAULT_BOX_TRIGGERS[type].join(', ')}
            className="mt-1 w-full text-xs px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white focus:outline-none focus:border-neutral-500"
          />
        </label>
      </div>

      <BoxColorRow
        colors={setting?.colors}
        resolved={resolvedStyle}
        onChange={onUpdateColors}
        onReset={onResetColors}
      />
    </div>
  );
};

const CustomBoxCard: React.FC<{
  box: CustomCalloutBox;
  resolvedStyle: ResolvedCalloutStyle;
  onUpdate: (patch: Partial<CustomCalloutBox>) => void;
  onUpdateColors: (patch: Partial<CalloutColorSet>) => void;
  onResetColors: () => void;
  onRemove: () => void;
}> = ({ box, resolvedStyle, onUpdate, onUpdateColors, onResetColors, onRemove }) => {
  const [titleDraft, setTitleDraft] = useState(box.title);
  const [triggerDraft, setTriggerDraft] = useState(box.triggers.join(', '));
  const triggersKey = box.triggers.join('\u0001');

  useEffect(() => {
    setTitleDraft(box.title);
  }, [box.title]);

  useEffect(() => {
    setTriggerDraft(triggersKey.split('\u0001').join(', '));
  }, [triggersKey]);

  const commitTitle = () => {
    const next = titleDraft.trim() || box.title;
    if (next !== box.title) onUpdate({ title: next });
  };

  const commitTriggers = () => {
    const list = triggerDraft
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    if (list.join('\u0001') !== triggersKey) onUpdate({ triggers: list.length > 0 ? list : [box.title] });
  };

  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3 space-y-2" data-custom-box-card={box.id}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700">Custom box</span>
        <button
          type="button"
          onClick={onRemove}
          title="Delete this custom box"
          className="inline-flex items-center gap-1 text-[10px] font-semibold text-neutral-500 hover:text-rose-600 cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" /> Delete
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="text-[10px] font-semibold text-neutral-500">Box title</span>
          <input
            type="text"
            value={titleDraft}
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={commitTitle}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur();
            }}
            className="mt-1 w-full text-xs px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white focus:outline-none focus:border-neutral-500"
          />
        </label>
        <label className="block">
          <span className="text-[10px] font-semibold text-neutral-500">Look (icon)</span>
          <select
            value={box.baseType}
            onChange={(e) => onUpdate({ baseType: e.target.value as CalloutType })}
            className="mt-1 w-full text-xs px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white focus:outline-none focus:border-neutral-500 cursor-pointer"
          >
            {CALLOUT_TYPE_ORDER.map((t) => (
              <option key={t} value={t}>
                {BUILTIN_BOX_LABELS[t]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="block">
        <span className="text-[10px] font-semibold text-neutral-500">Trigger words (comma separated)</span>
        <input
          type="text"
          value={triggerDraft}
          onChange={(e) => setTriggerDraft(e.target.value)}
          onBlur={commitTriggers}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur();
          }}
          className="mt-1 w-full text-xs px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white focus:outline-none focus:border-neutral-500"
        />
      </label>
      <BoxColorRow
        colors={box.colors}
        resolved={resolvedStyle}
        onChange={onUpdateColors}
        onReset={onResetColors}
      />
    </div>
  );
};

const AddCustomBoxForm: React.FC<{
  onAdd: (draft: { title: string; triggers: string; baseType: CalloutType }) => void;
}> = ({ onAdd }) => {
  const [title, setTitle] = useState('');
  const [triggers, setTriggers] = useState('');
  const [baseType, setBaseType] = useState<CalloutType>('note');

  const canAdd = title.trim().length > 0 || triggers.trim().length > 0;

  const handleAdd = () => {
    if (!canAdd) return;
    onAdd({ title, triggers, baseType });
    setTitle('');
    setTriggers('');
    setBaseType('note');
  };

  return (
    <div className="rounded-xl border border-dashed border-neutral-300 p-3 space-y-2 bg-neutral-50/50">
      <div className="text-[11px] font-bold text-neutral-700">Add your own box</div>
      <div className="grid grid-cols-2 gap-2">
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Box title (e.g. Exam trap)"
          className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white focus:outline-none focus:border-neutral-500"
          aria-label="New box title"
        />
        <select
          value={baseType}
          onChange={(e) => setBaseType(e.target.value as CalloutType)}
          className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white focus:outline-none focus:border-neutral-500 cursor-pointer"
          aria-label="New box look"
        >
          {CALLOUT_TYPE_ORDER.map((t) => (
            <option key={t} value={t}>
              {BUILTIN_BOX_LABELS[t]} look
            </option>
          ))}
        </select>
      </div>
      <input
        type="text"
        value={triggers}
        onChange={(e) => setTriggers(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') handleAdd();
        }}
        placeholder="Trigger words, comma separated (e.g. exam trap, common trap)"
        className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white focus:outline-none focus:border-neutral-500"
        aria-label="New box trigger words"
      />
      <button
        type="button"
        onClick={handleAdd}
        disabled={!canAdd}
        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-neutral-900 text-white text-xs font-semibold hover:bg-neutral-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
      >
        <Plus className="w-3.5 h-3.5" /> Add box
      </button>
      <p className="text-[10px] text-neutral-400">
        The box appears in every block’s type menu and boxes matching lines that start with one of its trigger words.
      </p>
    </div>
  );
};

interface TypePickerOption {
  id: string;
  label: string;
  group: 'Text' | 'Boxes' | 'Custom boxes' | 'My quick sets';
  description: string;
}

const TEXT_PICKER_OPTIONS: TypePickerOption[] = [
  { id: 'paragraph', label: 'Paragraph', group: 'Text', description: 'Normal body text' },
  { id: 'heading-1', label: 'Heading 1', group: 'Text', description: 'Largest section title' },
  { id: 'heading-2', label: 'Heading 2', group: 'Text', description: 'Section subtitle' },
  { id: 'heading-3', label: 'Heading 3', group: 'Text', description: 'Small subsection title' },
  { id: 'quote', label: 'Quote', group: 'Text', description: 'Indented quotation' }
];

const TYPE_PICKER_GROUPS: TypePickerOption['group'][] = ['Text', 'Boxes', 'Custom boxes', 'My quick sets'];

const TypePicker: React.FC<{
  value: string;
  boxMenu: Array<{ id: string; label: string; group: string; description: string }>;
  quickSets: QuickSet[];
  activeQuickSetId: string | null;
  onSelect: (choice: BlockTypeChoice) => void;
  onApplyQuickSet: (set: QuickSet) => void;
}> = ({ value, boxMenu, quickSets, activeQuickSetId, onSelect, onApplyQuickSet }) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  const options: TypePickerOption[] = [
    ...TEXT_PICKER_OPTIONS,
    ...boxMenu.map((opt) => ({
      id: opt.id,
      label: opt.label,
      group: (opt.group === 'Custom boxes' ? 'Custom boxes' : 'Boxes') as TypePickerOption['group'],
      description: opt.description
    })),
    ...quickSets.map((set) => ({
      id: `quick:${set.id}`,
      label: set.name,
      group: 'My quick sets' as const,
      description: summarizeQuickSet(set)
    }))
  ];
  const current = options.find((opt) => opt.id === value);
  const needle = query.trim().toLowerCase();
  const filtered = needle
    ? options.filter((opt) =>
        `${opt.label} ${opt.description} ${opt.group}`.toLowerCase().includes(needle)
      )
    : options;

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Change selected block type"
        className="w-full text-left text-xs px-2.5 py-2 rounded-lg border border-neutral-200 bg-white hover:border-neutral-400 flex items-center justify-between gap-2 cursor-pointer"
      >
        <span className="truncate font-semibold text-neutral-900">{current?.label || 'Choose type'}</span>
        <ChevronDown className="w-3.5 h-3.5 shrink-0 text-neutral-500" />
      </button>

      {open && (
        <div className="absolute left-0 right-0 mt-1 z-50 rounded-xl bg-white border border-neutral-200 shadow-2xl overflow-hidden">
          <div className="flex items-center gap-1.5 px-2.5 py-2 border-b border-neutral-100">
            <Search className="w-3.5 h-3.5 shrink-0 text-neutral-400" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search types…"
              aria-label="Search types"
              className="flex-1 min-w-0 text-xs outline-none bg-transparent"
            />
          </div>
          <div role="listbox" className="max-h-64 overflow-y-auto py-1">
            {filtered.length === 0 && (
              <div className="px-3 py-2 text-[11px] text-neutral-400">No matching type</div>
            )}
            {TYPE_PICKER_GROUPS.map((group) => {
              const groupItems = filtered.filter((opt) => opt.group === group);
              if (groupItems.length === 0) return null;
              return (
                <div key={group}>
                  <div className="px-3 pt-2 pb-1 text-[9px] font-bold uppercase tracking-wider text-neutral-400">
                    {group}
                  </div>
                  {groupItems.map((opt) => {
                    const active =
                      opt.group === 'My quick sets'
                        ? opt.id === `quick:${activeQuickSetId}`
                        : opt.id === value;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onClick={() => {
                          if (opt.id.startsWith('quick:')) {
                            const set = quickSets.find((s) => `quick:${s.id}` === opt.id);
                            if (set) onApplyQuickSet(set);
                          } else {
                            onSelect(opt.id as BlockTypeChoice);
                          }
                          setOpen(false);
                        }}
                        className={`w-full text-left px-3 py-1.5 flex items-start justify-between gap-2 hover:bg-neutral-50 cursor-pointer ${
                          active ? 'bg-sky-50' : ''
                        }`}
                      >
                        <span className="min-w-0">
                          <span
                            className={`block truncate text-xs ${
                              active ? 'font-bold text-neutral-950' : 'font-medium text-neutral-800'
                            }`}
                          >
                            {opt.label}
                          </span>
                          <span className="block text-[10px] text-neutral-500 truncate">{opt.description}</span>
                        </span>
                        {active && <Check className="w-3.5 h-3.5 text-sky-700 shrink-0 mt-0.5" />}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

function describeBlockKind(block: ParsedBlock): string {
  switch (block.type) {
    case 'callout': {
      const title = (block.title || BUILTIN_BOX_LABELS[block.calloutType || 'note'] || 'Box').trim();
      const base = block.calloutType || 'note';
      const baseLabel = BUILTIN_BOX_LABELS[base] || 'Box';
      return title.toUpperCase() === baseLabel.toUpperCase() ? `Box · ${baseLabel}` : `Box · ${title}`;
    }
    case 'paragraph':
    case 'lead-paragraph':
      return 'Paragraph';
    case 'heading-1':
      return 'Heading 1';
    case 'heading-2':
      return 'Heading 2';
    case 'heading-3':
      return 'Heading 3';
    case 'quote':
    case 'pullquote':
      return 'Quote';
    case 'list-unordered':
      return 'Bulleted list';
    case 'list-ordered':
      return 'Numbered list';
    case 'table':
      return 'Table';
    case 'question-mcq':
      return 'Multiple-choice question';
    case 'question-open':
      return 'Open question';
    case 'question-matching':
      return 'Matching question';
    default:
      return block.type.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  }
}

function describeBlockScope(block: ParsedBlock): string {
  if (block.type === 'callout') {
    const name = (block.title || BUILTIN_BOX_LABELS[block.calloutType || 'note'] || 'box').trim();
    return `Type changes this block only. Colours in Boxes apply to every “${name}” box in this document.`;
  }
  if (block.type === 'heading-1' || block.type === 'heading-2' || block.type === 'heading-3') {
    return 'Type changes this block only. Heading styles apply to every heading of that level.';
  }
  return 'Type changes this block only. Body text settings apply to the whole document.';
}

export const DesignPanel: React.FC<DesignPanelProps> = ({
  config,
  onChangeConfig,
  activeTab,
  onActiveTabChange,
  selectedBlock,
  onApplySelectedType,
  onClearSelection,
  onUpdateSelectedBlock,
  onReplaceImage
}) => {
  const [presets, setPresets] = useState<SavedStylePreset[]>([]);
  const [presetName, setPresetName] = useState('');
  const [quickSetState, setQuickSetState] = useState<QuickSetState>({ sets: [], activeId: null });
  const [renamingQuickSetId, setRenamingQuickSetId] = useState<string | null>(null);
  const [renameQuickSetName, setRenameQuickSetName] = useState('');
  const [scopeMenuOpen, setScopeMenuOpen] = useState(false);
  const [quickSetsOpen, setQuickSetsOpen] = useState(false);
  const [quickSetMessage, setQuickSetMessage] = useState('');
  const quickSetFileRef = useRef<HTMLInputElement>(null);
  const scopeMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setPresets(loadPresets());
    setQuickSetState(loadQuickSetState());
    const syncQuickSets = () => setQuickSetState(loadQuickSetState());
    window.addEventListener(QUICK_SETS_EVENT, syncQuickSets);
    return () => window.removeEventListener(QUICK_SETS_EVENT, syncQuickSets);
  }, []);

  useEffect(() => {
    if (!scopeMenuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (scopeMenuRef.current && !scopeMenuRef.current.contains(event.target as Node)) {
        setScopeMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setScopeMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [scopeMenuOpen]);

  const resolved = useMemo(() => resolveDocumentStyle(config), [config]);

  // Selecting a block jumps the panel to the tab that controls its kind.
  const selectedId = selectedBlock?.id || null;
  useEffect(() => {
    if (!selectedBlock) return;
    if (selectedBlock.type === 'callout') onActiveTabChange('boxes');
    else if (
      selectedBlock.type === 'heading-1' ||
      selectedBlock.type === 'heading-2' ||
      selectedBlock.type === 'heading-3'
    ) {
      onActiveTabChange('headings');
    } else {
      onActiveTabChange('text');
    }
    // Re-run when the selected block changes kind, so re-typing a block lands on its new tab.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, selectedBlock?.type]);

  const currentTheme = resolved.theme;
  const overrides: StyleOverrides = config.styleOverrides || {};
  const colors: StyleColors = overrides.colors || {};
  const pageMargin = { ...DEFAULT_PAGE_MARGIN_MM, ...(overrides.pageMargin || {}) };
  const watermark = { ...DEFAULT_WATERMARK, ...(overrides.watermark || {}) };

  const handleUpdate = (patch: Partial<TextbookConfig>) => {
    onChangeConfig({ ...config, ...patch });
  };

  const layoutSettings = resolveLayoutSettings(config);
  const updateLayout = (patch: Partial<LayoutSettings>) => {
    handleUpdate({ layout: { ...layoutSettings, ...patch } });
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

  const boxes: BoxSettings = config.boxes || {};
  const builtinBoxes = boxes.builtin || {};
  const customBoxes = boxes.custom || [];

  const updateBoxes = (patch: Partial<BoxSettings>) => {
    handleUpdate({ boxes: { ...boxes, ...patch } });
  };

  const updateBuiltinBox = (type: CalloutType, patch: Partial<BuiltinBoxSetting>) => {
    updateBoxes({
      builtin: {
        ...builtinBoxes,
        [type]: { ...(builtinBoxes[type] || {}), ...patch }
      }
    });
  };

  const updateBuiltinBoxColors = (type: CalloutType, patch: Partial<CalloutColorSet>) => {
    updateBuiltinBox(type, {
      colors: { ...(builtinBoxes[type]?.colors || {}), ...patch }
    });
  };

  const resetBuiltinBoxColors = (type: CalloutType) => {
    const next = { ...(builtinBoxes[type] || {}) };
    delete next.colors;
    updateBoxes({ builtin: { ...builtinBoxes, [type]: next } });
  };

  const updateCustomBox = (id: string, patch: Partial<CustomCalloutBox>) => {
    updateBoxes({
      custom: customBoxes.map((box) => (box.id === id ? { ...box, ...patch } : box))
    });
  };

  const updateCustomBoxColors = (id: string, patch: Partial<CalloutColorSet>) => {
    const box = customBoxes.find((b) => b.id === id);
    if (!box) return;
    updateCustomBox(id, { colors: { ...(box.colors || {}), ...patch } });
  };

  const resetCustomBoxColors = (id: string) => {
    const box = customBoxes.find((b) => b.id === id);
    if (!box) return;
    const next = { ...box };
    delete next.colors;
    updateCustomBox(id, next);
  };

  const removeCustomBox = (id: string) => {
    updateBoxes({ custom: customBoxes.filter((box) => box.id !== id) });
  };

  const addCustomBox = (draft: { title: string; triggers: string; baseType: CalloutType }) => {
    const triggers = draft.triggers
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    const title = draft.title.trim() || triggers[0] || 'Custom box';
    updateBoxes({
      custom: [
        ...customBoxes,
        {
          id: makeCustomBoxId(),
          title,
          triggers: triggers.length > 0 ? triggers : [title],
          baseType: draft.baseType
        }
      ]
    });
  };

  const hasBoxColorOverrides =
    Object.values(builtinBoxes).some((b) => b?.colors && Object.values(b.colors).some(Boolean)) ||
    customBoxes.some((b) => b.colors && Object.values(b.colors).some(Boolean));

  /**
   * Honest reset: clears visual overrides (colours, margins, heading tweaks, watermark,
   * all-box colours) and per-box colours. Keeps theme, page size, orientation, and the
   * user's box switches/titles/triggers/custom boxes.
   */
  const resetAllOverrides = () => {
    const nextBuiltin: Partial<Record<CalloutType, BuiltinBoxSetting>> = {};
    for (const key of Object.keys(builtinBoxes) as CalloutType[]) {
      const copy = { ...(builtinBoxes[key] || {}) };
      delete copy.colors;
      nextBuiltin[key] = copy;
    }
    const nextCustom = customBoxes.map((box) => {
      const copy = { ...box };
      delete copy.colors;
      return copy;
    });
    handleUpdate({
      styleOverrides: {},
      boxes: { ...boxes, builtin: nextBuiltin, custom: nextCustom }
    });
  };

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

  /* ------------------------------------------------------------------ */
  /* My quick sets: snapshots of the whole design, saved locally.        */
  /* ------------------------------------------------------------------ */

  const { sets: quickSets, activeId: activeQuickSetId } = quickSetState;
  const activeSet = activeQuickSetId
    ? quickSets.find((set) => set.id === activeQuickSetId) || null
    : null;
  const activeIsEdited = activeSet ? !doesSetMatchLook(config, activeSet) : false;
  const defaultIsActive = isSameLook(config, createDefaultConfig());

  const persistQuickSets = (next: QuickSetState) => {
    setQuickSetState(next);
    saveQuickSetState(next);
  };

  const quickSetPillClass = (active: boolean) =>
    `inline-flex items-center gap-1 max-w-[170px] min-h-[44px] sm:min-h-0 px-3 sm:px-2.5 py-1 rounded-full border text-[12px] sm:text-[11px] font-semibold cursor-pointer transition-colors ${
      active
        ? 'bg-neutral-950 text-white border-neutral-950'
        : 'bg-white text-neutral-700 border-neutral-200 hover:border-neutral-400 hover:text-neutral-950'
    }`;

  const handleSaveLook = (scope: QuickSetScope = 'all') => {
    const set = createQuickSet(config, quickSets, scope);
    persistQuickSets({ sets: [set, ...quickSets].slice(0, 20), activeId: set.id });
    setRenamingQuickSetId(set.id);
    setRenameQuickSetName(set.name);
    setScopeMenuOpen(false);
  };

  const handleApplyQuickSet = (set: QuickSet) => {
    onChangeConfig(applyQuickSet(config, set));
    persistQuickSets({ sets: quickSets, activeId: set.id });
  };

  const handleApplyDefault = () => {
    onChangeConfig(createDefaultConfig());
    persistQuickSets({ sets: quickSets, activeId: null });
  };

  const handleApplyStarterLook = (look: StarterLook) => {
    // A starter look is a whole design. Copy it so later edits never touch the starter.
    const copy = JSON.parse(JSON.stringify(look.config)) as TextbookConfig;
    onChangeConfig(copy);
    persistQuickSets({ sets: quickSets, activeId: null });
  };

  const handleUpdateQuickSet = (set: QuickSet) => {
    const updated: QuickSet = {
      ...set,
      savedAt: Date.now(),
      config: sliceConfig(config, set.scope)
    };
    persistQuickSets({
      sets: quickSets.map((s) => (s.id === set.id ? updated : s)),
      activeId: set.id
    });
  };

  const handleDeleteQuickSet = (id: string) => {
    persistQuickSets({
      sets: quickSets.filter((s) => s.id !== id),
      activeId: activeQuickSetId === id ? null : activeQuickSetId
    });
    if (renamingQuickSetId === id) setRenamingQuickSetId(null);
  };

  /** Team styles: download all saved sets as one small file. */
  const handleShareQuickSets = () => {
    if (quickSets.length === 0) return;
    const blob = new Blob([serializeQuickSets(quickSets)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'pixelhint-style-sets.json';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setQuickSetMessage('Style file downloaded. Send it to your team.');
  };

  /** Team styles: add sets from a file that a teammate sent. */
  const handleImportQuickSetsFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const existing = loadQuickSetState().sets;
      const added = parseQuickSetsFile(text, existing);
      if (added.length === 0) {
        setQuickSetMessage('These style sets are already in your list.');
        return;
      }
      persistQuickSets({ sets: [...added, ...existing].slice(0, 40), activeId: activeQuickSetId });
      setQuickSetMessage(
        added.length === 1 ? `Added “${added[0].name}” to your style sets.` : `Added ${added.length} style sets.`
      );
    } catch (error) {
      setQuickSetMessage(error instanceof Error ? error.message : 'Could not read this style file.');
    }
  };

  const startRenameQuickSet = (set: QuickSet) => {
    setRenamingQuickSetId(set.id);
    setRenameQuickSetName(set.name);
  };

  const commitRenameQuickSet = (id: string) => {
    const name = renameQuickSetName.trim();
    if (name) {
      persistQuickSets({
        sets: quickSets.map((s) => (s.id === id ? { ...s, name } : s)),
        activeId: activeQuickSetId
      });
    }
    setRenamingQuickSetId(null);
    setRenameQuickSetName('');
  };

  const selectedTypeValue = selectedBlock
    ? selectedBlock.type === 'callout'
      ? `box:${selectedBlock.calloutStyleId || selectedBlock.calloutType || 'note'}`
      : selectedBlock.type === 'lead-paragraph'
      ? 'paragraph'
      : selectedBlock.type
    : '';
  const blockMenu = buildBoxMenu(config.boxes);
  const selectedKindLabel = selectedBlock ? describeBlockKind(selectedBlock) : '';
  const selectedScopeHint = selectedBlock ? describeBlockScope(selectedBlock) : '';
  const hasVisualOverrides = Object.keys(overrides).length > 0 || hasBoxColorOverrides;

  return (
    <div className="flex flex-col h-full min-h-0 bg-white text-neutral-800 select-none">
      {/* Tab Navigation */}
      <div className="px-2.5 pt-2.5 pb-2 flex gap-1 border-b border-neutral-100 bg-neutral-50/70 shrink-0 overflow-x-auto">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onActiveTabChange(tab.id)}
              className={`flex-1 min-w-[60px] sm:min-w-[52px] min-h-[52px] sm:min-h-0 py-1.5 px-1.5 rounded-lg text-[10.5px] font-semibold flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer whitespace-nowrap ${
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
      <div className="p-4 overflow-y-auto overscroll-contain flex-1 space-y-4 text-neutral-800">
        {activeTab === 'theme' ? (
          <div className="rounded-xl border border-neutral-200 bg-neutral-50/70" data-quick-sets>
            <button
              type="button"
              onClick={() => setQuickSetsOpen((prev) => !prev)}
              aria-expanded={quickSetsOpen}
              className="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left cursor-pointer"
            >
              <span className="flex items-center gap-1.5 text-xs font-bold text-neutral-800">
                <Bookmark className="w-3.5 h-3.5" />
                Quick sets
                <span className="px-1.5 py-0.5 rounded-full bg-neutral-200/80 text-[10px] font-semibold text-neutral-600">
                  {quickSets.length}
                </span>
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-neutral-400 transition-transform ${quickSetsOpen ? 'rotate-180' : ''}`}
              />
            </button>
            {quickSetsOpen && (
            <div className="p-3 pt-2 space-y-2 border-t border-neutral-200/70">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">
              My quick sets
            </span>
            <div ref={scopeMenuRef} className="relative flex items-center">
              <button
                type="button"
                data-quick-set-save
                onClick={() => handleSaveLook('all')}
                title="Save the whole current look as a named set"
                className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 text-[11px] sm:text-[10px] font-semibold px-3 sm:px-2 py-1 rounded-l-full border border-r-0 border-neutral-300 bg-white text-neutral-700 hover:text-neutral-950 hover:border-neutral-400 cursor-pointer"
              >
                <Bookmark className="w-3 h-3" /> Save look
              </button>
              <button
                type="button"
                data-quick-set-save-part
                aria-label="Save only one part"
                aria-haspopup="menu"
                aria-expanded={scopeMenuOpen}
                title="Save only one part (for example Heading 1)"
                onClick={() => setScopeMenuOpen((open) => !open)}
                className="inline-flex items-center min-h-[44px] sm:min-h-0 px-2 sm:px-1 py-1 rounded-r-full border border-neutral-300 bg-white text-neutral-700 hover:text-neutral-950 hover:border-neutral-400 cursor-pointer"
              >
                <ChevronDown className="w-3 h-3" />
              </button>
              {scopeMenuOpen && (
                <div
                  role="menu"
                  aria-label="Save only one part"
                  data-quick-set-scope-menu
                  className="absolute right-0 top-full mt-1 z-50 w-48 max-h-[min(60dvh,340px)] overflow-y-auto overscroll-contain rounded-xl border border-neutral-200 bg-white shadow-xl py-1"
                >
                  <div className="px-3 pt-1 pb-1 text-[9px] font-bold uppercase tracking-wider text-neutral-400">
                    Save only…
                  </div>
                  {QUICK_SET_SCOPES.map((scope) => (
                    <button
                      key={scope}
                      type="button"
                      role="menuitem"
                      data-quick-set-scope={scope}
                      onClick={() => handleSaveLook(scope)}
                      className="w-full text-left px-3 py-2.5 sm:py-2 min-h-[44px] sm:min-h-0 text-[12px] sm:text-[11px] font-medium text-neutral-700 hover:bg-neutral-50 cursor-pointer"
                    >
                      {QUICK_SET_SCOPE_LABELS[scope]}
                    </button>
                  ))}
                  <p className="px-3 pt-1 pb-1 text-[9px] text-neutral-400 leading-snug">
                    A part changes only its own settings when you apply it.
                  </p>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              data-quick-set-default
              onClick={handleApplyDefault}
              title="Go back to the starting design"
              className={quickSetPillClass(defaultIsActive)}
            >
              Default
              {defaultIsActive && <Check className="w-3 h-3 shrink-0" />}
            </button>
            {quickSets.map((set) => {
              const active = set.id === activeQuickSetId;
              const matches = active ? !activeIsEdited : doesSetMatchLook(config, set);
              return (
                <button
                  key={set.id}
                  type="button"
                  data-quick-set-pill={set.name}
                  onClick={() => handleApplyQuickSet(set)}
                  title={`${summarizeQuickSet(set)} · Click to apply`}
                  className={quickSetPillClass(active)}
                >
                  <span className="truncate">{set.name}</span>
                  {matches && <Check className="w-3 h-3 shrink-0" />}
                </button>
              );
            })}
          </div>

          {quickSets.length === 0 && (
            <p className="text-[10px] text-neutral-500 leading-snug">
              Click Save look to keep the whole current design. Apply it to any chapter in one click.
            </p>
          )}

          <div className="flex flex-wrap items-center gap-1.5" data-quick-set-share>
            <button
              type="button"
              data-quick-set-share-download
              onClick={handleShareQuickSets}
              disabled={quickSets.length === 0}
              title="Download your style sets as a file to share with your team"
              className="px-2 py-1 rounded-full border border-neutral-300 bg-white text-[10px] font-semibold text-neutral-700 hover:text-neutral-950 hover:border-neutral-400 disabled:opacity-40 disabled:hover:border-neutral-300 cursor-pointer"
            >
              Share sets
            </button>
            <button
              type="button"
              data-quick-set-share-import
              onClick={() => quickSetFileRef.current?.click()}
              title="Add style sets from a file that a teammate sent"
              className="px-2 py-1 rounded-full border border-neutral-300 bg-white text-[10px] font-semibold text-neutral-700 hover:text-neutral-950 hover:border-neutral-400 cursor-pointer"
            >
              Import sets
            </button>
            <input
              ref={quickSetFileRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              aria-label="Import style sets file"
              onChange={handleImportQuickSetsFile}
            />
          </div>
          {quickSetMessage && (
            <p role="status" className="text-[10px] text-neutral-600 leading-snug">
              {quickSetMessage}
            </p>
          )}

          <div className="pt-2 border-t border-neutral-200/70" data-starter-looks>
            <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">
              Starter looks
            </span>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {STARTER_LOOKS.map((look) => {
                const active = isSameLook(config, look.config);
                return (
                  <button
                    key={look.id}
                    type="button"
                    data-starter-look={look.name}
                    onClick={() => handleApplyStarterLook(look)}
                    title={look.description}
                    className={quickSetPillClass(active)}
                  >
                    <span className="truncate">{look.name}</span>
                    {active && <Check className="w-3 h-3 shrink-0" />}
                  </button>
                );
              })}
            </div>
            <p className="mt-1 text-[10px] text-neutral-400 leading-snug">
              A starter look sets the whole design. You can change any part after you apply it.
            </p>
          </div>

          {activeSet && (
            <div
              className="rounded-xl border border-neutral-200 bg-white p-2"
              data-quick-set-active={activeSet.name}
            >
              {renamingQuickSetId === activeSet.id ? (
                <div className="flex items-center gap-1.5">
                  <input
                    autoFocus
                    value={renameQuickSetName}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setRenameQuickSetName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitRenameQuickSet(activeSet.id);
                      if (e.key === 'Escape') setRenamingQuickSetId(null);
                    }}
                    aria-label="Rename quick set"
                    className="flex-1 min-w-0 text-xs px-2 py-1 rounded-lg border border-neutral-200 bg-white focus:outline-none focus:border-neutral-500"
                  />
                  <button
                    type="button"
                    onClick={() => commitRenameQuickSet(activeSet.id)}
                    title="Save name"
                    aria-label={`Save name for ${activeSet.name}`}
                    className="p-1.5 text-neutral-600 hover:text-neutral-950 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setRenamingQuickSetId(null)}
                    title="Keep the old name"
                    aria-label={`Cancel rename for ${activeSet.name}`}
                    className="p-1.5 text-neutral-400 hover:text-neutral-950 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-neutral-900 truncate">
                      {activeSet.name}
                      {activeSet.scope !== 'all' && (
                        <span className="ml-1.5 text-[9px] font-bold uppercase tracking-wider text-sky-700">
                          {QUICK_SET_SCOPE_LABELS[activeSet.scope]}
                        </span>
                      )}
                      {activeIsEdited && (
                        <span className="ml-1.5 text-[9px] font-bold uppercase tracking-wider text-amber-600">
                          Edited
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-neutral-500 truncate">
                      {summarizeQuickSet(activeSet)}
                    </div>
                    {activeSet.scope !== 'all' && (
                      <div className="text-[10px] text-neutral-400 truncate">
                        Changes only {QUICK_SET_SCOPE_LABELS[activeSet.scope]}. Other settings stay.
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {activeIsEdited && (
                      <button
                        type="button"
                        data-quick-set-update={activeSet.name}
                        onClick={() => handleUpdateQuickSet(activeSet)}
                        title="Save the current design into this set"
                        className="px-2 py-1 rounded-lg bg-neutral-900 text-white text-[10px] font-semibold hover:bg-neutral-800 cursor-pointer"
                      >
                        Update
                      </button>
                    )}
                    <button
                      type="button"
                      data-quick-set-rename={activeSet.name}
                      onClick={() => startRenameQuickSet(activeSet)}
                      title="Rename set"
                      aria-label={`Rename ${activeSet.name}`}
                      className="p-1.5 text-neutral-500 hover:text-neutral-950 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      data-quick-set-delete={activeSet.name}
                      onClick={() => handleDeleteQuickSet(activeSet.id)}
                      title="Delete set"
                      aria-label={`Delete ${activeSet.name}`}
                      className="p-1.5 text-neutral-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
            </div>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              onActiveTabChange('theme');
              setQuickSetsOpen(true);
            }}
            className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50/70 text-xs font-semibold text-neutral-700 hover:text-neutral-950 hover:border-neutral-300 cursor-pointer"
          >
            <span className="flex items-center gap-1.5">
              <Bookmark className="w-3.5 h-3.5" />
              Quick sets
            </span>
            <span className="text-[11px] font-medium text-neutral-500">
              {quickSets.length} saved · Open Theme
            </span>
          </button>
        )}

        {selectedBlock && (
          <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-3 space-y-2" data-selected-block-card>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-sky-700">
                Selected block
              </span>
              <button
                type="button"
                onClick={onClearSelection}
                className="text-[10px] font-semibold px-2 py-0.5 rounded-full border border-sky-200 bg-white text-neutral-700 hover:text-neutral-950 hover:border-neutral-400 cursor-pointer"
              >
                Whole document
              </button>
            </div>
            <div className="text-sm font-bold text-neutral-900 truncate" title={selectedKindLabel}>
              {selectedKindLabel}
            </div>
            <div className="block">
              <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">Type</span>
              <div className="mt-1">
                <TypePicker
                  value={selectedTypeValue}
                  boxMenu={blockMenu}
                  quickSets={quickSets}
                  activeQuickSetId={activeQuickSetId}
                  onSelect={(choice) => onApplySelectedType?.(choice)}
                  onApplyQuickSet={handleApplyQuickSet}
                />
              </div>
            </div>
            {selectedBlock.type === 'image' && onUpdateSelectedBlock && (
              <div className="space-y-1.5 pt-1.5 border-t border-sky-100" data-image-fields>
                <label className="block">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">Alt text</span>
                  <input
                    type="text"
                    value={selectedBlock.imageAlt || ''}
                    onChange={(e) => onUpdateSelectedBlock({ imageAlt: e.target.value })}
                    placeholder="Describe the image for screen readers"
                    aria-label="Image alt text"
                    className="mt-1 w-full h-8 rounded-lg border border-neutral-200 bg-white px-2 text-xs text-neutral-900 outline-none focus:border-neutral-500"
                  />
                </label>
                <label className="block">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">Caption</span>
                  <input
                    type="text"
                    value={selectedBlock.imageCaption || ''}
                    onChange={(e) => onUpdateSelectedBlock({ imageCaption: e.target.value })}
                    placeholder="Text shown under the image"
                    aria-label="Image caption"
                    className="mt-1 w-full h-8 rounded-lg border border-neutral-200 bg-white px-2 text-xs text-neutral-900 outline-none focus:border-neutral-500"
                  />
                </label>
                {onReplaceImage && (
                  <button
                    type="button"
                    onClick={() => onReplaceImage(selectedBlock.id)}
                    data-testid="replace-image"
                    title="Pick a new picture. The alt text and caption stay."
                    className="w-full h-8 inline-flex items-center justify-center gap-1.5 rounded-lg border border-neutral-300 bg-white text-xs font-semibold text-neutral-700 hover:text-neutral-950 hover:border-neutral-500 cursor-pointer transition-colors"
                  >
                    <span>Replace image</span>
                  </button>
                )}
              </div>
            )}
            {onUpdateSelectedBlock && (
              <div className="space-y-1.5 pt-1.5 border-t border-sky-100" data-block-page-controls>
                <ToggleRow
                  label="Start on a new page"
                  hint="The preview shows the new page at once, and the PDF follows it."
                  checked={Boolean(selectedBlock.pageBreakBefore)}
                  onChange={(v) => onUpdateSelectedBlock({ pageBreakBefore: v || undefined })}
                />
                <ToggleRow
                  label="Keep with next block"
                  hint="Moves this block down if the start of the next block does not fit."
                  checked={Boolean(selectedBlock.keepWithNext)}
                  onChange={(v) => onUpdateSelectedBlock({ keepWithNext: v || undefined })}
                />
              </div>
            )}
            <p className="text-[10px] text-neutral-500 leading-snug">{selectedScopeHint}</p>
          </div>
        )}

        {/* TAB: THEME */}
        {activeTab === 'theme' && (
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

              {hasVisualOverrides && (
                <button
                  type="button"
                  onClick={resetAllOverrides}
                  title="Clears colour, margin, heading, watermark and box-colour tweaks. Keeps theme, page size and orientation."
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-neutral-200 text-xs font-semibold text-neutral-600 hover:text-neutral-900 hover:bg-neutral-50 cursor-pointer text-center"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" /> Reset visual overrides (colours, margins, headings &amp; box colours)
                </button>
              )}

              <Section title="Core Palette">
                <div className="rounded-xl border border-neutral-200 px-3 py-1 divide-y divide-neutral-100 bg-white">
                  <ColorField label="Primary (headings, rules)" value={colors.primary} fallback={THEMES[config.theme].primaryColor} onChange={(v) => updateColors({ primary: v })} />
                  <ColorField label="Secondary (accents)" value={colors.secondary} fallback={THEMES[config.theme].secondaryColor} onChange={(v) => updateColors({ secondary: v })} />
                  <ColorField label="Accent" value={colors.accent} fallback={THEMES[config.theme].accentColor} onChange={(v) => updateColors({ accent: v })} />
                  <ColorField label="Card background" value={colors.cardBg} fallback={THEMES[config.theme].cardBgColor} onChange={(v) => updateColors({ cardBg: v })} />
                  <ColorField label="Borders & rules" value={colors.border} fallback={THEMES[config.theme].borderColor} onChange={(v) => updateColors({ border: v })} />
                  <ColorField label="Badge background" value={colors.badgeBg} fallback={THEMES[config.theme].badgeBg} onChange={(v) => updateColors({ badgeBg: v })} />
                  <ColorField label="Badge text" value={colors.badgeText} fallback={THEMES[config.theme].badgeText} onChange={(v) => updateColors({ badgeText: v })} />
                </div>
              </Section>

              <Section title="All Boxes Fallback">
                <div className="rounded-xl border border-neutral-200 px-3 py-1 divide-y divide-neutral-100 bg-white">
                  <ColorField label="Box background" value={colors.calloutBg} fallback={THEMES[config.theme].cardBgColor} onChange={(v) => updateColors({ calloutBg: v })} />
                  <ColorField label="Box border" value={colors.calloutBorder} fallback={THEMES[config.theme].primaryColor} onChange={(v) => updateColors({ calloutBorder: v })} />
                  <ColorField label="Box title & icon" value={colors.calloutTitle} fallback={THEMES[config.theme].primaryColor} onChange={(v) => updateColors({ calloutTitle: v })} />
                </div>
                <p className="text-[10px] text-neutral-400 mt-1.5">
                  Used by any box without its own colour. Per-box colours live in the Boxes tab.
                </p>
              </Section>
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

              <Section title="Table of Contents">
                <ToggleRow
                  label="Automatic table of contents"
                  hint="Adds a contents list with page numbers and links at the start of the chapter"
                  checked={Boolean(config.showTableOfContents)}
                  onChange={(v) => handleUpdate({ showTableOfContents: v })}
                />
              </Section>

              <Section title="Title Page">
                <div className="space-y-2">
                  <ToggleRow
                    label="Add a title page"
                    hint="A front page with the title, subtitle and book or author name. No running bars and no page number."
                    checked={Boolean(config.showTitlePage)}
                    onChange={(v) => handleUpdate({ showTitlePage: v })}
                  />
                  {config.showTitlePage && (
                    <input
                      type="text"
                      value={config.titlePageName || ''}
                      onChange={(e) => handleUpdate({ titlePageName: e.target.value })}
                      placeholder="Book or author name"
                      aria-label="Book or author name"
                      className="w-full text-xs px-3 py-2 rounded-xl border border-neutral-200 bg-white focus:outline-none focus:border-neutral-500"
                    />
                  )}
                </div>
              </Section>

              <Section title="Back Page">
                <div className="space-y-2">
                  <ToggleRow
                    label="Add a closing page"
                    hint="For example About the author or Also by. Shows on its own page after the chapter."
                    checked={Boolean(config.backPageEnabled)}
                    onChange={(v) => handleUpdate({ backPageEnabled: v })}
                  />
                  {config.backPageEnabled && (
                    <>
                      <input
                        type="text"
                        value={config.backPageTitle || ''}
                        onChange={(e) => handleUpdate({ backPageTitle: e.target.value })}
                        placeholder="About the Author"
                        aria-label="Back page title"
                        className="w-full text-xs px-3 py-2 rounded-xl border border-neutral-200 bg-white focus:outline-none focus:border-neutral-500"
                      />
                      <textarea
                        value={config.backPageText || ''}
                        onChange={(e) => handleUpdate({ backPageText: e.target.value })}
                        placeholder="Write the closing text here. Leave a blank line for a new paragraph."
                        aria-label="Back page text"
                        rows={5}
                        className="w-full text-xs px-3 py-2 rounded-xl border border-neutral-200 bg-white focus:outline-none focus:border-neutral-500 resize-y"
                      />
                    </>
                  )}
                </div>
              </Section>

              <Section title="Scene-break Ornament">
                <PillChoice
                  value={config.dividerStyle || 'ornament'}
                  onChange={(id) => handleUpdate({ dividerStyle: id as TextbookConfig['dividerStyle'] })}
                  columns={3}
                  options={[
                    { id: 'ornament', label: '❦ Ornament' },
                    { id: 'stars', label: '✦ ✦ ✦ Stars' },
                    { id: 'dots', label: '• • • Dots' },
                    { id: 'rule', label: '— Rule' },
                    { id: 'blank', label: 'Blank' }
                  ]}
                />
                <p className="text-[10px] text-neutral-400 mt-1.5">
                  The mark used for divider blocks (scene breaks).
                </p>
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

              <Section title="Document Layout">
                <ToggleRow
                  label="Hide chapter heading"
                  hint="Removes the chapter label, title and subtitle from the first page. Good for a CV, a letter or a one-page handout."
                  checked={Boolean(config.hideChapterHeading)}
                  onChange={(v) => handleUpdate({ hideChapterHeading: v })}
                />
              </Section>

              <Section title="Facing Pages">
                <ToggleRow
                  label="Mirror margins on even pages"
                  hint="Swaps the left and right margins and running bars on left-hand pages, as in a bound book."
                  checked={Boolean(config.mirrorMargins)}
                  onChange={(v) => handleUpdate({ mirrorMargins: v })}
                />
                <ToggleRow
                  label="Start each chapter on a right-hand page"
                  hint="The book PDF adds a blank page when a chapter would start on a left-hand page."
                  checked={Boolean(config.chapterStartsRecto)}
                  onChange={(v) => handleUpdate({ chapterStartsRecto: v })}
                />
                <ToggleRow
                  label="Roman numerals on front matter"
                  hint="Title page and table of contents pages show i, ii, iii. The chapter text starts again at 1."
                  checked={Boolean(config.frontMatterRoman)}
                  onChange={(v) => handleUpdate({ frontMatterRoman: v })}
                />
              </Section>

              <Section title="Print House">
                <ToggleRow
                  label="Crop marks and bleed"
                  hint="Adds a bleed area around the trim size with crop marks, and sets the trim box for the printer."
                  checked={Boolean(config.printCropMarks)}
                  onChange={(v) => handleUpdate({ printCropMarks: v, printBleedMm: v ? config.printBleedMm ?? 3 : undefined })}
                />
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
                      {(
                        [
                          { id: 'single-column', label: '1 Col' },
                          { id: 'two-column', label: '2 Col' },
                          { id: 'margin-layout', label: 'Margin' }
                        ] as const
                      ).map((col) => (
                        <button
                          key={col.id}
                          type="button"
                          onClick={() => handleUpdate({ columnLayout: col.id })}
                          className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                            config.columnLayout === col.id
                              ? 'bg-white text-neutral-950 shadow-xs font-bold'
                              : 'text-neutral-500 hover:text-neutral-900'
                          }`}
                        >
                          {col.label}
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

              <Section title="Page Breaks & Fit">
                <div className="space-y-3">
                  <div>
                    <div className="flex items-center justify-between">
                      <Label>Page fill</Label>
                      <span className="text-xs font-bold text-neutral-900">{layoutSettings.pageFillPercent}%</span>
                    </div>
                    <input
                      type="range"
                      min={60}
                      max={100}
                      step={1}
                      value={layoutSettings.pageFillPercent}
                      onChange={(e) => updateLayout({ pageFillPercent: Number(e.target.value) })}
                      aria-label="Page fill percent"
                      className="w-full accent-neutral-900 cursor-pointer"
                    />
                    <p className="text-[10px] text-neutral-400 mt-1">
                      How much of the free page height gets text. Higher fills the page more. Lower leaves more blank space at the bottom.
                    </p>
                  </div>
                  <div className="space-y-2">
                    <ToggleRow
                      label="Keep heading with next block"
                      hint="Moves a heading down if the start of the next block does not fit."
                      checked={layoutSettings.keepHeadingsWithNext}
                      onChange={(v) => updateLayout({ keepHeadingsWithNext: v })}
                    />
                    <ToggleRow
                      label="Split long paragraphs"
                      hint="Lets one paragraph continue on the next page."
                      checked={layoutSettings.splitParagraphs}
                      onChange={(v) => updateLayout({ splitParagraphs: v })}
                    />
                    <ToggleRow
                      label="Avoid widows and orphans"
                      hint="Keeps at least two lines of a split paragraph on each page. Short paragraphs move whole."
                      checked={layoutSettings.avoidWidows}
                      onChange={(v) => updateLayout({ avoidWidows: v })}
                    />
                    <ToggleRow
                      label="Split long lists"
                      hint="Lets a list continue on the next page."
                      checked={layoutSettings.splitLists}
                      onChange={(v) => updateLayout({ splitLists: v })}
                    />
                    <ToggleRow
                      label="Split large hierarchy trees"
                      hint="Lets a tree continue on the next page."
                      checked={layoutSettings.splitTrees}
                      onChange={(v) => updateLayout({ splitTrees: v })}
                    />
                    <ToggleRow
                      label="Split long boxes"
                      hint="Lets a box or quote continue on the next page."
                      checked={layoutSettings.splitBoxes}
                      onChange={(v) => updateLayout({ splitBoxes: v })}
                    />
                    <ToggleRow
                      label="Split long tables"
                      hint="Lets a table continue on the next page and repeats the header row."
                      checked={layoutSettings.splitTables}
                      onChange={(v) => updateLayout({ splitTables: v })}
                    />
                    <ToggleRow
                      label="Split long questions"
                      hint="Lets question options or matching items continue on the next page."
                      checked={layoutSettings.splitQuestions}
                      onChange={(v) => updateLayout({ splitQuestions: v })}
                    />
                    <ToggleRow
                      label="Split long cards"
                      hint="Lets a stat, step or formula card continue on the next page."
                      checked={layoutSettings.splitCards}
                      onChange={(v) => updateLayout({ splitCards: v })}
                    />
                  </div>
                  <p className="text-[10px] text-neutral-400">
                    Turn a split rule off to keep that block on one page. If it does not fit, it moves to the next page. To force a new page before one block, select it and use “Start on a new page”.
                  </p>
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

          {/* TAB: BOXES */}
          {activeTab === 'boxes' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-neutral-200 bg-white p-3 space-y-2">
                <ToggleRow
                  label="Box any short label"
                  hint="A paragraph starting with “Label:” or “Label —” (1–4 words) becomes a styled box. Unknown labels become Note-style boxes titled with the typed label."
                  checked={boxes.autoBoxLabels !== false}
                  onChange={(v) => updateBoxes({ autoBoxLabels: v })}
                />
                <p className="text-[10px] text-neutral-400 leading-relaxed">
                  Words are kept exactly as typed. Old AI-study labels
                  ({LEGACY_EXCLUDED_LABELS.slice(0, 6).join(', ')}…) stay plain text until you
                  switch their box on or add them as your own box below.
                </p>
              </div>

              <Section title={`Built-in boxes (${CALLOUT_TYPE_ORDER.length})`}>
                <div className="space-y-2">
                  {CALLOUT_TYPE_ORDER.map((type) => (
                    <BuiltinBoxCard
                      key={type}
                      type={type}
                      setting={builtinBoxes[type]}
                      resolvedStyle={
                        resolved.calloutStyles[type] ||
                        resolved.calloutStyles.note || {
                          bg: currentTheme.cardBgColor,
                          border: currentTheme.primaryColor,
                          titleColor: currentTheme.primaryColor,
                          icon: ''
                        }
                      }
                      onUpdate={(patch) => updateBuiltinBox(type, patch)}
                      onUpdateColors={(patch) => updateBuiltinBoxColors(type, patch)}
                      onResetColors={() => resetBuiltinBoxColors(type)}
                    />
                  ))}
                </div>
              </Section>

              <Section title={`Your boxes (${customBoxes.length})`}>
                <div className="space-y-2 mb-2">
                  {customBoxes.map((box) => (
                    <CustomBoxCard
                      key={box.id}
                      box={box}
                      resolvedStyle={
                        resolved.calloutStyles[`custom:${box.id}`] ||
                        resolved.calloutStyles[box.baseType] ||
                        resolved.calloutStyles.note || {
                          bg: currentTheme.cardBgColor,
                          border: currentTheme.primaryColor,
                          titleColor: currentTheme.primaryColor,
                          icon: ''
                        }
                      }
                      onUpdate={(patch) => updateCustomBox(box.id, patch)}
                      onUpdateColors={(patch) => updateCustomBoxColors(box.id, patch)}
                      onResetColors={() => resetCustomBoxColors(box.id)}
                      onRemove={() => removeCustomBox(box.id)}
                    />
                  ))}
                </div>
                <AddCustomBoxForm onAdd={addCustomBox} />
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
                      label="Header height"
                      value={resolved.header.height}
                      min={0}
                      max={120}
                      step={1}
                      unit="px"
                      onChange={(v) => updateRunningBar('header', { height: v > 0 ? v : undefined })}
                    />
                    <p className="text-[10px] text-neutral-400 self-end pb-2">
                      0 = automatic height. A larger height adds blank space under the header.
                    </p>
                  </div>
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
                      label="Footer height"
                      value={resolved.footer.height}
                      min={0}
                      max={120}
                      step={1}
                      unit="px"
                      onChange={(v) => updateRunningBar('footer', { height: v > 0 ? v : undefined })}
                    />
                    <p className="text-[10px] text-neutral-400 self-end pb-2">
                      0 = automatic height. A larger height adds blank space above the footer.
                    </p>
                  </div>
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
            </div>
          )}
      </div>
    </div>
  );
};
