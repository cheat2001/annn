import { expect, test } from 'vitest';
import { formatWait, GRADES, isDue, outcomes } from './schedule';

const now = new Date('2026-01-01T09:00:00Z');

test('better answers bring a word back later', () => {
  const next = outcomes({ card: '' }, now);
  const waits = GRADES.map((grade) => next[grade].minutes);
  expect(waits).toEqual([...waits].sort((a, b) => a - b));
  expect(next.again.minutes).toBeLessThan(30);
  expect(next.easy.minutes).toBeGreaterThan(24 * 60);
});

test('waits grow with every success, through being stored', () => {
  let card = '';
  let at = now;
  const waits: number[] = [];
  for (let i = 0; i < 5; i++) {
    const { patch, minutes } = outcomes({ card }, at).good;
    card = patch.card;
    at = new Date(patch.due);
    waits.push(minutes);
  }
  expect(waits.at(-1)).toBeGreaterThan(waits[2]! * 2);
});

test('a schedule that cannot be read starts again', () => {
  for (const card of ['{', '{}', 'null']) {
    expect(outcomes({ card }, now).good.minutes).toBeGreaterThan(0);
  }
});

test('known words are never due', () => {
  const due = now.toISOString();
  expect(isDue({ status: 'new', due }, now.getTime())).toBe(true);
  expect(isDue({ status: 'learning', due }, now.getTime() - 1)).toBe(false);
  expect(isDue({ status: 'known', due }, now.getTime())).toBe(false);
});

test('describes waits briefly', () => {
  expect([0, 10, 120, 60 * 24 * 3, 60 * 24 * 90].map(formatWait)).toEqual([
    '1 min',
    '10 min',
    '2 hr',
    '3 days',
    '3 mths',
  ]);
});
