import { expect, test } from 'vitest';
import { makeBook } from '@/test-books';
import { arrange } from './shelf';

const books = [
  makeBook({ id: 1, title: 'Book 10', author: 'Zola', addedAt: '2026-01-01' }),
  makeBook({
    id: 2,
    title: 'book 9',
    author: null,
    addedAt: '2026-01-03',
    favorite: true,
  }),
  makeBook({
    id: 3,
    title: 'Été',
    author: 'Adler',
    addedAt: '2026-01-02',
    lastOpenedAt: '2026-02-01',
    progress: 0.4,
    collections: [7],
  }),
];
const ids = (options: Partial<Parameters<typeof arrange>[1]>) =>
  arrange(books, { filter: 'all', query: '', sort: 'added', ...options }).map(
    (b) => b.id,
  );

test('sorts by each order', () => {
  expect(ids({ sort: 'added' })).toEqual([2, 3, 1]);
  expect(ids({ sort: 'opened' })).toEqual([3, 2, 1]);
  expect(ids({ sort: 'title' })).toEqual([2, 1, 3]);
  expect(ids({ sort: 'author' })).toEqual([3, 1, 2]);
});

test('searches title and author, ignoring accents, capitals and word order', () => {
  expect(ids({ query: 'ete' })).toEqual([3]);
  expect(ids({ query: 'ZOLA book' })).toEqual([1]);
  expect(ids({ query: 'nothing' })).toEqual([]);
});

test('filters by reading, favorite and collection', () => {
  expect(ids({ filter: 'reading' })).toEqual([3]);
  expect(ids({ filter: 'favorites' })).toEqual([2]);
  expect(ids({ filter: { collection: 7 } })).toEqual([3]);
});
