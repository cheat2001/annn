import type { Book } from '@/services/platform';

/** A book for unit tests. */
export function makeBook(book: Partial<Book> = {}): Book {
  return {
    id: 1,
    path: '/books/a.epub',
    managed: false,
    format: 'epub',
    fileSize: 1000,
    title: 'A book',
    author: null,
    publisher: null,
    published: null,
    description: null,
    language: null,
    favorite: false,
    inspected: true,
    addedAt: '2026-01-01T00:00:00.000Z',
    lastOpenedAt: null,
    location: null,
    progress: 0,
    coverVersion: null,
    collections: [],
    missing: false,
    ...book,
  };
}
