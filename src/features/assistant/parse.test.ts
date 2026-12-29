import { expect, test } from 'vitest';
import { parseAnswer } from './parse';

test('reads references, emphasis and lists', () => {
  const [first, list] = parseAnswer(
    'The **keeper** lit it [2, 3].\n\n1. One\n\n2. *Two* `x`\n   more',
  );
  expect(first).toEqual({
    type: 'paragraph',
    content: [
      { type: 'text', text: 'The ' },
      { type: 'strong', text: 'keeper' },
      { type: 'text', text: ' lit it ' },
      { type: 'reference', numbers: [2, 3] },
      { type: 'text', text: '.' },
    ],
  });
  expect(list).toMatchObject({
    type: 'list',
    ordered: true,
    items: [[{}], [{}, {}, {}, {}]],
  });
});

test('sets knowledge from outside the book apart', () => {
  for (const text of [
    'Beyond the book: Lamps burned oil.',
    '**Beyond the book:** Lamps burned oil.',
  ])
    expect(parseAnswer(`It was lit.\n\n${text}`)[1]).toEqual({
      type: 'beyond',
      content: [{ type: 'text', text: 'Lamps burned oil.' }],
    });
});

test('leaves markup and arithmetic alone', () => {
  const text = '<img src=x onerror=alert(1)> [link](https://evil.example) 2 * 3 * 4';
  expect(parseAnswer(text)).toEqual([
    { type: 'paragraph', content: [{ type: 'text', text }] },
  ]);
});
