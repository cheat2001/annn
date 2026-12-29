import type { Annotation } from '@/services/platform';

export const FILTERS = ['all', 'note', 'highlight', 'bookmark', 'lost'] as const;
export type Filter = (typeof FILTERS)[number];

const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Mn}/gu, (mark) => (/[\u0300-\u036f]/.test(mark) ? '' : mark))
    .toLowerCase();

export function filterNotes<T extends Annotation>(
  notes: T[],
  filter: Filter,
  query: string,
): T[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  return notes.filter((note) => {
    if (filter === 'note' && !note.note) return false;
    if (filter === 'lost' && note.state !== 'lost') return false;
    if ((filter === 'highlight' || filter === 'bookmark') && note.kind !== filter)
      return false;
    const text = fold(`${note.text} ${note.note} ${note.chapter}`);
    return words.every((word) => text.includes(word));
  });
}
