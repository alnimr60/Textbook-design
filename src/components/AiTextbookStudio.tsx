import React, { useState, useRef, useMemo } from 'react';
import {
  Sparkles,
  Upload,
  Clipboard,
  Trash2,
  FileText,
  Printer,
  Download,
  Sliders,
  RefreshCw,
  Eye,
  ChevronDown,
  Info,
  X,
  Wand2
} from 'lucide-react';
import {
  TextbookConfig,
  ChapterMetadata,
  TextbookTheme,
  ColumnLayout
} from '../types';
import { THEMES } from '../utils/themeData';
import { parseTextbookChapter } from '../utils/textbookParser';
import { TextbookRenderer } from './TextbookRenderer';
import { downloadDirectPdf, exportVectorPdf, openPrintableVectorWindow } from '../utils/pdfExport';

interface AiTextbookStudioProps {
  rawText: string;
  onChangeText: (text: string) => void;
  metadata: ChapterMetadata;
  onChangeMetadata: (meta: ChapterMetadata) => void;
  config: TextbookConfig;
  onChangeConfig: (cfg: TextbookConfig) => void;
  onSwitchToManual: () => void;
}

const AI_PROMPT_PRESETS = [
  {
    label: 'Auto-Detect Everything',
    prompt: 'Auto-detect subject matter, structure definitions, key takeaways, and pick the optimal publication theme.'
  },
  {
    label: 'Clinical & Medical',
    prompt: 'Emphasize Key Clinical Takeaways, Case Studies, and Definitions with authoritative editorial styling.'
  },
  {
    label: 'STEM & Math Theorems',
    prompt: 'Structure mathematical definitions, laws, and theorems into crisp pedagogical blocks.'
  },
  {
    label: 'Humanities & Epigraphs',
    prompt: 'Format as a scholarly monograph with elegant epigraph blockquotes, margin callouts, and literary typography.'
  },
  {
    label: 'Summary & Discussion',
    prompt: 'Include a comprehensive Summary box and pedagogical Review questions at the end.'
  }
];

export const AiTextbookStudio: React.FC<AiTextbookStudioProps> = ({
  rawText,
  onChangeText,
  metadata,
  onChangeMetadata,
  config,
  onChangeConfig,
  onSwitchToManual
}) => {
  const [userPrompt, setUserPrompt] = useState<string>('');
  const [selectedThemePref, setSelectedThemePref] = useState<string>('auto');
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [generationStep, setGenerationStep] = useState<string>('');
  const [aiDesignNotes, setAiDesignNotes] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportStep, setExportStep] = useState<string>('');
  const [previewTab, setPreviewTab] = useState<'input' | 'preview'>('input');
  const [showPresetsMenu, setShowPresetsMenu] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const parseResult = useMemo(() => {
    return parseTextbookChapter(rawText);
  }, [rawText]);

  const handleGenerateWithAi = async () => {
    if (!rawText.trim()) {
      setErrorMsg('Please paste or upload chapter text first.');
      return;
    }

    setErrorMsg(null);
    setIsGenerating(true);
    setGenerationStep('Analyzing structure and typesetting...');

    try {
      const response = await fetch('/api/ai/design-chapter', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          rawText,
          userPrompt: userPrompt.trim() || undefined,
          themePreference: selectedThemePref !== 'auto' ? selectedThemePref : undefined
        })
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `Server responded with status ${response.status}`);
      }

      const resJson = await response.json();
      if (!resJson.success || !resJson.data) {
        throw new Error(resJson.error || 'Failed to parse AI response');
      }

      const data = resJson.data;

      if (data.formattedMarkdown) {
        onChangeText(data.formattedMarkdown);
      }

      onChangeMetadata({
        chapterNumber: data.chapterNumber || metadata.chapterNumber,
        chapterTitle: data.chapterTitle || metadata.chapterTitle,
        chapterSubtitle: data.chapterSubtitle || metadata.chapterSubtitle,
        authorOrBookName: metadata.authorOrBookName
      });

      onChangeConfig({
        ...config,
        theme: (data.theme as TextbookTheme) || config.theme,
        columnLayout: (data.columnLayout as ColumnLayout) || config.columnLayout,
        fontFamily: (data.fontFamily as any) || config.fontFamily,
        fontSize: (data.fontSize as any) || config.fontSize,
        enableDropCap: data.enableDropCap !== undefined ? data.enableDropCap : config.enableDropCap,
        enableRunningHeader: data.enableRunningHeader !== undefined ? data.enableRunningHeader : config.enableRunningHeader,
        enableRunningFooter: data.enableRunningFooter !== undefined ? data.enableRunningFooter : config.enableRunningFooter,
        showDecorators: data.showDecorators !== undefined ? data.showDecorators : config.showDecorators
      });

      if (data.aiDesignNotes) {
        setAiDesignNotes(data.aiDesignNotes);
      }

      setPreviewTab('preview');
    } catch (err: any) {
      console.error('AI Generation error:', err);
      setErrorMsg(err.message || 'An error occurred while communicating with the AI service.');
    } finally {
      setIsGenerating(false);
      setGenerationStep('');
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      const content = evt.target?.result as string;
      if (content) {
        onChangeText(content);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handlePasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        onChangeText(text);
      }
    } catch {
      // ignore
    }
  };

  const handleExportPdf = () => {
    exportVectorPdf(metadata.chapterTitle || 'Textbook_Chapter');
  };

  const handlePrint = () => {
    exportVectorPdf(metadata.chapterTitle || 'Textbook_Chapter');
  };

  const wordCount = rawText.split(/\s+/).filter(Boolean).length;
  const currentThemeObj = THEMES[config.theme] || THEMES['editorial-aesthetic'];

  return (
    <div className="flex-1 flex flex-col md:flex-row overflow-hidden bg-[#FAF9F6]">
      {/* Mobile Tab Switcher */}
      <div className="md:hidden flex border-b border-[#E2E2DC] bg-[#FAF9F6] no-print">
        <button
          onClick={() => setPreviewTab('input')}
          className={`flex-1 py-2 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
            previewTab === 'input'
              ? 'text-[#9A3412] border-b-2 border-[#9A3412] bg-[#F2F2EC]'
              : 'text-[#66665E]'
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          <span>Editor</span>
        </button>
        <button
          onClick={() => setPreviewTab('preview')}
          className={`flex-1 py-2 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
            previewTab === 'preview'
              ? 'text-[#9A3412] border-b-2 border-[#9A3412] bg-[#F2F2EC]'
              : 'text-[#66665E]'
          }`}
        >
          <Eye className="w-3.5 h-3.5" />
          <span>Preview</span>
        </button>
      </div>

      {/* LEFT COLUMN: Clean Input & Docked AI Action Console */}
      <div
        className={`w-full md:w-1/2 lg:w-[45%] flex flex-col h-full border-r border-[#E2E2DC] bg-[#FAF9F6] ${
          previewTab === 'input' ? 'flex' : 'hidden md:flex'
        }`}
      >
        {/* Clean Header Bar */}
        <div className="px-4 py-2 border-b border-[#E2E2DC] bg-white flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-[#1C1C1A]">
              Raw Draft
            </span>
            <span className="text-[11px] font-mono text-[#7A7A70]">
              • {wordCount.toLocaleString()} words
            </span>
          </div>

          {/* Grouped Input Actions */}
          <div className="inline-flex rounded-md shadow-xs">
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.md,.text"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              onClick={handlePasteFromClipboard}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#4A4A42] bg-white hover:bg-[#F2F2EC] border border-[#DCDCD4] rounded-l-md transition-colors cursor-pointer"
              title="Paste clipboard text"
            >
              <Clipboard className="w-3 h-3 text-[#7A7A70]" />
              <span>Paste</span>
            </button>
            <button
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#4A4A42] bg-white hover:bg-[#F2F2EC] border-y border-r border-[#DCDCD4] transition-colors cursor-pointer"
              title="Upload file"
            >
              <Upload className="w-3 h-3 text-[#7A7A70]" />
              <span>Upload</span>
            </button>
            <button
              onClick={() => onChangeText('')}
              className="inline-flex items-center px-2 py-1 text-xs text-[#7A7A70] hover:text-red-700 bg-white hover:bg-[#F2F2EC] border-y border-r border-[#DCDCD4] rounded-r-md transition-colors cursor-pointer"
              title="Clear text"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Spacious Text Area */}
        <div className="flex-1 p-3 flex flex-col min-h-0 bg-[#FAF9F6]">
          <textarea
            value={rawText}
            onChange={(e) => onChangeText(e.target.value)}
            placeholder="Paste your raw chapter text, lecture transcript, or textbook draft here...&#10;&#10;The AI will automatically format chapter headers, structure definitions, create key takeaway boxes, and typeset academic pages."
            className="w-full flex-1 bg-white border border-[#DDDCD4] rounded-lg p-3 text-xs sm:text-sm text-[#1C1C1A] font-serif leading-relaxed focus:outline-none focus:border-[#9A3412] resize-none shadow-xs selection:bg-[#9A3412]/15 selection:text-[#9A3412]"
          />
        </div>

        {/* Compact AI Dock */}
        <div className="p-3 border-t border-[#E2E2DC] bg-white space-y-2">
          {/* Grouped Input Row */}
          <div className="flex items-center gap-1.5">
            {/* Presets Group */}
            <div className="relative">
              <button
                onClick={() => setShowPresetsMenu(!showPresetsMenu)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#4A4A42] bg-[#FAF9F6] hover:bg-[#F2F2EC] border border-[#DDDCD4] rounded-md shadow-xs transition-colors cursor-pointer whitespace-nowrap"
              >
                <Wand2 className="w-3 h-3 text-[#9A3412]" />
                <span className="hidden sm:inline">Presets</span>
                <ChevronDown className="w-3 h-3 text-[#7A7A70]" />
              </button>

              {showPresetsMenu && (
                <div
                  className="absolute bottom-full left-0 mb-1.5 w-64 bg-white rounded-lg shadow-xl border border-[#E2E2DA] p-1 z-50 animate-in fade-in zoom-in-95 duration-100"
                  onMouseLeave={() => setShowPresetsMenu(false)}
                >
                  <div className="px-2 py-1 text-[10px] font-bold text-[#8A8A7E] uppercase tracking-wider">
                    Prompt Presets
                  </div>
                  {AI_PROMPT_PRESETS.map((preset, idx) => (
                    <button
                      key={idx}
                      onClick={() => {
                        setUserPrompt(preset.prompt);
                        setShowPresetsMenu(false);
                      }}
                      className="w-full text-left px-2 py-1.5 rounded text-xs text-[#2A2A24] hover:bg-[#F6F5F0] transition-colors cursor-pointer"
                    >
                      <span className="font-semibold block text-[#1A1A1A]">{preset.label}</span>
                      <span className="text-[10px] text-[#7A7A70] line-clamp-1">{preset.prompt}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Prompt input */}
            <div className="flex-1 relative">
              <input
                type="text"
                value={userPrompt}
                onChange={(e) => setUserPrompt(e.target.value)}
                placeholder="Optional styling instructions..."
                className="w-full bg-[#FAF9F6] border border-[#DDDCD4] rounded-md pl-2.5 pr-6 py-1.5 text-xs text-[#1C1C1A] focus:outline-none focus:border-[#9A3412] shadow-xs"
              />
              {userPrompt && (
                <button
                  onClick={() => setUserPrompt('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8A8A7E] hover:text-[#1C1C1A] cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {/* Theme Dropdown */}
            <select
              value={selectedThemePref}
              onChange={(e) => setSelectedThemePref(e.target.value)}
              className="bg-[#FAF9F6] border border-[#DDDCD4] rounded-md px-2 py-1.5 text-xs text-[#1C1C1A] focus:outline-none focus:border-[#9A3412] shadow-xs cursor-pointer max-w-[120px] truncate"
            >
              <option value="auto">Auto Theme</option>
              <option value="editorial-aesthetic">Editorial</option>
              <option value="oxford-classic">Oxford</option>
              <option value="cambridge-crimson">Cambridge</option>
              <option value="mit-stem">MIT STEM</option>
              <option value="springer-emerald">Springer</option>
              <option value="norton-editorial">Norton</option>
              <option value="monochrome-modern">Monochrome</option>
              <option value="vintage-field-guide">Field Guide</option>
              <option value="brutalist-architect">Brutalist</option>
              <option value="avant-garde-fashion">Avant-Garde</option>
              <option value="retro-computational">Retro Terminal</option>
            </select>
          </div>

          {errorMsg && (
            <div className="p-2 bg-red-50 border border-red-200 rounded-md text-xs text-red-800 flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-red-600 shrink-0" />
              <span className="truncate">{errorMsg}</span>
            </div>
          )}

          {/* Action Row: Primary AI Button + Manual Studio toggle */}
          <div className="flex items-center gap-2">
            <button
              onClick={handleGenerateWithAi}
              disabled={isGenerating || !rawText.trim()}
              className="flex-1 py-2 px-3 rounded-md bg-[#9A3412] hover:bg-[#832B0E] disabled:bg-[#DDDCD4] disabled:text-[#8A8A80] text-white font-semibold text-xs transition-all shadow-xs flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
            >
              {isGenerating ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-white" />
                  <span>{generationStep || 'Typesetting...'}</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5 text-amber-200" />
                  <span>Typeset with AI</span>
                </>
              )}
            </button>

            <button
              onClick={onSwitchToManual}
              className="px-2.5 py-2 rounded-md bg-[#FAF9F6] hover:bg-[#F2F2EC] border border-[#DDDCD4] text-[#4A4A42] font-medium text-xs transition-colors flex items-center gap-1 cursor-pointer shadow-xs whitespace-nowrap"
              title="Switch to Manual Studio"
            >
              <Sliders className="w-3.5 h-3.5 text-[#66665E]" />
              <span className="hidden sm:inline">Manual Mode</span>
            </button>
          </div>
        </div>
      </div>

      {/* RIGHT COLUMN: Clean Live Typeset Canvas */}
      <div
        className={`w-full md:w-1/2 lg:w-[55%] flex flex-col h-full bg-[#EAE8E2] overflow-hidden ${
          previewTab === 'preview' ? 'flex' : 'hidden md:flex'
        }`}
      >
        {/* Header Bar */}
        <div className="px-4 py-2 border-b border-[#DCDCD4] bg-[#FAF9F6] flex items-center justify-between gap-2 no-print">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-[#1C1C1A] flex items-center gap-1.5">
              <Eye className="w-3.5 h-3.5 text-[#9A3412]" />
              Publication Preview
            </span>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white border border-[#DCDCD4] text-[#66665E]">
              {currentThemeObj.name}
            </span>
          </div>

          <div className="inline-flex rounded-md shadow-xs">
            <button
              onClick={handlePrint}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#2A2A24] bg-white hover:bg-[#F2F2EC] border border-[#DCDCD4] rounded-l-md transition-colors cursor-pointer"
              title="Save as Selectable Vector PDF via Browser Print"
            >
              <Printer className="w-3 h-3 text-[#9A3412]" />
              <span>Vector Print</span>
            </button>
            <button
              onClick={handleExportPdf}
              disabled={isExporting}
              className="inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold text-white bg-[#9A3412] hover:bg-[#832B0E] border border-[#9A3412] rounded-r-md transition-colors disabled:opacity-50 cursor-pointer"
              title="Direct Download PDF (bypasses print dialog)"
            >
              <Download className="w-3 h-3" />
              <span>{isExporting ? (exportStep || 'Saving...') : 'Download PDF'}</span>
            </button>
          </div>
        </div>

        {/* AI Notes (if present) */}
        {aiDesignNotes && (
          <div className="px-3 py-1 bg-white border-b border-[#E2E2DC] text-[11px] text-[#4A4A42] flex items-center justify-between gap-2 no-print">
            <div className="flex items-center gap-1.5 truncate">
              <Sparkles className="w-3 h-3 text-[#9A3412] shrink-0" />
              <span className="truncate italic text-[#66665E]">
                {aiDesignNotes}
              </span>
            </div>
            <button
              onClick={onSwitchToManual}
              className="font-semibold text-[#9A3412] hover:underline shrink-0 text-[11px] cursor-pointer"
            >
              Fine-tune →
            </button>
          </div>
        )}

        {/* Clean Paper Sheet Viewer */}
        <div className="flex-1 overflow-auto p-4 sm:p-6 flex justify-center items-start bg-[#EAE8E2]">
          <div
            id="ai-textbook-sheet"
            className="w-full flex flex-col items-center"
          >
            <TextbookRenderer
              metadata={metadata}
              blocks={parseResult.blocks}
              config={config}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
