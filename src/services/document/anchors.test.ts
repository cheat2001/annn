import { expect, test } from 'vitest';
import { findAnchor, sameText } from './anchors';

const anchor = (text: string, before = '', after = '') => ({
  location: '',
  text,
  before,
  after,
});
const found = (text: string, a: ReturnType<typeof anchor>) => {
  const match = findAnchor(text, a);
  return match && text.slice(match.start, match.end);
};

test('finds text that moved, even if its lines break differently', () => {
  const text = 'A new preface. She lit the\n  lamp and began to read.';
  expect(found(text, anchor('the lamp', 'She lit', 'and began to read'))).toBe(
    'the\n  lamp',
  );
});

test('uses the surrounding words to choose between repeats', () => {
  const text = 'red lamp on the left wall. blue lamp on the right wall.';
  const match = findAnchor(text, anchor('lamp', 'left wall. blue', 'on the right'));
  expect(match?.start).toBe(text.lastIndexOf('lamp'));
});

test('refuses to guess', () => {
  expect(found('lamp lamp', anchor('lamp'))).toBeNull();
  expect(found('nothing here', anchor('lamp'))).toBeNull();
  // The word exists, but nowhere near the words it was highlighted beside.
  expect(
    found('the lamp was sold', anchor('lamp', 'she carefully lit', 'before opening it')),
  ).toBeNull();
});

test('works for Khmer, which has no spaces between words', () => {
  const text = 'ខ្ញុំចូលចិត្តអានសៀវភៅនៅពេលល្ងាច';
  expect(found(text, anchor('អាន', 'ខ្ញុំចូលចិត្ត', 'សៀវភៅនៅពេល'))).toBe('អាន');
});

test('compares passages regardless of white space', () => {
  expect(sameText('a  b\nc', ' a b c ')).toBe(true);
  expect(sameText('a b', 'a c')).toBe(false);
});

test('a unique sentence survives when everything around it changes', () => {
  const anchor = {
    location: '',
    text: 'Only the heron saw the boat leave.',
    before: 'Evening',
    after: 'A green door stood open.',
  };
  const now = 'A new preface. Only the heron saw the boat leave. Something else follows.';
  expect(findAnchor(now, anchor)?.start).toBe(15);
  // Twice, with no neighbour to tell them apart, is a guess.
  expect(findAnchor(`${now} ${now}`, anchor)).toBeNull();
  // A short phrase is never distinct enough on its own.
  expect(findAnchor('He saw the boat go.', { ...anchor, text: 'the boat' })).toBeNull();
});
