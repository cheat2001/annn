import { expect, test } from 'vitest';
import { useSettings } from '@/stores/settings';
import { readerCss } from './reader-css';

const style = useSettings.getState().reader;
const light = { background: '#fff', ink: '#111', dark: false };

test('applies the reader’s choices', () => {
  const css = readerCss(
    { ...style, fontSize: 23, lineHeight: 2, align: 'justify' },
    light,
  );
  expect(css).toContain('font-size: 23px !important');
  expect(css).toContain('line-height: 2 !important');
  expect(css).toContain('text-align: justify !important');
});

test('leaves the publisher’s choices alone when asked to', () => {
  const css = readerCss({ ...style, font: 'original', align: 'original' }, light);
  expect(css).not.toContain('font-family');
  expect(css).not.toContain('text-align');
});
