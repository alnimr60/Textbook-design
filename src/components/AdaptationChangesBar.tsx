import React, { useState, useMemo, useEffect } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Check,
  Eraser,
  Type,
  Layers,
  X
} from 'lucide-react';
import { AdaptationCategory, AdaptationItem, AdaptationReport, ContentMode } from '../types';

interface AdaptationChangesBarProps {
  activeMode: ContentMode;
  onSwitchMode: (mode: ContentMode) => void;
  adaptationReport?: AdaptationReport;
  hasText: boolean;
}

const CATEGORY_META: Record<
  AdaptationCategory,
  { label: string; shortLabel: string; stateWord: string; textTone: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  answers: {
    label: 'Answers Linked',
    shortLabel: 'answers',
    stateWord: 'Linked',
    textTone: 'text-emerald-700',
    Icon: Check
  },
  cleanup: {
    label: 'UI & AI Cleanup',
    shortLabel: 'cleaned',
    stateWord: 'Removed',
    textTone: 'text-amber-700',
    Icon: Eraser
  },
  headings: {
    label: 'Headings & Title',
    shortLabel: 'headings',
    stateWord: 'Refined',
    textTone: 'text-sky-700',
    Icon: Type
  },
  structure: {
    label: 'Structure & Dividers',
    shortLabel: 'structure',
    stateWord: 'Adjusted',
    textTone: 'text-neutral-700',
    Icon: Layers
  }
};

const CATEGORY_ORDER: AdaptationCategory[] = ['answers', 'cleanup', 'headings', 'structure'];

const ChangeLedgerRow: React.FC<{ item: AdaptationItem }> = ({ item }) => {
  const [isExpandedText, setIsExpandedText] = useState(false);
  const meta = CATEGORY_META[item.category];
  const Icon = meta.Icon;
  const isLongBefore = item.before.length > 170;
  const displayBefore = !isExpandedText && isLongBefore ? `${item.before.slice(0, 170).trimEnd()}…` : item.before;

  return (
    <div className="px-4 sm:px-6 py-3 space-y-2 hover:bg-neutral-50/70 transition-colors">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className={`inline-flex items-center gap-1 font-semibold whitespace-nowrap shrink-0 ${meta.textTone}`}>
            <Icon className="w-3 h-3 shrink-0" />
            <span>{meta.stateWord}</span>
          </span>
          <span className="text-neutral-300" aria-hidden="true">·</span>
          <span className="font-medium text-neutral-800 truncate">{item.actionLabel}</span>
          {item.contextRef && (
            <>
              <span className="text-neutral-300" aria-hidden="true">·</span>
              <span className="font-mono text-neutral-500 tabular-nums shrink-0">{item.contextRef}</span>
            </>
          )}
        </div>

        {isLongBefore && (
          <button
            type="button"
            onClick={() => setIsExpandedText(!isExpandedText)}
            className="text-[11px] font-medium text-neutral-500 hover:text-neutral-900 underline underline-offset-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isExpandedText ? 'Less' : 'Full text'}
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11.5px] leading-relaxed">
        <div className="rounded-md border border-neutral-200/80 bg-neutral-50 px-2.5 py-1.5 min-w-0">
          <div className="text-[10px] font-medium text-neutral-400 mb-0.5">Before</div>
          <div className="font-mono text-neutral-600 break-words">{displayBefore}</div>
        </div>

        <div className="rounded-md border border-neutral-200/80 bg-white px-2.5 py-1.5 min-w-0">
          <div className="text-[10px] font-medium text-neutral-400 mb-0.5">After</div>
          <div className="font-mono text-neutral-900 break-words">{item.after}</div>
        </div>
      </div>
    </div>
  );
};

export const AdaptationChangesBar: React.FC<AdaptationChangesBarProps> = ({
  activeMode,
  onSwitchMode,
  adaptationReport,
  hasText
}) => {
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [activeFilter, setActiveFilter] = useState<'all' | AdaptationCategory>('all');

  const totalCount = adaptationReport?.totalCount || 0;

  // Collapse drawer automatically when switching to verbatim or when there are zero changes
  useEffect(() => {
    if (activeMode !== 'adapted' || totalCount === 0) {
      setIsDrawerOpen(false);
    }
  }, [activeMode, totalCount]);

  // Reset category filter if selected category drops to 0 after editing text
  useEffect(() => {
    if (activeFilter !== 'all' && (!adaptationReport || adaptationReport.countsByCategory[activeFilter] === 0)) {
      setActiveFilter('all');
    }
  }, [activeFilter, adaptationReport]);

  const activeCategories = useMemo(() => {
    if (!adaptationReport) return [];
    return CATEGORY_ORDER.filter((cat) => adaptationReport.countsByCategory[cat] > 0);
  }, [adaptationReport]);

  const filteredItems = useMemo(() => {
    if (!adaptationReport) return [];
    if (activeFilter === 'all') return adaptationReport.items;
    return adaptationReport.items.filter((item) => item.category === activeFilter);
  }, [adaptationReport, activeFilter]);

  return (
    <div className="shrink-0 border-b border-neutral-200/70 bg-neutral-50/60">
      {/* Top Row: Mode Switcher + Compact Summary Strip */}
      <div className="px-4 sm:px-8 py-2 flex items-center justify-between gap-3">
        <div
          className="inline-flex p-0.5 rounded-lg bg-neutral-200/70 border border-neutral-200/80 text-xs shrink-0"
          role="group"
          aria-label="Content processing mode"
        >
          <button
            type="button"
            onClick={() => onSwitchMode('adapted')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              activeMode === 'adapted'
                ? 'bg-white text-neutral-950 shadow-2xs font-semibold'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            Smart Adapted
          </button>
          <button
            type="button"
            onClick={() => onSwitchMode('verbatim')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              activeMode === 'verbatim'
                ? 'bg-white text-neutral-950 shadow-2xs font-semibold'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            Exact Verbatim
          </button>
        </div>

        {/* Right Side: Live Change Summary (Adapted) or Literal Status (Verbatim) */}
        {activeMode === 'verbatim' ? (
          <span className="text-[11px] text-neutral-500 truncate">
            100% pasted wording preserved
          </span>
        ) : !hasText ? (
          <span className="text-[11px] text-neutral-400 truncate hidden sm:inline">
            Paste notes to preview structural refinements
          </span>
        ) : totalCount === 0 ? (
          <span className="text-[11px] text-neutral-500 truncate">
            No changes needed · matches verbatim
          </span>
        ) : (
          <div className="flex items-center gap-2.5 min-w-0 justify-end">
            {/* Unboxed typographic category summary separated by · */}
            <div className="hidden lg:flex items-center gap-1.5 text-[11px] text-neutral-500 truncate">
              {activeCategories.map((cat, idx) => (
                <React.Fragment key={cat}>
                  {idx > 0 && (
                    <span className="text-neutral-300" aria-hidden="true">·</span>
                  )}
                  <span className="tabular-nums whitespace-nowrap">
                    {adaptationReport!.countsByCategory[cat]} {CATEGORY_META[cat].shortLabel}
                  </span>
                </React.Fragment>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setIsDrawerOpen((prev) => !prev)}
              aria-expanded={isDrawerOpen}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-neutral-200/90 bg-white hover:bg-neutral-100 text-[11px] font-medium text-neutral-800 transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-2xs"
            >
              <span className="tabular-nums font-semibold">
                {totalCount} {totalCount === 1 ? 'change' : 'changes'}
              </span>
              <span className="text-neutral-400 hidden sm:inline">
                {isDrawerOpen ? 'Hide' : 'Details'}
              </span>
              {isDrawerOpen ? (
                <ChevronUp className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
              )}
            </button>
          </div>
        )}
      </div>

      {/* Expandable Details Drawer (UI-only, never included in preview or PDF) */}
      {activeMode === 'adapted' && isDrawerOpen && adaptationReport && totalCount > 0 && (
        <div
          className="border-t border-neutral-200/80 bg-white animate-in fade-in slide-in-from-top-1 duration-150"
          role="region"
          aria-label="Smart Adapted change details"
        >
          {/* Category Filter Tabs + Drawer Actions */}
          <div className="px-4 sm:px-6 py-2 bg-neutral-50/80 border-b border-neutral-200/70 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-neutral-200/60 overflow-x-auto max-w-full">
              <button
                type="button"
                onClick={() => setActiveFilter('all')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeFilter === 'all'
                    ? 'bg-white text-neutral-950 shadow-2xs font-semibold'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                All <span className="tabular-nums text-neutral-400 ml-0.5">{totalCount}</span>
              </button>

              {activeCategories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveFilter(cat)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeFilter === cat
                      ? 'bg-white text-neutral-950 shadow-2xs font-semibold'
                      : 'text-neutral-600 hover:text-neutral-900'
                  }`}
                >
                  {CATEGORY_META[cat].label}{' '}
                  <span className="tabular-nums text-neutral-400 ml-0.5">
                    {adaptationReport.countsByCategory[cat]}
                  </span>
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2.5 ml-auto shrink-0">
              <button
                type="button"
                onClick={() => onSwitchMode('verbatim')}
                className="text-[11px] font-medium text-neutral-600 hover:text-neutral-950 underline underline-offset-2 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Switch to Exact Verbatim
              </button>
              <button
                type="button"
                onClick={() => setIsDrawerOpen(false)}
                aria-label="Close change details"
                className="p-1 rounded-md text-neutral-400 hover:text-neutral-800 hover:bg-neutral-200/60 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Scrollable Before -> After Ledger */}
          <div className="max-h-[42vh] overflow-y-auto overscroll-contain divide-y divide-neutral-200/70">
            {filteredItems.map((item) => (
              <ChangeLedgerRow key={item.id} item={item} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
