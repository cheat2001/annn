import { expect, test } from 'vitest';
import type { ReadingSession } from '@/services/platform';
import { daysBefore, daysInARow, history, lastDays, usualTime } from './statistics';

const session = (day: string, seconds: number, patch: Partial<ReadingSession> = {}) => ({
  id: 1,
  bookId: 1,
  title: 'Quiet Hours',
  day,
  startedAt: `${day}T20:30:00`,
  seconds,
  ...patch,
});

test('counts days across months and leaves gaps empty', () => {
  expect(daysBefore('2026-03-01', 1)).toBe('2026-02-28');
  const sessions = [session('2026-03-01', 60), session('2026-03-01', 30)];
  expect(lastDays(sessions, '2026-03-01', 2)).toEqual([
    { day: '2026-02-28', seconds: 0 },
    { day: '2026-03-01', seconds: 90 },
  ]);
});

test('today does not break days in a row, but a missed day does', () => {
  const sessions = [
    session('2026-03-02', 600),
    session('2026-03-01', 600),
    session('2026-02-27', 600),
  ];
  expect(daysInARow(sessions, '2026-03-02')).toBe(2);
  expect(daysInARow(sessions, '2026-03-03')).toBe(2);
  expect(daysInARow(sessions, '2026-03-04')).toBe(0);
  expect(daysInARow([session('2026-03-02', 15)], '2026-03-02')).toBe(0);
});

test('only names a usual time when there is one', () => {
  const days = ['01', '02', '03', '04', '05'].map((day) => `2026-03-${day}`);
  const evenings = days.map((day) => session(day, 600));
  expect(usualTime(evenings)).toBe('evening');
  expect(usualTime(evenings.slice(1))).toBeNull();
  const mornings = days.map((day) => session(day, 600, { startedAt: `${day}T08:00:00` }));
  expect(usualTime([...evenings, ...mornings])).toBeNull();
});

test('groups history by day and book, and keeps removed books', () => {
  const sessions = [
    session('2026-03-01', 60),
    session('2026-03-02', 60),
    session('2026-03-02', 100, { bookId: null, title: 'Gone' }),
    session('2026-03-02', 30),
  ];
  expect(history(sessions)).toMatchObject([
    {
      day: '2026-03-02',
      books: [
        { title: 'Gone', bookId: null, seconds: 100 },
        { title: 'Quiet Hours', seconds: 90 },
      ],
    },
    { day: '2026-03-01' },
  ]);
});
