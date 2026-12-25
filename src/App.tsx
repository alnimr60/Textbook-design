import React, { useState, useMemo, useEffect } from 'react';
import { Edit3, BookOpen, Download, Loader2, SlidersHorizontal } from 'lucide-react';
import { TextbookConfig, ChapterMetadata, BlockOverrideMap, BlockTypeChoice, PasteHint } from './types';
import { SAMPLE_CHAPTERS } from './utils/sampleChapters';
import { parseTextbookChapter } from './utils/textbookParser';
import { analyzeStructure, countDetectionsByLabel } from './utils/structureAnalyzer';
import { applyBlockOverrides } from './utils/blockKeys';
import { resolveDocumentStyle } from './utils/styleTokens';
import { convertDocxFileToRichText } from './utils/richTextImport';
import { getPageDimensionsMm } from './utils/pageSizes';
import { downloadDirectPdf, openPrintableVectorWindow, PdfExportProgress, PdfExportResult } from './utils/pdfExport';
import { Navbar } from './components/Navbar';
import { ChapterEditor } from './components/ChapterEditor';
import { TextbookPreview } from './components/TextbookPreview';
import { StyleDrawerModal } from './components/StyleDrawerModal';
import { PdfReadyModal } from './components/PdfReadyModal';
import { TextbookRenderer } from './components/TextbookRenderer';

export default function App() {
  const [rawText, setRawText] = useState<string>(SAMPLE_CHAPTERS[0].text);
  const [viewMode, setViewMode] = useState<'write' | 'split' | 'read'>(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      return 'write';
    }
    return 'split';
  });
  const [autoDetect, setAutoDetect] = useState(true);
  const [manualMetadata, setManualMetadata] = useState<Partial<ChapterMetadata>>({});
  const [blockOverrides, setBlockOverrides] = useState<BlockOverrideMap>({});
  const [pasteHints, setPasteHints] = useState<PasteHint[]>([]);
  const [isImportingDocx, setIsImportingDocx] = useState(false);

  const [isStylesModalOpen, setIsStylesModalOpen] = useState(false);
  const [pdfReadyResult, setPdfReadyResult] = useState<PdfExportResult | null>(null);

  const [config, setConfig] = useState<TextbookConfig>({
    theme: 'oxford-classic',
    pageFormat: 'A4',
    pageOrientation: 'portrait',
    columnLayout: 'single-column',
    fontFamily: 'garamond',
    fontSize: 'base',
    enableDropCap: true,
    enableRunningHeader: true,
    enableRunningFooter: true,
    enableSectionNumbers: true,
    textAlignment: 'justify',
    showDecorators: true
  });

  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<{ current: number; total: number; message?: string } | null>(null);
  const [exportSuccess, setExportSuccess] = useState<string | null>(null);

  // Auto-switch away from 'split' if resized to mobile
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth < 768 && viewMode === 'split') {
        setViewMode('write');
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [viewMode]);

  // Local deterministic structure pass: never rewrites wording, only marks boundaries.
  const analysis = useMemo(
    () => analyzeStructure({ rawText, autoDetect, pasteHints }),
    [rawText, autoDetect, pasteHints]
  );

  // Parse raw text into structured textbook blocks
  const parseResult = useMemo(() => {
    return parseTextbookChapter(analysis.markedText);
  }, [analysis.markedText]);

  const blocks = useMemo(
    () => applyBlockOverrides(parseResult.blocks, blockOverrides),
    [parseResult.blocks, blockOverrides]
  );

  const activeMetadata: ChapterMetadata = useMemo(() => {
    return {
      chapterNumber: manualMetadata.chapterNumber ?? parseResult.metadata.chapterNumber,
      chapterTitle: manualMetadata.chapterTitle ?? parseResult.metadata.chapterTitle,
      chapterSubtitle: manualMetadata.chapterSubtitle ?? parseResult.metadata.chapterSubtitle
    };
  }, [manualMetadata, parseResult.metadata]);

  const docStyle = useMemo(() => resolveDocumentStyle(config), [config]);
  const structureCounts = useMemo(
    () => countDetectionsByLabel(analysis.detections),
    [analysis.detections]
  );

  const handleChangeMetadata = (patch: Partial<ChapterMetadata>) => {
    setManualMetadata((prev) => ({ ...prev, ...patch }));
  };

  const handleBlockTypeChoice = (overrideKey: string, choice: BlockTypeChoice) => {
    setBlockOverrides((prev) => ({ ...prev, [overrideKey]: choice }));
  };

  const handlePasteHints = (hints: PasteHint[]) => {
    if (hints.length === 0) return;
    setPasteHints((prev) => [...prev, ...hints]);
  };

  const handleUploadDocx = async (file: File) => {
    if (isImportingDocx) return;
    setIsImportingDocx(true);
    try {
      const imported = await convertDocxFileToRichText(file);
      if (!imported.plainText.trim()) {
        window.alert('That Word file looks empty — nothing to import.');
        return;
      }
      setRawText(imported.plainText);
      setPasteHints(imported.hints);
      setManualMetadata({});
      setBlockOverrides({});
    } catch (err) {
      console.error('DOCX import failed:', err);
      window.alert('Could not read that .docx file. Please make sure it is a valid Word document (.docx).');
    } finally {
      setIsImportingDocx(false);
    }
  };

  const handleSelectSample = (sampleId: string) => {
    const found = SAMPLE_CHAPTERS.find((s) => s.id === sampleId);
    if (found) {
      setRawText(found.text);
      setManualMetadata({});
      setBlockOverrides({});
      setPasteHints([]);
      if (sampleId === 'hernia-scrotal') {
        setConfig((prev) => ({ ...prev, theme: 'editorial-aesthetic', columnLayout: 'single-column', fontFamily: 'newsreader' }));
      } else if (sampleId === 'pediatrics') {
        setConfig((prev) => ({ ...prev, theme: 'medical-clinical', columnLayout: 'single-column', fontFamily: 'baskerville' }));
      } else if (sampleId === 'neuroscience') {
        setConfig((prev) => ({ ...prev, theme: 'oxford-classic', columnLayout: 'single-column', fontFamily: 'garamond' }));
      } else if (sampleId === 'history') {
        setConfig((prev) => ({ ...prev, theme: 'editorial-aesthetic', columnLayout: 'single-column', fontFamily: 'newsreader' }));
      } else if (sampleId === 'economics') {
        setConfig((prev) => ({ ...prev, theme: 'cambridge-crimson', columnLayout: 'single-column', fontFamily: 'crimson' }));
      }
    }
  };

  const handleReset = () => {
    setRawText('');
    setManualMetadata({});
    setBlockOverrides({});
    setPasteHints([]);
  };

  const handleExportPdf = async () => {
    if (isExporting) return;
    setIsExporting(true);
    setExportProgress({ current: 0, total: 1, message: 'Preparing pages for export...' });
    setExportSuccess(null);

    try {
      const result = await downloadDirectPdf(
        activeMetadata.chapterTitle || 'Textbook_Chapter',
        config.pageFormat,
        (progress: PdfExportProgress) => {
          setExportProgress({
            current: progress.currentPage,
            total: progress.totalPages,
            message: progress.message
          });
        },
        config.pageOrientation || 'portrait'
      );
      setPdfReadyResult(result);
      setExportSuccess('PDF created successfully!');
      setTimeout(() => setExportSuccess(null), 4000);
    } catch (err: any) {
      console.error('PDF export failed:', err);
    } finally {
      setIsExporting(false);
      setExportProgress(null);
    }
  };

  const handlePrint = () => {
    openPrintableVectorWindow(
      activeMetadata.chapterTitle || 'Textbook_Chapter',
      config.pageFormat,
      config.pageOrientation || 'portrait'
    );
  };

  const activeFormatDims = docStyle.dimensions;
  const activeFormatMm = getPageDimensionsMm(config.pageFormat, config.pageOrientation || 'portrait');
  const pagePaddingCss = `${docStyle.marginsPx.top}px ${docStyle.marginsPx.right}px ${docStyle.marginsPx.bottom}px ${docStyle.marginsPx.left}px`;

  return (
    <div
      className="flex flex-col h-screen h-[100dvh] w-full bg-white text-neutral-900 overflow-hidden font-sans"
      style={{
        '--print-page-width': `${activeFormatMm.width}mm`,
        '--print-page-height': `${activeFormatMm.height}mm`,
        '--tb-page-bg': docStyle.pageBg,
        '--tb-page-padding': pagePaddingCss
      } as React.CSSProperties}
    >
      <style>{`@media print { @page { size: ${activeFormatMm.width}mm ${activeFormatMm.height}mm; margin: 0; } }`}</style>
      {/* Ultra-Clean Single Header */}
      <Navbar
        viewMode={viewMode}
        onChangeViewMode={setViewMode}
        config={config}
        onChangeConfig={setConfig}
        onSelectSample={handleSelectSample}
        onExportPdf={handleExportPdf}
        onPrint={handlePrint}
        isExporting={isExporting}
        exportProgress={exportProgress}
        exportSuccess={exportSuccess}
        onReset={handleReset}
        onOpenStyles={() => setIsStylesModalOpen(true)}
      />

      {/* Main Workspace */}
      <main className="flex-1 flex overflow-hidden min-h-0 relative">
        {/* Editor View */}
        {(viewMode === 'write' || viewMode === 'split') && (
          <div
            className={`h-full flex flex-col no-print ${
              viewMode === 'write'
                ? 'w-full max-w-3xl mx-auto'
                : 'w-full md:w-[45%] border-r border-neutral-200/70'
            }`}
          >
            <ChapterEditor
              rawText={rawText}
              onChangeText={(txt) => {
                setRawText(txt);
              }}
              metadata={activeMetadata}
              onChangeMetadata={handleChangeMetadata}
              onPasteHints={handlePasteHints}
              onUploadDocx={handleUploadDocx}
              isImportingDocx={isImportingDocx}
              structure={{
                detections: analysis.detections,
                autoDetect,
                onToggleAutoDetect: setAutoDetect,
                counts: structureCounts
              }}
            />
          </div>
        )}

        {/* Textbook Preview View */}
        <div
          className={`h-full flex flex-col ${
            viewMode === 'read'
              ? 'w-full'
              : viewMode === 'split'
              ? 'hidden md:flex md:w-[55%]'
              : 'fixed -left-[99999px] top-0 opacity-0 pointer-events-none print:static print:opacity-100 print:pointer-events-auto print:w-full print:block'
          }`}
          style={viewMode === 'write' ? { width: `${activeFormatDims.width}px` } : undefined}
        >
          <TextbookPreview
            metadata={activeMetadata}
            blocks={blocks}
            config={config}
            onChangeConfig={setConfig}
            onExportPdf={handleExportPdf}
            isExporting={isExporting}
            onBlockTypeChoice={handleBlockTypeChoice}
          />
        </div>
      </main>

      {/* Permanent Off-Screen Print/Export Staging Engine */}
      {/* Dynamic layout dimensions matching config.pageFormat, zero scaling, immune to mobile viewMode & hidden tabs */}
      <div
        id="textbook-export-staging"
        className="fixed left-0 top-0 pointer-events-none opacity-[0.001] z-[-1] overflow-hidden"
        style={{
          width: `${activeFormatDims.width}px`,
          minHeight: `${activeFormatDims.height}px`,
          WebkitTextSizeAdjust: 'none',
          textSizeAdjust: 'none'
        }}
        aria-hidden="true"
      >
        <div id="staging-textbook-sheet">
          <TextbookRenderer
            metadata={activeMetadata}
            blocks={blocks}
            config={config}
            mode="sheets"
          />
        </div>
      </div>

      {/* Mobile/iPhone Bottom Navigation Bar */}
      <nav className="md:hidden sticky bottom-0 inset-x-0 bg-white/95 backdrop-blur-md border-t border-neutral-200/80 px-2 py-1.5 flex items-center justify-around z-30 no-print pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-lg">
        <button
          type="button"
          onClick={() => {
            setViewMode('write');
            setIsStylesModalOpen(false);
          }}
          className={`flex-1 flex flex-col items-center py-1 rounded-lg transition-colors cursor-pointer ${
            viewMode === 'write' && !isStylesModalOpen
              ? 'text-neutral-950 font-bold bg-neutral-100/90'
              : 'text-neutral-500 hover:text-neutral-900'
          }`}
        >
          <Edit3 className="w-4 h-4 mb-0.5" />
          <span className="text-[10px]">Editor</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setViewMode('read');
            setIsStylesModalOpen(false);
          }}
          className={`flex-1 flex flex-col items-center py-1 rounded-lg transition-colors relative cursor-pointer ${
            viewMode === 'read' && !isStylesModalOpen
              ? 'text-neutral-950 font-bold bg-neutral-100/90'
              : 'text-neutral-500 hover:text-neutral-900'
          }`}
        >
          <BookOpen className="w-4 h-4 mb-0.5" />
          <span className="text-[10px]">Preview</span>
          {blocks.length > 0 && (
            <span className="absolute top-1 right-1/4 w-1.5 h-1.5 rounded-full bg-blue-600" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setIsStylesModalOpen(true)}
          className={`flex-1 flex flex-col items-center py-1 rounded-lg transition-colors cursor-pointer ${
            isStylesModalOpen
              ? 'text-neutral-950 font-bold bg-neutral-100/90'
              : 'text-neutral-500 hover:text-neutral-900'
          }`}
        >
          <SlidersHorizontal className="w-4 h-4 mb-0.5" />
          <span className="text-[10px]">Styles</span>
        </button>

        <button
          type="button"
          onClick={handleExportPdf}
          disabled={isExporting}
          className="flex-1 flex flex-col items-center py-1 text-blue-700 hover:text-blue-900 rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
        >
          {isExporting ? (
            <Loader2 className="w-4 h-4 mb-0.5 animate-spin text-blue-600" />
          ) : (
            <Download className="w-4 h-4 mb-0.5" />
          )}
          <span className="text-[10px] font-semibold">{isExporting ? 'Exporting' : 'Get PDF'}</span>
        </button>
      </nav>

      {/* Global Style Drawer Modal (100% Reliable on Desktop & iPhone) */}
      <StyleDrawerModal
        isOpen={isStylesModalOpen}
        onClose={() => setIsStylesModalOpen(false)}
        config={config}
        onChangeConfig={setConfig}
      />

      {/* PDF Ready Modal (Provides direct Save to Files / Share Sheet & Viewing for iOS Safari & Desktop) */}
      <PdfReadyModal
        isOpen={Boolean(pdfReadyResult)}
        onClose={() => setPdfReadyResult(null)}
        pdfBlob={pdfReadyResult?.blob || null}
        pdfUrl={pdfReadyResult?.blobUrl || null}
        filename={pdfReadyResult?.filename || 'Textbook_Chapter.pdf'}
        chapterTitle={activeMetadata.chapterTitle}
        totalPages={pdfReadyResult?.totalPages}
      />
    </div>
  );
}
