import { ParsedBlock } from '../types';

export interface WritingHabitState {
  /** Words the writer wants to add on one writing day. */
  dailyGoal: number;
  /** Highest total word count seen on each day (`YYYY-MM-DD`). */
  history: Record<string, number>;
}

export const WRITING_HABIT_KEY = 'pixelhint:writing-habit:v1';
export const DEFAULT_DAILY_GOAL = 300;

const WORD_PATTERN = /[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu;

/** Counts words in plain text. Numbers and words with an apostrophe count as one word. */
export function countWords(text: string): number {
  const matches = (text || '').match(WORD_PATTERN);
  return matches ? matches.length : 0;
}

/** Reading time in minutes at about 200 words per minute (at least 1 minute for any text). */
export function readingMinutes(words: number): number {
  if (words <= 0) return 0;
  return Math.max(1, Math.ceil(words / 200));
}

function pushText(parts: string[], value?: string) {
  if (value && value.trim()) parts.push(value);
}

function collectTableText(table: ParsedBlock['tableData'], parts: string[]) {
  if (!table) return;
  pushText(parts, table.caption);
  table.headers?.forEach((cell) => pushText(parts, cell));
  table.rows?.forEach((row) => row.forEach((cell) => pushText(parts, cell)));
}

/** Counts the words the reader sees in the rendered blocks. */
export function countBlocksWords(blocks: ParsedBlock[]): number {
  let total = 0;
  for (const block of blocks) {
    if (!block) continue;
    const parts: string[] = [];
    const isListLike = block.type === 'list-ordered' || block.type === 'list-unordered';
    if (block.type === 'references' || block.type === 'toc') {
      block.items?.forEach((item) => pushText(parts, item));
    } else {
      // List blocks keep their words in items, not in rawText, so count them once.
      if (!isListLike) pushText(parts, block.rawText);
      if (block.formulaNotation && block.formulaNotation !== block.rawText) {
        pushText(parts, block.formulaNotation);
      }
      pushText(parts, block.title);
      pushText(parts, block.subtitle);
      pushText(parts, block.author);
      pushText(parts, block.statValue);
      pushText(parts, block.statLabel);
      if (block.questionText && block.questionText !== block.rawText) {
        pushText(parts, block.questionText);
      }
      pushText(parts, block.explanation);
      pushText(parts, block.hintOrAnswer);
      pushText(parts, block.correctAnswer);
      pushText(parts, block.imageAlt);
      pushText(parts, block.imageCaption);
      if (isListLike) {
        block.items?.forEach((item) => pushText(parts, item));
        block.nestedListItems?.forEach((item) => pushText(parts, item.text));
      }
      block.options?.forEach((option) => pushText(parts, option.text));
      collectTableText(block.tableData, parts);
      if (block.matchingData) {
        const data = block.matchingData;
        pushText(parts, data.title);
        pushText(parts, data.instruction);
        pushText(parts, data.leftColumnTitle);
        pushText(parts, data.rightColumnTitle);
        pushText(parts, data.explanation);
        data.leftItems?.forEach((item) => pushText(parts, item.text));
        data.rightItems?.forEach((item) => pushText(parts, item.text));
      }
    }
    total += countWords(parts.join(' '));
  }
  return total;
}

export function createDefaultHabitState(): WritingHabitState {
  return { dailyGoal: DEFAULT_DAILY_GOAL, history: {} };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function sanitizeHabitState(input: unknown): WritingHabitState {
  const fallback = createDefaultHabitState();
  if (!isRecord(input)) return fallback;
  const goal =
    typeof input.dailyGoal === 'number' && Number.isFinite(input.dailyGoal)
      ? Math.min(10000, Math.max(1, Math.round(input.dailyGoal)))
      : fallback.dailyGoal;
  const history: Record<string, number> = {};
  if (isRecord(input.history)) {
    for (const [day, count] of Object.entries(input.history)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(day) && typeof count === 'number' && Number.isFinite(count) && count >= 0) {
        history[day] = Math.round(count);
      }
    }
  }
  return { dailyGoal: goal, history };
}

export function loadHabitState(): WritingHabitState {
  if (typeof window === 'undefined') return createDefaultHabitState();
  try {
    const raw = window.localStorage.getItem(WRITING_HABIT_KEY);
    if (!raw) return createDefaultHabitState();
    return sanitizeHabitState(JSON.parse(raw));
  } catch {
    return createDefaultHabitState();
  }
}

export function saveHabitState(state: WritingHabitState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      WRITING_HABIT_KEY,
      JSON.stringify({ version: 1, dailyGoal: state.dailyGoal, history: state.history })
    );
  } catch {
    // Storage may be unavailable (private mode); the goal still works this session.
  }
}

/** Local calendar day as `YYYY-MM-DD`. */
export function dayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shiftDayKey(key: string, deltaDays: number): string {
  const [y, m, d] = key.split('-').map(Number);
  if (!y || !m || !d) return key;
  return dayKey(new Date(y, m - 1, d + deltaDays));
}

/** Keeps the highest word count seen for that day. Returns the same object when nothing changed. */
export function recordDayCount(
  state: WritingHabitState,
  day: string,
  words: number
): WritingHabitState {
  const current = state.history[day] || 0;
  if (words <= current) return state;
  return { ...state, history: { ...state.history, [day]: words } };
}

function maxBefore(history: Record<string, number>, day: string): number {
  let max = 0;
  for (const [key, value] of Object.entries(history)) {
    if (key < day && value > max) max = value;
  }
  return max;
}

/** Words added on one day: the day's highest count minus the highest count before that day. */
export function wordsAddedOn(state: WritingHabitState, day: string): number {
  const count = state.history[day];
  if (!count) return 0;
  return Math.max(0, count - maxBefore(state.history, day));
}

export interface WritingSummary {
  words: number;
  readingMinutes: number;
  todayWritten: number;
  dailyGoal: number;
  /** 0 to 100. */
  percent: number;
  /** Days in a row that met the goal, ending today or yesterday. */
  streak: number;
}

export function writingSummary(
  state: WritingHabitState,
  today: string,
  totalWords: number
): WritingSummary {
  const goal = Math.max(1, state.dailyGoal);
  const todayWritten = wordsAddedOn(state, today);
  const percent = Math.min(100, Math.round((todayWritten / goal) * 100));
  let streak = 0;
  let cursor = today;
  if (wordsAddedOn(state, today) < goal) cursor = shiftDayKey(today, -1);
  while (wordsAddedOn(state, cursor) >= goal) {
    streak += 1;
    cursor = shiftDayKey(cursor, -1);
    if (streak > 3650) break;
  }
  return {
    words: totalWords,
    readingMinutes: readingMinutes(totalWords),
    todayWritten,
    dailyGoal: goal,
    percent,
    streak
  };
}
