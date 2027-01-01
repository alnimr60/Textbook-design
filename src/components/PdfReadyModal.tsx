import React, { useState } from 'react';
import { Download, Share2, Eye, X, CheckCircle2, FileText, AlertTriangle } from 'lucide-react';

interface PdfReadyModalProps {
  isOpen: boolean;
  onClose: () => void;
  pdfBlob: Blob | null;
  pdfUrl: string | null;
  filename: string;
  chapterTitle?: string;
  totalPages?: number;
  warnings?: string[];
}

export const PdfReadyModal: React.FC<PdfReadyModalProps> = ({
  isOpen,
  onClose,
  pdfBlob,
  pdfUrl,
  filename,
  chapterTitle,
  totalPages,
  warnings
}) => {
  const [showPreview, setShowPreview] = useState(false);
  if (!isOpen || !pdfBlob || !pdfUrl) return null;

  const isIOS =
    typeof navigator !== 'undefined' &&
    (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

  const handleShare = async () => {
    if (typeof navigator !== 'undefined' && navigator.canShare) {
      try {
        const file = new File([pdfBlob], filename, { type: 'application/pdf' });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: chapterTitle || 'Textbook Chapter'
          });
          return;
        }
      } catch (err: any) {
        if (err.name !== 'AbortError') {
          console.warn('Share sheet failed, opening PDF viewer...', err);
        } else {
          return;
        }
      }
    }

    // Fallback: Open in new tab or trigger download
    window.open(pdfUrl, '_blank');
  };

  const handleDownload = () => {
    const link = document.createElement('a');
    link.href = pdfUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleViewInBrowser = () => {
    window.open(pdfUrl, '_blank');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 select-none">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity animate-in fade-in duration-150"
        onClick={onClose}
      />

      {/* Modal Dialog Card */}
      <div
        className="ph-sheet-safe relative w-full max-w-md bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-neutral-200 z-10 p-5 sm:p-6 overflow-hidden animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between pb-3 border-b border-neutral-100">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-full bg-emerald-50 text-emerald-600">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-base text-neutral-900 font-sans">
                PDF Ready!
              </h3>
              <p className="text-xs text-neutral-500 font-medium">
                {totalPages ? `${totalPages} Page${totalPages > 1 ? 's' : ''}` : 'Publication-grade PDF'} &bull; Vector Typography
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 rounded-full transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Chapter Title Badge */}
        <div className="my-4 p-3 rounded-xl bg-neutral-50 border border-neutral-200/80 flex items-center gap-2.5">
          <FileText className="w-4 h-4 text-neutral-500 shrink-0" />
          <span className="text-xs font-semibold text-neutral-800 truncate">
            {filename}
          </span>
        </div>

        {warnings && warnings.length > 0 && (
          <div
            data-testid="pdf-warnings"
            className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-left"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-amber-900">Some text is missing from this PDF</p>
                {warnings.map((warning, i) => (
                  <p key={i} className="mt-1 text-[11px] leading-relaxed text-amber-800 break-words">
                    {warning}
                  </p>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="mb-4">
          <button
            type="button"
            onClick={() => setShowPreview((value) => !value)}
            className="text-xs font-semibold text-neutral-600 hover:text-neutral-900"
          >
            {showPreview ? 'Hide preview' : 'Preview PDF'}
          </button>
          {showPreview && (
            <iframe
              src={pdfUrl}
              title="PDF preview"
              className="w-full h-64 mt-2 rounded-lg border border-neutral-200"
            />
          )}
        </div>

        {/* Action Buttons */}
        <div className="space-y-2.5 pt-1">
          {isIOS ? (
            <>
              {/* iOS Primary Action: Native Share Sheet */}
              <button
                type="button"
                onClick={handleShare}
                className="w-full py-3 px-4 bg-neutral-950 hover:bg-neutral-800 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-md active:scale-[0.98]"
              >
                <Share2 className="w-4 h-4 text-white" />
                <span>Save to Files / Share PDF</span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleViewInBrowser}
                  className="py-2.5 px-3 bg-neutral-100 hover:bg-neutral-200 text-neutral-800 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-95"
                >
                  <Eye className="w-3.5 h-3.5 text-neutral-600" />
                  <span>View PDF</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownload}
                  className="py-2.5 px-3 bg-neutral-100 hover:bg-neutral-200 text-neutral-800 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-95"
                >
                  <Download className="w-3.5 h-3.5 text-neutral-600" />
                  <span>Download File</span>
                </button>
              </div>
            </>
          ) : (
            <>
              {/* Desktop PC Primary Action: Instant File Download */}
              <button
                type="button"
                onClick={handleDownload}
                className="w-full py-3 px-4 bg-neutral-950 hover:bg-neutral-800 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-md active:scale-[0.98]"
              >
                <Download className="w-4 h-4 text-white" />
                <span>Download PDF File ({filename})</span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleViewInBrowser}
                  className="py-2.5 px-3 bg-neutral-100 hover:bg-neutral-200 text-neutral-800 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-95"
                >
                  <Eye className="w-3.5 h-3.5 text-neutral-600" />
                  <span>View in Browser</span>
                </button>

                <button
                  type="button"
                  onClick={handleShare}
                  className="py-2.5 px-3 bg-neutral-100 hover:bg-neutral-200 text-neutral-800 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-95"
                >
                  <Share2 className="w-3.5 h-3.5 text-neutral-600" />
                  <span>Share / System Print</span>
                </button>
              </div>
            </>
          )}
        </div>

        {/* Helpful iOS Safari Hint */}
        <div className="mt-4 pt-3 border-t border-neutral-100 text-center">
          <p className="text-[11px] text-neutral-400">
            {isIOS
              ? 'Tip: Tap "Save to Files / Share PDF" to store directly in iCloud Drive or Apple Books.'
              : 'Vector text layer is preserved with high-DPI publication rendering.'}
          </p>
        </div>
      </div>
    </div>
  );
};
