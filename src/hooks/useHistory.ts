import { useCallback, useState } from 'react';

interface HistoryState<T> {
  past: T[];
  present: T;
  future: T[];
}

const HISTORY_LIMIT = 60;

/**
 * Undo/redo over any immutable value. Only callbacks that change the document go
 * through `update(..., true)`; design config changes are applied without history.
 */
export function useHistory<T>(initial: T) {
  const [state, setState] = useState<HistoryState<T>>(() => ({
    past: [],
    present: initial,
    future: []
  }));

  const update = useCallback((updater: T | ((prev: T) => T), recordHistory = true) => {
    setState((prev) => {
      const next =
        typeof updater === 'function' ? (updater as (p: T) => T)(prev.present) : updater;
      if (Object.is(next, prev.present)) return prev;
      if (!recordHistory) return { ...prev, present: next };
      return {
        past: [...prev.past.slice(-(HISTORY_LIMIT - 1)), prev.present],
        present: next,
        future: []
      };
    });
  }, []);

  const undo = useCallback(() => {
    setState((prev) => {
      if (prev.past.length === 0) return prev;
      const previous = prev.past[prev.past.length - 1];
      return {
        past: prev.past.slice(0, -1),
        present: previous,
        future: [prev.present, ...prev.future]
      };
    });
  }, []);

  const redo = useCallback(() => {
    setState((prev) => {
      if (prev.future.length === 0) return prev;
      const [next, ...rest] = prev.future;
      return {
        past: [...prev.past, prev.present],
        present: next,
        future: rest
      };
    });
  }, []);

  /** Replaces the current value and clears undo history (used on chapter switch). */
  const reset = useCallback((next: T) => {
    setState({ past: [], present: next, future: [] });
  }, []);

  return {
    present: state.present,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    update,
    undo,
    redo,
    reset
  };
}
