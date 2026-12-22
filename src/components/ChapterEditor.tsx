import React, { useState, useRef, useEffect } from 'react';
import {
  Sparkles,
  Loader2,
  Plus,
  Trash2,
  Table as TableIcon,
  CheckSquare,
  ListOrdered,
  HelpCircle,
  BarChart2,
  BookOpen,
  Wand2,
  CheckCircle2,
  GitBranch
} from 'lucide-react';
import { AdaptationReport, ChapterMetadata, TextbookConfig, TextbookTheme } from '../types';
import { cleanAiArtifacts, stripAllCitations } from '../utils/aiCleaner';
import { AdaptationChangesBar } from './AdaptationChangesBar';

interface ChapterEditorProps {
  rawText: string;
  onChangeText: (text: string) => void;
  metadata: ChapterMetadata;
  onChangeMetadata: (metadata: ChapterMetadata) => void;
  config: TextbookConfig;
  onChangeConfig: (newConfig: TextbookConfig) => void;
  adaptationReport?: AdaptationReport;
  onAiSuccess?: (notes: string) => void;
}

const TEMPLATES = [
  {
    name: 'Flowchart',
    icon: GitBranch,
    snippet: `ANEMIA\n│\n┌────────────┼────────────┐\n↓            ↓            ↓\nMicrocytic   Normocytic   Macrocytic\n│            │            │\nRetics?      Retics?      Retics?\n/   \\        /   \\        /\n↓     ↑      ↓     ↑      ↓   ↑\nID    Thal   many  Hemo   B12 Retic-\nAI    HbE    causes bleed     ulocytosis\n      HbC          ↓\n                   drugs`
  },
  {
    name: 'Concept Tree',
    icon: GitBranch,
    snippet: `GROWTH\n│\n├── What is it?\n│   └── Increase in size\n│\n├── Why assess it?\n│   └── Detect abnormal growth/disease early\n│\n├── What affects it?\n│   ├── Genetic\n│   ├── Nutrition\n│   ├── Hormones\n│   └── Environment\n│\n└── How do we assess it?\n    ├── Anthropometry\n    │   ├── Weight\n    │   ├── Height\n    │   ├── Head circumference\n    │   └── Body proportions\n    ├── Bone age\n    └── Dental age`
  },
  {
    name: 'Table',
    icon: TableIcon,
    snippet: `TABLE: Comparative Overview\n| Metric | Baseline | Target |\n| Accuracy | 82.4% | 96.1% |\n| Latency | 140ms | 28ms |`
  },
  {
    name: 'MCQ',
    icon: CheckSquare,
    snippet: `MCQ 1: What is the primary function of the mechanism?\nA) Signal attenuation\nB) Coincidence detection\nC) Passive transport\nAnswer: B\nExplanation: Requires simultaneous activation to trigger.`
  },
  {
    name: 'Matching',
    icon: ListOrdered,
    snippet: `MATCHING: Match each item with its definition\n1. Structure A - A. Primary function\n2. Structure B - B. Secondary function\nAnswer: 1-A, 2-B`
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
  config,
  onChangeConfig,
  adaptationReport,
  onAiSuccess
}) => {
  const [isGenerating, setIsGenerating] = useState(false);
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [cleanFeedback, setCleanFeedback] = useState<string | null>(null);
  const addMenuRef = useRef<HTMLDivElement>(null);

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

  const handleCleanAiExtras = () => {
    if (!rawText.trim()) return;
    const result = cleanAiArtifacts(rawText);
    onChangeText(result.cleanedText);
    if (result.changesCount > 0) {
      setCleanFeedback(`Cleaned ${result.changesCount} AI artifact(s)`);
    } else {
      setCleanFeedback('Text is already clean & standard');
    }
    setTimeout(() => {
      setCleanFeedback(null);
    }, 3200);
  };

  const handleStripCitations = () => {
    if (!rawText.trim()) return;
    const result = stripAllCitations(rawText);
    onChangeText(result.cleanedText);
    if (result.count > 0) {
      setCleanFeedback(`Removed ${result.count} citation marker(s) from text`);
    } else {
      setCleanFeedback('No bracketed citations found in text');
    }
    setShowAddMenu(false);
    setTimeout(() => {
      setCleanFeedback(null);
    }, 3200);
  };

  const handleRunAiTypeset = async () => {
    if (!rawText.trim() || isGenerating) return;

    setIsGenerating(true);
    try {
      // First clean raw text before sending to typesetter
      const cleaned = cleanAiArtifacts(rawText).cleanedText;

      const response = await fetch('/api/ai/design-chapter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rawText: cleaned,
          themePreference: config.theme
        })
      });

      if (!response.ok) {
        throw new Error('AI typesetting failed');
      }

      const data = await response.json();

      if (data.formattedMarkdown) {
        onChangeText(data.formattedMarkdown);
      }

      if (data.chapterTitle || data.chapterNumber) {
        onChangeMetadata({
          chapterNumber: data.chapterNumber || metadata.chapterNumber,
          chapterTitle: data.chapterTitle || metadata.chapterTitle,
          chapterSubtitle: data.chapterSubtitle || metadata.chapterSubtitle
        });
      }

      if (data.theme && data.theme in config) {
        onChangeConfig({
          ...config,
          theme: data.theme as TextbookTheme,
          columnLayout: data.columnLayout || config.columnLayout,
          fontFamily: data.fontFamily || config.fontFamily
        });
      }

      if (onAiSuccess && data.aiDesignNotes) {
        onAiSuccess(data.aiDesignNotes);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsGenerating(false);
    }
  };

  const wordCount = rawText.split(/\s+/).filter(Boolean).length;
  const activeMode = config.contentMode || 'adapted';

  return (
    <div className="relative flex flex-col h-full bg-white select-none flex-1">
      {/* Content Mode Switcher & Smart Adapted Change Summary Bar */}
      <AdaptationChangesBar
        activeMode={activeMode}
        onSwitchMode={(mode) => onChangeConfig({ ...config, contentMode: mode })}
        adaptationReport={adaptationReport}
        hasText={Boolean(rawText.trim())}
      />

      {/* Pristine Textarea */}
      <div className="flex-1 p-4 sm:p-8 pb-24 sm:pb-8 flex flex-col min-h-0 overflow-hidden">
        <textarea
          value={rawText}
          onChange={(e) => onChangeText(e.target.value)}
          placeholder="Paste or write your lecture notes, draft, or chapter here..."
          className="w-full flex-1 bg-transparent text-base sm:text-[13px] text-neutral-800 font-mono leading-relaxed focus:outline-none resize-none selection:bg-neutral-200 placeholder:text-neutral-300"
          spellCheck={false}
        />
      </div>

      {/* Floating Feedback Toast */}
      {cleanFeedback && (
        <div className="absolute top-3 right-3 sm:top-4 sm:right-6 z-20 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-neutral-900 text-white text-xs shadow-lg animate-in fade-in slide-in-from-top-2 duration-150">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
          <span>{cleanFeedback}</span>
        </div>
      )}

      {/* Floating Bottom Minimal Controls Pill */}
      <div className="absolute bottom-16 sm:bottom-4 right-3 sm:right-6 flex items-center gap-1.5 sm:gap-2 z-10 bg-white/90 sm:bg-transparent backdrop-blur-sm sm:backdrop-blur-none p-1 sm:p-0 rounded-lg sm:rounded-none border border-neutral-200/80 sm:border-none shadow-sm sm:shadow-none">
        {/* Word Count */}
        <span className="text-[10px] sm:text-[11px] text-neutral-400 font-mono px-1 sm:px-2 select-none">
          {wordCount}w
        </span>

        {/* Clean AI Extras Button */}
        {rawText.trim() && (
          <button
            type="button"
            onClick={handleCleanAiExtras}
            title="Clean AI Artifacts (escaped dots, nested heading bolds, redundant dividers)"
            className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 text-xs text-neutral-700 hover:text-neutral-900 hover:bg-neutral-100 rounded-md transition-colors cursor-pointer border border-neutral-200/80 bg-white shadow-2xs"
          >
            <Wand2 className="w-3.5 h-3.5 text-indigo-600" />
            <span className="hidden md:inline">Clean AI</span>
          </button>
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
              <div className="border-t border-neutral-100 my-1" />
              <button
                type="button"
                onClick={handleCleanAiExtras}
                className="w-full text-left px-3.5 py-2 sm:py-1.5 hover:bg-indigo-50 flex items-center gap-2.5 sm:gap-2 text-indigo-700 transition-colors cursor-pointer font-medium text-sm sm:text-xs"
              >
                <Wand2 className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-indigo-600" />
                <span>Sanitize AI Noise</span>
              </button>
              <button
                type="button"
                onClick={handleStripCitations}
                className="w-full text-left px-3.5 py-2 sm:py-1.5 hover:bg-amber-50 flex items-center gap-2.5 sm:gap-2 text-amber-800 transition-colors cursor-pointer font-medium text-sm sm:text-xs"
                title="Permanently remove [1], [2], 【1†source】 markers from text"
              >
                <Trash2 className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-amber-600" />
                <span>Remove Citations [1]</span>
              </button>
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

        {/* AI Typeset Button */}
        <button
          type="button"
          onClick={handleRunAiTypeset}
          disabled={isGenerating || !rawText.trim()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:py-1 text-xs font-semibold text-white bg-neutral-900 hover:bg-neutral-800 disabled:opacity-40 rounded-md transition-colors cursor-pointer shadow-2xs"
        >
          {isGenerating ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : (
            <Sparkles className="w-3 h-3 text-amber-300" />
          )}
          <span>Typeset</span>
        </button>
      </div>
    </div>
  );
};

