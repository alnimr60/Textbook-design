import React, { useState } from 'react';
import { ListTree } from 'lucide-react';
import { OutlineEntry } from '../utils/outline';

interface OutlinePanelProps {
  entries: OutlineEntry[];
  activeKey: string | null;
  onJump: (entry: OutlineEntry) => void;
  /** Desktop sidebar: collapse the outline. */
  onCollapse?: () => void;
  /** Pinned above the outline (book chapters). */
  top?: React.ReactNode;
  /** Extra content pinned below the list (phone drawer actions). */
  footer?: React.ReactNode;
  /** Phone drawer: let the parent container scroll the whole panel as one column. */
  pageScroll?: boolean;
}

export const OutlinePanel: React.FC<OutlinePanelProps> = ({
  entries,
  activeKey,
  onJump,
  onCollapse,
  top,
  footer,
  pageScroll = false
}) => {
  const headingCount = Math.max(0, entries.length - 1);

  return (
    <div className={pageScroll ? 'flex flex-col min-h-full bg-white' : 'flex flex-col h-full min-h-0 bg-white'}>
      {top && (
        <div className={pageScroll ? 'shrink-0' : 'shrink-0 max-h-[55%] overflow-y-auto overscroll-contain'}>
          {top}
        </div>
      )}
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-neutral-100 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-neutral-400">
            <ListTree className="w-3.5 h-3.5" />
            <span>Outline</span>
          </div>
          <div className="text-[11px] text-neutral-500 mt-0.5">
            {headingCount === 0 ? 'No headings yet' : `${headingCount} heading${headingCount === 1 ? '' : 's'}`}
          </div>
        </div>
        {onCollapse && (
          <button
            type="button"
            onClick={onCollapse}
            title="Hide outline"
            aria-label="Hide outline"
            className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-900 hover:bg-neutral-100 cursor-pointer shrink-0"
          >
            <ListTree className="w-4 h-4" />
          </button>
        )}
      </div>

      <nav
        className={
          pageScroll
            ? 'px-2 py-2 space-y-0.5'
            : 'flex-1 min-h-0 overflow-y-auto overscroll-contain px-2 py-2 space-y-0.5'
        }
        aria-label="Document outline"
      >
        {entries.map((entry) => {
          const active = activeKey === entry.key;
          return (
            <button
              key={entry.key}
              type="button"
              onClick={() => onJump(entry)}
              title={entry.label}
              className={`w-full text-left rounded-lg py-2.5 sm:py-1.5 min-h-[44px] sm:min-h-0 pr-3 text-[13px] sm:text-xs leading-snug transition-colors cursor-pointer block truncate touch-manipulation ${
                active
                  ? 'bg-neutral-100 text-neutral-950 font-bold'
                  : entry.level === 0
                  ? 'text-neutral-900 font-bold hover:bg-neutral-50'
                  : 'text-neutral-600 hover:bg-neutral-50 hover:text-neutral-950'
              }`}
              style={{ paddingLeft: `${10 + entry.level * 12}px` }}
            >
              {entry.level === 0 && (
                <span className="block text-[11px] font-bold uppercase tracking-[0.16em] text-neutral-400 mb-0.5">
                  Chapter
                </span>
              )}
              <span className="block truncate">{entry.label}</span>
            </button>
          );
        })}
      </nav>

      {footer && (
        <div className={pageScroll ? 'border-t border-neutral-100' : 'border-t border-neutral-100 shrink-0'}>
          {footer}
        </div>
      )}
    </div>
  );
};
