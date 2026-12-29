import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Replace, ReplaceAll, X } from 'lucide-react';
import { findMatches, replaceAllMatches, replaceMatchAt, type FindMatch } from '../utils/findReplace';

interface FindReplaceBarProps {
  /** Chapter text used for the search. */
  text: string;
  /** Called with the new chapter text after a replace. */
  onReplaceText: (next: string) => void;
  /** Scroll to the page block that holds this match. */
  onJumpToMatch: (match: FindMatch) => void;
  onClose: () => void;
}

const inputClass =
  'h-8 min-w-0 rounded-lg border border-neutral-200 bg-white px-2.5 text-xs text-neutral-900 outline-none focus:border-neutral-500';
const smallButton =
  'h-8 px-2.5 inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-white text-[11px] font-semibold text-neutral-700 hover:text-neutral-950 hover:border-neutral-400 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer';

export const FindReplaceBar: React.FC<FindReplaceBarProps> = ({
  text,
  onReplaceText,
  onJumpToMatch,
  onClose
}) => {
  const [query, setQuery] = useState('');
  const [replacement, setReplacement] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [index, setIndex] = useState(0);
  const [status, setStatus] = useState('');

  const matches = useMemo(
    () => findMatches(text, query, { caseSensitive, wholeWord }),
    [text, query, caseSensitive, wholeWord]
  );

  useEffect(() => {
    setStatus('');
  }, [query, replacement, caseSensitive, wholeWord]);

  useEffect(() => {
    setIndex((prev) => (matches.length === 0 ? 0 : Math.min(prev, matches.length - 1)));
  }, [matches]);

  const current = matches.length > 0 ? matches[Math.min(index, matches.length - 1)] : null;

  const go = (nextIndex: number) => {
    if (matches.length === 0) return;
    const wrapped = ((nextIndex % matches.length) + matches.length) % matches.length;
    setIndex(wrapped);
    onJumpToMatch(matches[wrapped]);
  };

  const handleReplace = () => {
    if (!current) return;
    const next = replaceMatchAt(text, current, replacement);
    if (next === text) return;
    onReplaceText(next);
    setStatus('Replaced one match.');
  };

  const handleReplaceAll = () => {
    const result = replaceAllMatches(text, query, replacement, { caseSensitive, wholeWord });
    if (result.count === 0) return;
    onReplaceText(result.text);
    setStatus(`Replaced ${result.count} match${result.count === 1 ? '' : 'es'}.`);
  };

  return (
    <div
      className="flex flex-wrap items-center gap-1.5 px-3 py-2 bg-neutral-50/80 no-print"
      data-find-replace
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onClose();
        } else if (e.key === 'Enter' && (e.target as HTMLElement).dataset.findInput !== undefined) {
          e.preventDefault();
          go(e.shiftKey ? index - 1 : index + 1);
        }
      }}
    >
      <input
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Find in chapter"
        aria-label="Find in chapter"
        data-find-input
        data-testid="find-input"
        className={`${inputClass} w-44 flex-1 max-w-xs`}
      />
      <span className="text-[11px] text-neutral-500 tabular-nums min-w-[64px]" data-testid="find-count">
        {query ? (matches.length === 0 ? 'No matches' : `${index + 1} of ${matches.length}`) : ''}
      </span>
      <button
        type="button"
        onClick={() => go(index - 1)}
        disabled={matches.length === 0}
        title="Previous match (Shift+Enter)"
        aria-label="Previous match"
        className={`${smallButton} px-2`}
      >
        <ChevronUp className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={() => go(index + 1)}
        disabled={matches.length === 0}
        title="Next match (Enter)"
        aria-label="Next match"
        className={`${smallButton} px-2`}
      >
        <ChevronDown className="w-3.5 h-3.5" />
      </button>
      <input
        type="text"
        value={replacement}
        onChange={(e) => setReplacement(e.target.value)}
        placeholder="Replace with"
        aria-label="Replace with"
        data-testid="replace-input"
        className={`${inputClass} w-40 flex-1 max-w-xs`}
      />
      <button
        type="button"
        onClick={handleReplace}
        disabled={!current}
        title="Replace the current match"
        className={smallButton}
      >
        <Replace className="w-3.5 h-3.5" />
        <span>Replace</span>
      </button>
      <button
        type="button"
        onClick={handleReplaceAll}
        disabled={matches.length === 0}
        title="Replace every match in the chapter"
        className={smallButton}
      >
        <ReplaceAll className="w-3.5 h-3.5" />
        <span>All</span>
      </button>
      <label className="inline-flex items-center gap-1 text-[11px] text-neutral-600 cursor-pointer select-none">
        <input type="checkbox" checked={caseSensitive} onChange={(e) => setCaseSensitive(e.target.checked)} />
        Match case
      </label>
      <label className="inline-flex items-center gap-1 text-[11px] text-neutral-600 cursor-pointer select-none">
        <input type="checkbox" checked={wholeWord} onChange={(e) => setWholeWord(e.target.checked)} />
        Whole word
      </label>
      {status && (
        <span className="text-[11px] text-emerald-700 font-semibold" role="status">
          {status}
        </span>
      )}
      <button
        type="button"
        onClick={onClose}
        title="Close find and replace"
        aria-label="Close find and replace"
        className={`${smallButton} ml-auto px-2`}
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
