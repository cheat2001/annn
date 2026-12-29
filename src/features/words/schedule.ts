import { createEmptyCard, fsrs, Rating, type Card } from 'ts-fsrs';
import type { Word, WordPatch } from '@/services/platform';

const scheduler = fsrs();

export const GRADES = ['again', 'hard', 'good', 'easy'] as const;
export type Grade = (typeof GRADES)[number];

const RATINGS = {
  again: Rating.Again,
  hard: Rating.Hard,
  good: Rating.Good,
  easy: Rating.Easy,
} as const;

/** The stored schedule, or a fresh one if there is none or it cannot be read. */
function cardOf(word: Pick<Word, 'card'>, now: Date): Card {
  try {
    const card = JSON.parse(word.card) as Card;
    const due = new Date(card.due);
    if (Number.isNaN(due.getTime())) return createEmptyCard(now);
    return {
      ...card,
      due,
      last_review: card.last_review && new Date(card.last_review),
    };
  } catch {
    return createEmptyCard(now);
  }
}

export interface Outcome {
  patch: Required<Pick<WordPatch, 'card' | 'due' | 'status'>>;
  /** Minutes until the word comes back. */
  minutes: number;
}

/** What each answer would lead to, so its button can say when the word returns. */
export function outcomes(
  word: Pick<Word, 'card'>,
  now = new Date(),
): Record<Grade, Outcome> {
  const preview = scheduler.repeat(cardOf(word, now), now);
  const outcome = (grade: Grade): Outcome => {
    const { card } = preview[RATINGS[grade]];
    return {
      patch: {
        card: JSON.stringify(card),
        due: card.due.toISOString(),
        status: 'learning',
      },
      minutes: Math.round((card.due.getTime() - now.getTime()) / 60_000),
    };
  };
  return {
    again: outcome('again'),
    hard: outcome('hard'),
    good: outcome('good'),
    easy: outcome('easy'),
  };
}

export const isDue = (word: Pick<Word, 'status' | 'due'>, now = Date.now()) =>
  word.status !== 'known' && new Date(word.due).getTime() <= now;

export function formatWait(minutes: number): string {
  const format = (value: number, unit: 'minute' | 'hour' | 'day' | 'month' | 'year') =>
    new Intl.NumberFormat('en', { style: 'unit', unit, unitDisplay: 'short' }).format(
      Math.max(1, Math.round(value)),
    );
  if (minutes < 60) return format(minutes, 'minute');
  if (minutes < 60 * 24) return format(minutes / 60, 'hour');
  const days = minutes / 60 / 24;
  if (days < 45) return format(days, 'day');
  return days < 365 ? format(days / 30.4, 'month') : format(days / 365, 'year');
}
