import React, { useEffect } from 'react';
import { CheckCircle2, AlertTriangle, FileText, X } from 'lucide-react';
import type { ImportReport } from '../utils/importReport';

interface ImportReportModalProps {
  report: ImportReport | null;
  onClose: () => void;
}

export const ImportReportModal: React.FC<ImportReportModalProps> = ({ report, onClose }) => {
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
