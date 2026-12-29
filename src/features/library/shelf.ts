import type { Book } from '@/services/platform';
import type { LibrarySort } from '@/stores/settings';

export type Filter = 'all' | 'reading' | 'favorites' | { collection: number };

const byText = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

/** Ignores capitals and accents, so "sok" finds "Sôk". */
function plain(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export const isReading = (book: Book) => book.progress > 0 && book.progress < 0.995;

function matches(book: Book, filter: Filter): boolean {
  if (filter === 'all') return true;
  if (filter === 'reading') return isReading(book);
  if (filter === 'favorites') return book.favorite;
  return book.collections.includes(filter.collection);
}

const COMPARE: Record<LibrarySort, (a: Book, b: Book) => number> = {
  opened: (a, b) =>
    (b.lastOpenedAt ?? '').localeCompare(a.lastOpenedAt ?? '') || COMPARE.added(a, b),
  added: (a, b) => b.addedAt.localeCompare(a.addedAt) || b.id - a.id,
  title: (a, b) => byText.compare(a.title, b.title),
  // Books without an author go last.
  author: (a, b) =>
    Number(!a.author) - Number(!b.author) ||
    byText.compare(a.author ?? '', b.author ?? '') ||
    COMPARE.title(a, b),
};

export function arrange(
  books: Book[],
  { filter, query, sort }: { filter: Filter; query: string; sort: LibrarySort },
): Book[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  return books
    .filter((book) => {
      const text = plain(`${book.title} ${book.author ?? ''}`);
      return matches(book, filter) && words.every((word) => text.includes(word));
    })
    .sort(COMPARE[sort]);
}
