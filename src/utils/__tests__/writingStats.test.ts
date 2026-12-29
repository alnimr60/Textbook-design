import { describe, expect, it } from 'vitest';
import { ParsedBlock } from '../../types';
import {
  countBlocksWords,
  countWords,
  dayKey,
  readingMinutes,
  recordDayCount,
  sanitizeHabitState,
  shiftDayKey,
  wordsAddedOn,
  writingSummary
} from '../writingStats';

describe('writing stats', () => {
  it('counts words and reading time', () => {
    expect(countWords('Growth is a key measure of health.')).toBe(7);
    expect(countWords('  ')).toBe(0);
    expect(readingMinutes(0)).toBe(0);
    expect(readingMinutes(150)).toBe(1);
    expect(readingMinutes(450)).toBe(3);
  });

  it('counts visible words in blocks without double counting', () => {
    const blocks: ParsedBlock[] = [
      { id: 'p', type: 'paragraph', rawText: 'One two three four.' },
      { id: 'l', type: 'list-ordered', rawText: 'red\nblue', items: ['red', 'blue'] },
      { id: 'r', type: 'references', rawText: '', items: ['[1] Smith J. Chart.'] }
    ];
    expect(countBlocksWords(blocks)).toBe(10);
  });

  it('records the highest count of each day and counts words added per day', () => {
    let state = sanitizeHabitState({ dailyGoal: 100, history: {} });
    state = recordDayCount(state, '2026-12-28', 500);
    state = recordDayCount(state, '2026-12-28', 450); // lower does not replace
    state = recordDayCount(state, '2026-12-29', 650);

    expect(state.history['2026-12-28']).toBe(500);
    expect(wordsAddedOn(state, '2026-12-28')).toBe(500);
    expect(wordsAddedOn(state, '2026-12-29')).toBe(150);
    expect(wordsAddedOn(state, '2026-12-27')).toBe(0);
  });

  it('shows goal progress and the streak of met days', () => {
    let state = sanitizeHabitState({ dailyGoal: 100, history: {} });
    state = recordDayCount(state, '2026-12-27', 150);
    state = recordDayCount(state, '2026-12-28', 300);
    state = recordDayCount(state, '2026-12-29', 380);

    const summary = writingSummary(state, '2026-12-29', 380);
    expect(summary.todayWritten).toBe(80);
    expect(summary.percent).toBe(80);
    expect(summary.streak).toBe(2); // today is not met yet, so 27 and 28 count

    const met = writingSummary(recordDayCount(state, '2026-12-29', 420), '2026-12-29', 420);
    expect(met.todayWritten).toBe(120);
    expect(met.percent).toBe(100);
    expect(met.streak).toBe(3);
  });

  it('moves between calendar days and cleans bad saved data', () => {
    expect(dayKey(new Date(2026, 11, 29))).toBe('2026-12-29');
    expect(shiftDayKey('2026-01-01', -1)).toBe('2025-12-31');
    expect(shiftDayKey('2026-03-01', 1)).toBe('2026-03-02');

    const cleaned = sanitizeHabitState({
      dailyGoal: -5,
      history: { '2026-12-29': 120, bad: 3, '2026-12-30': -2 }
    });
    expect(cleaned.dailyGoal).toBe(1);
    expect(cleaned.history).toEqual({ '2026-12-29': 120 });
  });
});
