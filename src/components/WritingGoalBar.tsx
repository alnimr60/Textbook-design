import React, { useEffect, useRef, useState } from 'react';
import { Target } from 'lucide-react';
import type { WritingSummary } from '../utils/writingStats';

function formatNumber(value: number): string {
  return Number(value || 0).toLocaleString();
}

/** Compact word count, reading time and daily writing goal with a small popover. */
export const WritingGoalBar: React.FC<{
  summary: WritingSummary;
  onGoalChange: (goal: number) => void;
}> = ({ summary, onGoalChange }) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div className="flex flex-wrap items-center justify-center gap-1.5" data-writing-goal>
      <span data-testid="word-count">{formatNumber(summary.words)} words</span>
      <span aria-hidden="true">·</span>
      <span>{summary.readingMinutes} min read</span>
      <span aria-hidden="true">·</span>
      <div className="relative" ref={rootRef}>
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          aria-haspopup="dialog"
          title="Daily writing goal"
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-neutral-100 hover:text-neutral-900 cursor-pointer"
        >
          <Target className="w-3 h-3" />
          <span>
            {formatNumber(summary.todayWritten)} / {formatNumber(summary.dailyGoal)} today
          </span>
          {summary.streak > 0 && (
            <span className="font-semibold text-amber-700">
              · {summary.streak} day{summary.streak === 1 ? '' : 's'}
            </span>
          )}
        </button>
        {open && (
          <div
            role="dialog"
            aria-label="Daily writing goal"
            data-writing-goal-panel
            className="absolute bottom-full mb-2 left-1/2 -translate-x-1/2 w-64 rounded-xl border border-neutral-200 bg-white shadow-xl p-3 z-[60] text-[11px] text-neutral-600"
          >
            <div className="flex items-center justify-between mb-1">
              <span className="font-bold text-neutral-800">Daily writing goal</span>
              <span className="font-semibold text-neutral-700">{summary.percent}%</span>
            </div>
            <div className="h-1.5 rounded-full bg-neutral-100 overflow-hidden mb-2">
              <div className="h-full rounded-full bg-neutral-900" style={{ width: `${summary.percent}%` }} />
            </div>
            <label className="block mb-1 font-semibold text-neutral-500" htmlFor="daily-writing-goal">
              Words per day
            </label>
            <input
              id="daily-writing-goal"
              type="number"
              min={1}
              max={10000}
              step={50}
              value={summary.dailyGoal}
              onChange={(e) => onGoalChange(Number(e.target.value))}
              className="w-full h-8 rounded-lg border border-neutral-200 px-2 text-xs text-neutral-900 outline-none focus:border-neutral-500"
            />
            <p className="mt-1.5 text-[10px] text-neutral-400 leading-snug">
              Counts new words added to this chapter each day.{' '}
              {summary.streak > 0
                ? `Streak: ${summary.streak} day${summary.streak === 1 ? '' : 's'} in a row.`
                : 'Meet the goal to start a streak.'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
