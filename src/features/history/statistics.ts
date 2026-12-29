import type { ReadingSession } from '@/services/platform';
import { localDay } from '@/features/reader/useReadingTime';

/** A day counts once someone has really sat down to read. */
const ENOUGH = 60;

export interface Day {
  day: string;
  seconds: number;
}

/** `days` before a day, by the calendar, so clock changes do not matter. */
export function daysBefore(day: string, days: number): string {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  return localDay(new Date(year, month - 1, date - days));
}

function byDay(sessions: ReadingSession[]): Map<string, number> {
  const days = new Map<string, number>();
  for (const { day, seconds } of sessions) days.set(day, (days.get(day) ?? 0) + seconds);
  return days;
}

/** The last `count` days, including the ones without reading. */
export function lastDays(
  sessions: ReadingSession[],
  today: string,
  count: number,
): Day[] {
  const days = byDay(sessions);
  return Array.from({ length: count }, (_, index) => {
    const day = daysBefore(today, count - 1 - index);
    return { day, seconds: days.get(day) ?? 0 };
  });
}

/** Days in a row. Today does not break it, because today is not over. */
export function daysInARow(sessions: ReadingSession[], today: string): number {
  const days = byDay(sessions);
  const read = (day: string) => (days.get(day) ?? 0) >= ENOUGH;
  let day = read(today) ? today : daysBefore(today, 1);
  let count = 0;
  while (read(day)) {
    count++;
    day = daysBefore(day, 1);
  }
  return count;
}

export type PartOfDay = 'morning' | 'afternoon' | 'evening' | 'night';

/** When most reading happens, once there is enough to tell. */
export function usualTime(sessions: ReadingSession[]): PartOfDay | null {
  const times: Record<PartOfDay, number> = {
    morning: 0,
    afternoon: 0,
    evening: 0,
    night: 0,
  };
  for (const { startedAt, seconds } of sessions) {
    const hour = new Date(startedAt).getHours();
    const part =
      hour < 5 || hour >= 22
        ? 'night'
        : hour < 12
          ? 'morning'
          : hour < 18
            ? 'afternoon'
            : 'evening';
    times[part] += seconds;
  }
  const total = Object.values(times).reduce((sum, time) => sum + time, 0);
  const days = [...byDay(sessions).values()].filter((time) => time >= ENOUGH).length;
  if (days < 5) return null;
  const [best] = Object.entries(times).sort((a, b) => b[1] - a[1]) as [
    [PartOfDay, number],
  ];
  return best[1] > total / 2 ? best[0] : null;
}

export interface HistoryDay {
  day: string;
  books: { key: string; bookId: number | null; title: string; seconds: number }[];
}

/** What was read on each day, latest first. */
export function history(sessions: ReadingSession[]): HistoryDay[] {
  const days = new Map<string, Map<string, HistoryDay['books'][number]>>();
  for (const { day, bookId, title, seconds } of sessions) {
    const books = days.get(day) ?? new Map();
    days.set(day, books);
    const key = bookId === null ? `t:${title}` : `b:${bookId}`;
    const book = books.get(key) ?? { key, bookId, title, seconds: 0 };
    books.set(key, { ...book, seconds: book.seconds + seconds });
  }
  return [...days]
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([day, books]) => ({
      day,
      books: [...books.values()].sort((a, b) => b.seconds - a.seconds),
    }));
}

export const total = (days: { seconds: number }[]) =>
  days.reduce((sum, { seconds }) => sum + seconds, 0);
