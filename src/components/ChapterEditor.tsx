import React, { useState, useRef, useEffect } from 'react';
import {
  Plus,
  Trash2,
  Table as TableIcon,
  CheckSquare,
  ListOrdered,
  BarChart2,
  BookOpen,
  Sparkles,
  GitBranch,
  FileUp,
  Loader2,
  ScanText
} from 'lucide-react';
import { ChapterMetadata, PasteHint, StructureDetection } from '../types';
import { htmlToPlainTextAndHints } from '../utils/richTextImport';

export interface StructureSummary {
  detections: StructureDetection[];
  autoDetect: boolean;
  onToggleAutoDetect: (enabled: boolean) => void;
  counts: Array<{ label: string; count: number }>;
}

interface ChapterEditorProps {
  rawText: string;
  onChangeText: (text: string) => void;
  metadata: ChapterMetadata;
  onChangeMetadata: (patch: Partial<ChapterMetadata>) => void;
  structure?: StructureSummary;
  onUploadDocx?: (file: File) => void;
  isImportingDocx?: boolean;
  onPasteHints?: (hints: PasteHint[]) => void;
}

const TEMPLATES = [
  {
    name: 'Flowchart',
    icon: GitBranch,
    snippet: `ANEMIA
│
┌────────────┼────────────┐
↓            ↓            ↓
Microcytic   Normocytic   Macrocytic
│            │            │
Retics?      Retics?      Retics?
/   \\        /   \\        /
↓     ↑      ↓     ↑      ↓   ↑
ID    Thal   many  Hemo   B12 Retic-
AI    HbE    causes bleed     ulocytosis
      HbC          ↓
                   drugs`
  },
  {
    name: 'Concept Tree',
    icon: GitBranch,
    snippet: `GROWTH
│
├── What is it?
│   └── Increase in size
│
├── Why assess it?
│   └── Detect abnormal growth/disease early
│
├── What affects it?
│   ├── Genetic
│   ├── Nutrition
│   ├── Hormones
│   └── Environment
│
└── How do we assess it?
    ├── Anthropometry
    │   ├── Weight
    │   ├── Height
    │   ├── Head circumference
    │   └── Body proportions
    ├── Bone age
    └── Dental age`
  },
  {
    name: 'Table',
    icon: TableIcon,
    snippet: `TABLE: Comparative Overview
| Metric | Baseline | Target |
| Accuracy | 82.4% | 96.1% |
| Latency | 140ms | 28ms |`
  },
  {
    name: 'MCQ',
    icon: CheckSquare,
    snippet: `MCQ 1: What is the primary function of the mechanism?
A) Signal attenuation
B) Coincidence detection
C) Passive transport
Answer: B
Explanation: Requires simultaneous activation to trigger.`
  },
  {
    name: 'Matching',
    icon: ListOrdered,
    snippet: `MATCHING: Match each item with its definition
1. Structure A - A. Primary function
2. Structure B - B. Secondary function
Answer: 1-A, 2-B`
  },
  {
    name: 'Stat Callout',
    icon: BarChart2,
    snippet: `STAT: 99.4% | Key empirical finding across experimental conditions`
  },
  {
    name: 'Definition',
    icon: BookOpen,
    snippet: `DEFINITION: Core Concept: Formal definition of the term or phenomenon.`
  },
  {
    name: 'So What? Factor',
    icon: Sparkles,
    snippet: `THE "SO WHAT?" FACTOR: A cord lipoma is a diagnostic red flag. Because it originates from the preperitoneal plane, it often "drags" the peritoneum with it as it descends.`
  }
];

export const ChapterEditor: React.FC<ChapterEditorProps> = ({
  rawText,
  onChangeText,
  metadata,
  onChangeMetadata,
  structure,
  onUploadDocx,
  isImportingDocx = false,
  onPasteHints
}) => {
  const [showAddMenu, setShowAddMenu] = useState(false);
  const addMenuRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (addMenuRef.current && !addMenuRef.current.contains(e.target as Node)) {
        setShowAddMenu(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleInsert = (snippet: string) => {
    const next = rawText.trim() ? `${rawText}\n\n${snippet}` : snippet;
    onChangeText(next);
    setShowAddMenu(false);
  };

  const wordCount = rawText.split(/\s+/).filter(Boolean).length;

  /**
   * Rich paste (web pages, Word, Google Docs): keep the editor text plain and readable,
   * but remember headings/quotes as hidden hints so the preview keeps their structure.
   */
  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const html = e.clipboardData?.getData('text/html');
    if (!html) return;
    const converted = htmlToPlainTextAndHints(html);
    if (!converted.plainText.trim()) return;
    // Only intercept when the paste actually carries structure worth preserving.
    if (converted.hints.length === 0) return;

    e.preventDefault();
    const target = e.currentTarget;
    const start = target.selectionStart ?? rawText.length;
    const end = target.selectionEnd ?? rawText.length;
    const before = rawText.slice(0, start);
    const after = rawText.slice(end);
    const prefix = before && !/\n\s*\n$/.test(before) ? (/\n$/.test(before) ? '\n' : '\n\n') : '';
    const suffix = after && !/^\s*\n/.test(after) ? '\n\n' : '';
    const next = before + prefix + converted.plainText + suffix + after;
    onChangeText(next);
    onPasteHints?.(converted.hints);

    const caret = (before + prefix + converted.plainText).length;
    requestAnimationFrame(() => {
      target.setSelectionRange(caret, caret);
    });
  };

  return (
    <div className="relative flex flex-col h-full bg-white select-none flex-1">
      {/* Editable Chapter Identity */}
      <div className="px-4 sm:px-8 pt-4 sm:pt-6 pb-3 border-b border-neutral-100 bg-white shrink-0 no-print">
        <div className="flex flex-col gap-1.5 max-w-3xl">
          <input
            type="text"
            value={metadata.chapterNumber || ''}
            onChange={(e) => onChangeMetadata({ chapterNumber: e.target.value })}
            placeholder="CHAPTER 1"
            aria-label="Chapter number"
            className="w-full bg-transparent text-[10px] font-bold uppercase tracking-[0.22em] text-neutral-400 placeholder:text-neutral-300 focus:outline-none focus:text-neutral-700 font-sans"
          />
          <input
            type="text"
            value={metadata.chapterTitle || ''}
            onChange={(e) => onChangeMetadata({ chapterTitle: e.target.value })}
            placeholder="Chapter title"
            aria-label="Chapter title"
            className="w-full bg-transparent text-lg sm:text-xl font-bold text-neutral-900 placeholder:text-neutral-300 focus:outline-none font-serif leading-tight"
          />
          <input
            type="text"
            value={metadata.chapterSubtitle || ''}
            onChange={(e) => onChangeMetadata({ chapterSubtitle: e.target.value })}
            placeholder="Optional subtitle"
            aria-label="Chapter subtitle"
            className="w-full bg-transparent text-xs italic text-neutral-500 placeholder:text-neutral-300 focus:outline-none font-serif"
          />
        </div>

        {structure && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
            <label className="inline-flex items-center gap-1.5 text-neutral-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={structure.autoDetect}
                onChange={(e) => structure.onToggleAutoDetect(e.target.checked)}
                className="w-3.5 h-3.5 rounded accent-neutral-900 cursor-pointer"
              />
              <ScanText className="w-3.5 h-3.5 text-neutral-400" />
              <span className="font-semibold">Auto-detect structure</span>
            </label>
            {structure.counts.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                {structure.counts.map((c) => (
                  <span
                    key={c.label}
                    className="px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-600 border border-neutral-200/70"
                  >
                    {c.count} {c.label}
                  </span>
                ))}
              </div>
            ) : (
              <span className="text-neutral-400">Plain text stays plain unless you insert a template.</span>
            )}
          </div>
        )}
      </div>

      {/* Main Textarea */}
      <div className="flex-1 p-4 sm:px-8 sm:py-6 pb-24 sm:pb-8 flex flex-col min-h-0 overflow-hidden">
        <textarea
          value={rawText}
          onChange={(e) => onChangeText(e.target.value)}
          onPaste={handlePaste}
          placeholder="Paste or write your lecture notes, draft, or chapter here..."
          className="w-full flex-1 bg-transparent text-base sm:text-[13px] text-neutral-800 font-mono leading-relaxed focus:outline-none resize-none selection:bg-neutral-200 placeholder:text-neutral-300"
          spellCheck={false}
        />
      </div>

      {/* Floating Bottom Minimal Controls Pill */}
      <div className="absolute bottom-16 sm:bottom-4 right-3 sm:right-6 flex items-center gap-1.5 sm:gap-2 z-10 bg-white/90 sm:bg-transparent backdrop-blur-sm sm:backdrop-blur-none p-1 sm:p-0 rounded-lg sm:rounded-none border border-neutral-200/80 sm:border-none shadow-sm sm:shadow-none">
        <span className="text-[10px] sm:text-[11px] text-neutral-400 font-mono px-1 sm:px-2 select-none">
          {wordCount}w
        </span>

        {onUploadDocx && (
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onUploadDocx(file);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isImportingDocx}
              title="Import a Word .docx file"
              className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 text-xs text-neutral-700 hover:text-neutral-900 hover:bg-neutral-100 rounded-md transition-colors cursor-pointer border border-neutral-200/80 bg-white shadow-2xs disabled:opacity-50"
            >
              {isImportingDocx ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileUp className="w-3.5 h-3.5 text-neutral-500" />
              )}
              <span className="hidden md:inline">Import DOCX</span>
            </button>
          </>
        )}

        {/* Insert Snippet Button */}
        <div className="relative" ref={addMenuRef}>
          <button
            type="button"
            onClick={() => setShowAddMenu(!showAddMenu)}
            title="Insert Template"
            className="p-1.5 text-neutral-500 hover:text-neutral-800 hover:bg-neutral-100 rounded-md transition-colors cursor-pointer border border-neutral-200/60 bg-white shadow-2xs"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>

          {showAddMenu && (
            <div className="fixed inset-x-4 bottom-24 sm:inset-auto sm:absolute sm:bottom-full sm:right-0 sm:mb-2 max-w-sm sm:w-48 bg-white rounded-xl sm:rounded-lg shadow-2xl sm:shadow-lg border border-neutral-200 py-1.5 text-xs animate-in fade-in duration-100 z-50">
              <div className="px-3 py-1 text-[10px] font-bold text-neutral-400 uppercase tracking-wider border-b border-neutral-100 sm:hidden">
                Insert Building Block
              </div>
              {TEMPLATES.map((item, idx) => {
                const Icon = item.icon;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleInsert(item.snippet)}
                    className="w-full text-left px-3.5 py-2 sm:py-1.5 hover:bg-neutral-50 flex items-center gap-2.5 sm:gap-2 text-neutral-700 transition-colors cursor-pointer text-sm sm:text-xs"
                  >
                    <Icon className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-neutral-400" />
                    <span>{item.name}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Clear Button */}
        {rawText.trim() && (
          <button
            type="button"
            onClick={() => onChangeText('')}
            title="Clear text"
            className="p-1.5 text-neutral-400 hover:text-rose-600 hover:bg-neutral-100 rounded-md transition-colors cursor-pointer border border-neutral-200/60 bg-white shadow-2xs"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
};
