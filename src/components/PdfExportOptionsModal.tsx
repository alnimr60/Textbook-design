import React, { useEffect, useState } from 'react';
import { X, FileImage, FileText, Lock, Stamp, Bookmark } from 'lucide-react';

export type PdfExportMode = 'browser' | 'direct';

export interface ExportSettings {
  preset: 'print' | 'screen' | 'archive' | 'custom';
  /** browser = exact preview match via clean print window; direct = in-app PDF writer. */
  exportMode: PdfExportMode;
  quality: 'searchable' | 'small';
  pageRange: string;
  bookmarks: boolean;
  password: string;
  watermarkText: string;
  exportAs: 'pdf' | 'png' | 'jpeg';
  author: string;
  subject: string;
  keywords: string;
}

export const DEFAULT_EXPORT_SETTINGS: ExportSettings = {
  preset: 'print',
  exportMode: 'browser',
  quality: 'searchable',
  pageRange: '',
  bookmarks: true,
  password: '',
  watermarkText: '',
  exportAs: 'pdf',
  author: '',
  subject: '',
  keywords: ''
};

interface Props {
  isOpen: boolean;
  initial: ExportSettings;
  onClose: () => void;
  onExport: (settings: ExportSettings) => void;
}

export const PdfExportOptionsModal: React.FC<Props> = ({ isOpen, initial, onClose, onExport }) => {
  const [settings, setSettings] = useState<ExportSettings>(initial);

  useEffect(() => {
    if (isOpen) setSettings(initial);
  }, [isOpen, initial]);

  if (!isOpen) return null;

  const isBrowserPrint = settings.exportAs === 'pdf' && settings.exportMode === 'browser';
  const directOnlyDisabled = isBrowserPrint ? 'opacity-50' : '';

  const update = (patch: Partial<ExportSettings>) =>
    setSettings((prev) => ({ ...prev, ...patch, ...(patch.preset ? {} : { preset: 'custom' }) }));

  const applyPreset = (preset: ExportSettings['preset']) => {
    if (preset === 'print') {
      update({ preset, quality: 'searchable', exportAs: 'pdf', bookmarks: true, watermarkText: '' });
    } else if (preset === 'screen') {
      update({ preset, quality: 'searchable', exportAs: 'pdf', bookmarks: true, watermarkText: '' });
    } else if (preset === 'archive') {
      update({ preset, quality: 'searchable', exportAs: 'pdf', bookmarks: true, watermarkText: '' });
    } else {
      update({ preset });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="fixed inset-0 bg-black/60 backdrop-blur-xs" onClick={onClose} />
      <div className="relative w-full max-w-lg bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-neutral-200 z-10 p-5 sm:p-6 max-h-[90vh] overflow-y-auto ph-sheet-safe">
        <div className="flex items-center justify-between pb-3 border-b border-neutral-100">
          <h3 className="font-bold text-base text-neutral-900">Export options</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 rounded-full cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <div>
            <label className="text-xs font-semibold text-neutral-700">Preset</label>
            <select
              value={settings.preset}
              onChange={(e) => applyPreset(e.target.value as ExportSettings['preset'])}
              className="mt-1 w-full h-11 sm:h-9 rounded-lg border border-neutral-200 px-2 text-base sm:text-sm"
            >
              <option value="print">Print (searchable, crop marks)</option>
              <option value="screen">Screen (searchable, no marks)</option>
              <option value="archive">Archive (searchable)</option>
              <option value="custom">Custom</option>
            </select>
          </div>

          <div>
            <label className="text-xs font-semibold text-neutral-700">Export as</label>
            <select
              value={settings.exportAs}
              onChange={(e) => update({ exportAs: e.target.value as ExportSettings['exportAs'] })}
              className="mt-1 w-full h-11 sm:h-9 rounded-lg border border-neutral-200 px-2 text-base sm:text-sm"
            >
              <option value="pdf">PDF</option>
              <option value="png">Images (PNG)</option>
              <option value="jpeg">Images (JPEG)</option>
            </select>
          </div>

          {settings.exportAs === 'pdf' && (
            <div>
              <label className="text-xs font-semibold text-neutral-700">PDF method</label>
              <select
                value={settings.exportMode}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, exportMode: e.target.value as PdfExportMode }))
                }
                className="mt-1 w-full h-11 sm:h-9 rounded-lg border border-neutral-200 px-2 text-base sm:text-sm"
              >
                <option value="browser">Exact match — browser print (recommended)</option>
                <option value="direct">Direct PDF file (bookmarks, password, print marks)</option>
              </select>
              {settings.exportMode === 'browser' ? (
                <p className="mt-1.5 text-[11px] leading-relaxed text-neutral-500">
                  Opens a clean print window with the exact preview pages. Choose <strong>Save as PDF</strong>.
                  Bookmarks, password, metadata, crop marks and bleed are only in Direct PDF.
                </p>
              ) : (
                <p className="mt-1.5 text-[11px] leading-relaxed text-neutral-500">
                  Builds the PDF in the app. Keeps bookmarks, password, metadata and print marks; layout may
                  differ slightly from the preview.
                </p>
              )}
            </div>
          )}

          {settings.exportAs === 'pdf' && settings.exportMode === 'direct' && (
            <div>
              <label className="text-xs font-semibold text-neutral-700">Quality</label>
              <div className="mt-1 flex gap-3">
                <label className="flex items-center gap-1.5 text-sm">
                  <input type="radio" checked={settings.quality === 'searchable'} onChange={() => update({ quality: 'searchable' })} />
                  Searchable text (vector)
                </label>
                <label className="flex items-center gap-1.5 text-sm">
                  <input type="radio" checked={settings.quality === 'small'} onChange={() => update({ quality: 'small' })} />
                  Page images (raster)
                </label>
              </div>
            </div>
          )}

          <div>
            <label className="text-xs font-semibold text-neutral-700">Page range (e.g. 1-3,5)</label>
            <input
              value={settings.pageRange}
              onChange={(e) => update({ pageRange: e.target.value })}
              placeholder="All pages"
              className="mt-1 w-full h-11 sm:h-9 rounded-lg border border-neutral-200 px-2 text-base sm:text-sm"
            />
          </div>

          <label className={`flex items-center gap-2 text-sm ${directOnlyDisabled}`}>
            <input
              type="checkbox"
              checked={settings.bookmarks}
              disabled={isBrowserPrint}
              onChange={(e) => update({ bookmarks: e.target.checked })}
            />
            <Bookmark className="w-4 h-4 text-neutral-500" /> Include bookmarks
          </label>

          <div className={directOnlyDisabled}>
            <label className="text-xs font-semibold text-neutral-700 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5" /> Password (optional)
            </label>
            <input
              type="password"
              value={settings.password}
              disabled={isBrowserPrint}
              onChange={(e) => update({ password: e.target.value })}
              className="mt-1 w-full h-11 sm:h-9 rounded-lg border border-neutral-200 px-2 text-base sm:text-sm disabled:cursor-not-allowed"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-neutral-700 flex items-center gap-1.5">
              <Stamp className="w-3.5 h-3.5" /> Watermark text (optional)
            </label>
            <input
              value={settings.watermarkText}
              onChange={(e) => update({ watermarkText: e.target.value })}
              className="mt-1 w-full h-11 sm:h-9 rounded-lg border border-neutral-200 px-2 text-base sm:text-sm"
            />
          </div>

          <div className={`border-t border-neutral-100 pt-3 space-y-2 ${directOnlyDisabled}`}>
            <p className="text-xs font-semibold text-neutral-700">Metadata</p>
            <input disabled={isBrowserPrint} value={settings.author} onChange={(e) => update({ author: e.target.value })} placeholder="Author" className="w-full h-11 sm:h-9 rounded-lg border border-neutral-200 px-2 text-base sm:text-sm disabled:cursor-not-allowed" />
            <input disabled={isBrowserPrint} value={settings.subject} onChange={(e) => update({ subject: e.target.value })} placeholder="Subject" className="w-full h-11 sm:h-9 rounded-lg border border-neutral-200 px-2 text-base sm:text-sm disabled:cursor-not-allowed" />
            <input disabled={isBrowserPrint} value={settings.keywords} onChange={(e) => update({ keywords: e.target.value })} placeholder="Keywords (comma separated)" className="w-full h-11 sm:h-9 rounded-lg border border-neutral-200 px-2 text-base sm:text-sm disabled:cursor-not-allowed" />
          </div>
        </div>

        <div className="mt-5 flex gap-2">
          <button type="button" onClick={onClose} className="flex-1 min-h-[44px] sm:min-h-0 sm:h-10 rounded-lg border border-neutral-200 text-sm font-semibold text-neutral-700 hover:bg-neutral-50 cursor-pointer">
            Cancel
          </button>
          <button
            onClick={() => onExport(settings)}
            type="button"
            className="flex-1 min-h-[44px] sm:min-h-0 sm:h-10 rounded-lg bg-neutral-900 text-white text-sm font-bold hover:bg-neutral-800 flex items-center justify-center gap-2 cursor-pointer"
          >
            {settings.exportAs === 'pdf' ? <FileText className="w-4 h-4" /> : <FileImage className="w-4 h-4" />}
            {settings.exportAs === 'pdf' && settings.exportMode === 'browser'
              ? 'Continue to print'
              : 'Export'}
          </button>
        </div>
      </div>
    </div>
  );
};
