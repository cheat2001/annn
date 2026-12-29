import { expect, test } from 'vitest';
import { findAll, joinItems, parsePlace, parseRange, rangeLocation } from './pdf-text';

const item = (str: string, hasEOL = false) => ({ str, hasEOL }) as never;

test('joins lines with a space, and remembers where each item starts', () => {
  const page = joinItems({ items: [item('the '), item('lamp', true), item('was lit')] });
  expect(page.text).toBe('the lamp was lit');
  expect(page.starts).toEqual([0, 4, 9]);
});

test('locations survive a round trip', () => {
  const range = { startPage: 3, start: 10, endPage: 4, end: 25 };
  expect(parseRange(rangeLocation(range))).toEqual(range);
  expect(parsePlace('pdf:12@0.3500')).toEqual({ page: 12, offset: 0.35 });
  expect(parsePlace(rangeLocation(range))?.page).toBe(3);
  expect(parsePlace('epubcfi(/6/4)')).toBeNull();
});

test('search ignores capitals and line breaks and takes symbols literally', () => {
  expect([...findAll('The Lamp\n was; the lamp.', 'the lamp')]).toEqual([
    [0, 8],
    [15, 23],
  ]);
  expect([...findAll('cost (usd) 5', '(USD)')]).toEqual([[5, 10]]);
  expect([...findAll('abc', '  ')]).toEqual([]);
});
