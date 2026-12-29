import { expect, test } from 'vitest';
import { sentencesIn } from './sentences';

const split = (text: string) =>
  sentencesIn(text).map(([start, end]) => text.slice(start, end));

test('splits English and Khmer into sentences', () => {
  expect(split('  Only the heron saw. “Who?” she asked!\n * * * ')).toEqual([
    'Only the heron saw.',
    '“Who?” she asked!',
  ]);
  expect(split('ខ្ញុំអានសៀវភៅ។ អ្នកអានអ្វី?')).toEqual(['ខ្ញុំអានសៀវភៅ។', 'អ្នកអានអ្វី?']);
});

test('does not stop after a title or an initial', () => {
  expect(split('Mr. Darcy met J. Smith. They spoke.')).toEqual([
    'Mr. Darcy met J. Smith.',
    'They spoke.',
  ]);
});
