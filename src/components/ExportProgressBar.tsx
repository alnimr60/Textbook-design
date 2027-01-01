import React from 'react';
import { Loader2, X } from 'lucide-react';
import { useExportProgress } from '../hooks/useExportProgress';

interface ExportProgressBarProps {
  isExporting: boolean;
  onCancel: () => void;
}

/**
 * Small panel shown while a PDF export runs. It shows the page progress and
 * gives one clear way to stop the export, on desktop and on phones.
 */
export const ExportProgressBar: React.FC<ExportProgressBarProps> = ({ isExporting, onCancel }) => {
  const progress = useExportProgress();
  if (!isExporting) return null;

  const total = Math.max(1, progress?.total || 1);
  const current = Math.max(0, Math.min(progress?.current || 0, total));
  const percent = Math.round((current / total) * 100);
  const message = progress?.message || 'Preparing pages for export…';

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="export-progress"
      className="fixed left-1/2 -translate-x-1/2 bottom-20 lg:bottom-8 z-[70] w-[min(92vw,420px)] rounded-2xl bg-neutral-900/95 text-white shadow-2xl px-4 py-3 flex flex-col gap-2 no-print"
    >
      <div className="flex items-start gap-2.5">
        <Loader2 className="w-4 h-4 mt-0.5 shrink-0 animate-spin text-white/80" />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold leading-snug break-words">{message}</p>
          {progress && progress.total > 0 && (
            <p className="mt-0.5 text-[11px] text-white/70 tabular-nums">
              Page {current} of {total} · {percent}%
            </p>
          )}
        </div>
      </div>
      <div className="h-1.5 rounded-full bg-white/20 overflow-hidden" aria-hidden="true">
        <div
          className="h-full rounded-full bg-white transition-[width] duration-150"
          style={{ width: `${Math.max(4, percent)}%` }}
        />
      </div>
      <button
        type="button"
        onClick={onCancel}
        className="self-end min-h-[40px] px-3 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer touch-manipulation"
      >
        <X className="w-3.5 h-3.5" />
        <span>Cancel export</span>
      </button>
    </div>
  );
};
