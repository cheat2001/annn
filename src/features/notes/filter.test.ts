import { expect, test } from 'vitest';
import type { Annotation } from '@/services/platform';
import { filterNotes } from './filter';

const note = (patch: Partial<Annotation>): Annotation => ({
  id: 1,
  bookId: 1,
  kind: 'highlight',
  color: 'amber',
  location: '',
  text: '',
  before: '',
  after: '',
  chapter: '',
  progress: 0,
  note: '',
  state: 'ok',
  createdAt: '',
  ...patch,
});

const notes = [
  note({ id: 1, text: 'The café by the river', note: 'Go back' }),
  note({ id: 2, kind: 'bookmark', text: 'ខ្ញុំចូលចិត្តអាន' }),
  note({ id: 3, text: 'A lost line', state: 'lost' }),
];
const ids = (...args: [Parameters<typeof filterNotes>[1], string]) =>
  filterNotes(notes, ...args).map(({ id }) => id);

test('searches passages and notes, whatever the accents, in any order', () => {
  expect(ids('all', 'river CAFE')).toEqual([1]);
  expect(ids('all', 'back')).toEqual([1]);
  expect(ids('all', 'ចូលចិត្ត')).toEqual([2]);
  expect(ids('all', '')).toEqual([1, 2, 3]);
});

test('filters by kind', () => {
  expect(ids('note', '')).toEqual([1]);
  expect(ids('bookmark', '')).toEqual([2]);
  expect(ids('lost', '')).toEqual([3]);
});
