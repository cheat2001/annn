import { expect, test } from 'vitest';
import { isWord, sentenceOf } from './words';

test('tells words from passages', () => {
  expect(isWord('lamp')).toBe(true);
  expect(isWord('“take care of”')).toBe(true);
  expect(isWord('សៀវភៅ')).toBe(true);
  expect(isWord('The lamp was still lit when')).toBe(false);
  expect(isWord('1984')).toBe(false);
  expect(isWord('…')).toBe(false);
});

test('finds the sentence a word was in', () => {
  const anchor = {
    location: '',
    before: 'It was late. She lit the ',
    text: 'lamp',
    after: ' and read. Then she slept.',
  };
  expect(sentenceOf(anchor)).toBe('She lit the lamp and read.');
  expect(sentenceOf({ ...anchor, before: '', after: '' })).toBe('lamp');
  expect(sentenceOf({ ...anchor, before: 'The end\nOne ', after: '\nNext' })).toBe(
    'One lamp',
  );
});

test('marks a sentence that was cut short', () => {
  const long = 'and so the river went on and on '.repeat(4);
  const sentence = sentenceOf({
    location: '',
    before: long,
    text: 'lamp',
    after: ` ${long}`,
  });
  expect(sentence.startsWith('… so the river')).toBe(true);
  expect(sentence.endsWith('…')).toBe(true);
});
