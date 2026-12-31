import React, { useState } from 'react';
import { BookOpen, X } from 'lucide-react';

const TOUR_STEPS: Array<{ title: string; text: string }> = [
  {
    title: 'Write in the page',
    text: 'Click a page and type, or import a .docx, .md or .txt file. Use “Add block” for a new paragraph and “Add image” for a picture. On a phone you can take a photo or pinch the page to zoom.'
  },
  {
    title: 'Set the look',
    text: 'Open Design to pick a theme, page size, margins and fonts. The page on screen is the page in the PDF.'
  },
  {
    title: 'Build the book',
    text: 'The left panel lists your chapters. Add or rename chapters, and save a backup file to open the book on another computer.'
  },
  {
    title: 'Export',
    text: 'Export PDF gives one chapter; Export book PDF joins all chapters and adds bookmarks. The Page tab has print-house crop marks and bleed.'
  }
];

export const TourCard: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [step, setStep] = useState(0);
  const item = TOUR_STEPS[step];
  const isLast = step === TOUR_STEPS.length - 1;

  return (
    <div
      className="fixed right-3 bottom-20 lg:bottom-12 z-[65] w-[min(92vw,340px)] rounded-2xl border border-neutral-200 bg-white shadow-2xl p-4 no-print"
      role="dialog"
      aria-label="Quick tour"
      data-testid="tour-card"
    >
      <div className="flex items-start justify-between gap-2 mb-1.5">
        <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-neutral-400">
          <BookOpen className="w-3.5 h-3.5" />
          Quick tour · {step + 1} of {TOUR_STEPS.length}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close tour"
          title="Close tour"
          className="w-7 h-7 -mt-1 -mr-1 inline-flex items-center justify-center rounded-lg text-neutral-400 hover:text-neutral-950 hover:bg-neutral-100 cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <h2 className="text-sm font-bold text-neutral-950">{item.title}</h2>
      <p className="mt-1 text-xs text-neutral-600 leading-relaxed">{item.text}</p>
      <div className="mt-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onClose}
          className="text-[11px] font-semibold text-neutral-500 hover:text-neutral-900 cursor-pointer"
        >
          Skip tour
        </button>
        <div className="flex items-center gap-1.5">
          {step > 0 && (
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              className="h-8 px-3 rounded-lg border border-neutral-200 bg-white text-[11px] font-semibold text-neutral-700 hover:border-neutral-400 cursor-pointer"
            >
              Back
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (isLast) onClose();
              else setStep((s) => s + 1);
            }}
            className="h-8 px-3 rounded-lg bg-neutral-950 text-white text-[11px] font-semibold hover:bg-neutral-800 cursor-pointer"
          >
            {isLast ? 'Finish' : 'Next'}
          </button>
        </div>
      </div>
    </div>
  );
};
