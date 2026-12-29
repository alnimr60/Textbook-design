import React, { useEffect } from 'react';
import { CheckCircle2, AlertTriangle, FileText, X, Search } from 'lucide-react';
import type { ImportReport, ImportReviewItem } from '../utils/importReport';
import type { BlockTypeChoice } from '../types';

interface ImportReportModalProps {
  report: ImportReport | null;
  onClose: () => void;
  /** Scroll to a block on the page and select it. */
  onJumpToBlock?: (blockId: string) => void;
  /** Set a block's type with one click. */
  onChangeBlockType?: (item: ImportReviewItem, choice: BlockTypeChoice) => void;
}

const TYPE_OPTIONS: Array<{ value: BlockTypeChoice; label: string }> = [
  { value: 'paragraph', label: 'Paragraph' },
  { value: 'heading-1', label: 'Heading 1' },
  { value: 'heading-2', label: 'Heading 2' },
  { value: 'heading-3', label: 'Heading 3' },
  { value: 'quote', label: 'Quote' },
  { value: 'equation', label: 'Equation' },
  { value: 'callout:note', label: 'Note box' },
  { value: 'callout:definition', label: 'Definition box' },
  { value: 'callout:example', label: 'Example box' },
  { value: 'callout:warning', label: 'Warning box' },
  { value: 'callout:key-takeaway', label: 'Key takeaway box' }
];

function currentChoiceOf(item: ImportReviewItem): BlockTypeChoice {
  if (item.currentType === 'callout') return 'callout:note';
  if (item.currentType.startsWith('heading-') || item.currentType === 'quote' || item.currentType === 'equation') {
    return item.currentType as BlockTypeChoice;
  }
  return 'paragraph';
}

export const ImportReportModal: React.FC<ImportReportModalProps> = ({
  report,
  onClose,
  onJumpToBlock,
  onChangeBlockType
}) => {
  useEffect(() => {
    if (!report) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [report, onClose]);

  if (!report) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true" aria-label="Import report">
      <div className="fixed inset-0 bg-black/50" onClick={onClose} />
      <div
        className="ph-sheet-safe relative w-full max-w-md bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-neutral-200 z-10 p-5 sm:p-6 overflow-hidden no-print"
        data-import-report
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-neutral-400">
              <FileText className="w-3.5 h-3.5" />
              Import report
            </div>
            <h2 className="text-base font-bold text-neutral-950 truncate" title={report.fileName}>
              {report.fileName}
            </h2>
            <p className="text-[11px] text-neutral-500">
              {report.totalBlocks} block{report.totalBlocks === 1 ? '' : 's'} · {report.imageCount} image{report.imageCount === 1 ? '' : 's'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close import report"
            className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-neutral-500 hover:text-neutral-950 hover:bg-neutral-100 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-64 overflow-y-auto rounded-xl border border-neutral-200 divide-y divide-neutral-100">
          {report.counts.length === 0 && (
            <div className="px-3 py-2 text-xs text-neutral-500">No blocks were detected.</div>
          )}
          {report.counts.map((item) => (
            <div key={item.label} className="flex items-center justify-between px-3 py-1.5 text-xs">
              <span className="text-neutral-700">{item.label}</span>
              <span className="font-mono font-bold text-neutral-900">{item.count}</span>
            </div>
          ))}
        </div>

        {report.review.length > 0 && (
          <div className="mt-4" data-import-review>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700">
                Needs review ({report.review.length})
              </span>
              <span className="text-[10px] text-neutral-500">Check the type, or pick a new one.</span>
            </div>
            <div className="max-h-56 overflow-y-auto rounded-xl border border-amber-200 bg-amber-50/40 divide-y divide-amber-100">
              {report.review.map((item) => (
                <div key={item.id} className="p-2.5 space-y-1.5" data-review-item>
                  <div className="text-xs text-neutral-800 leading-snug break-words">“{item.text}”</div>
                  <div className="text-[10px] text-amber-800 leading-snug">{item.reason}</div>
                  <div className="flex items-center gap-1.5">
                    <select
                      aria-label={`Block type for ${item.text}`}
                      value={currentChoiceOf(item)}
                      onChange={(e) => onChangeBlockType?.(item, e.target.value as BlockTypeChoice)}
                      className="flex-1 min-w-0 h-8 rounded-lg border border-neutral-200 bg-white text-[11px] font-semibold text-neutral-800 px-2 cursor-pointer"
                    >
                      {TYPE_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => onJumpToBlock?.(item.blockId)}
                      className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-white text-[11px] font-semibold text-neutral-700 hover:text-neutral-950 hover:border-neutral-400 cursor-pointer shrink-0"
                      title="Show this block on the page"
                    >
                      <Search className="w-3 h-3" />
                      Show
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {report.warnings.length === 0 ? (
          <p className="mt-3 flex items-center gap-1.5 text-[11px] text-emerald-700">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            No warnings. Please check the pages on screen.
          </p>
        ) : (
          <div className="mt-3 space-y-1.5" data-import-warnings>
            {report.warnings.map((warning, i) => (
              <p key={i} className="flex items-start gap-1.5 text-[11px] text-amber-800 leading-snug">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
                <span>{warning}</span>
              </p>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          className="mt-4 w-full h-11 sm:h-9 rounded-xl bg-neutral-950 text-white text-sm sm:text-xs font-semibold hover:bg-neutral-800 cursor-pointer"
        >
          OK
        </button>
      </div>
    </div>
  );
};
