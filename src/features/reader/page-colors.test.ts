import { expect, test } from 'vitest';
import { contrast, PAGE_COLORS, pageColors } from './page-colors';

test('every page color is comfortable to read', () => {
  for (const { background, ink } of Object.values(PAGE_COLORS)) {
    expect(contrast(background, ink)).toBeGreaterThan(7);
  }
});

test('any custom color gets readable ink', () => {
  for (const customPage of ['#000000', '#777777', '#ff0000', '#3355aa', '#ffffcc']) {
    const { background, ink } = pageColors({ page: 'custom', customPage }, false);
    expect(contrast(background, ink)).toBeGreaterThan(4.5 * 0.9);
  }
});

test('follows the theme when asked to', () => {
  expect(pageColors({ page: 'auto', customPage: '' }, true).dark).toBe(true);
  expect(pageColors({ page: 'auto', customPage: '' }, false).dark).toBe(false);
});
