import { expect, test } from 'vitest';
import { BUILT_IN } from '@/features/light/lighting';
import { contrast, PAGE_COLORS, pageColors } from './page-colors';
import { pageTheme } from './page-theme';

const pages = [
  ...Object.values(PAGE_COLORS),
  ...['#7f7f7f', '#767676', '#ff0000', '#00ff00', '#2040ff'].map((customPage) =>
    pageColors({ page: 'custom', customPage }, false),
  ),
];
const scenes = [
  null,
  ...Object.values(BUILT_IN),
  { ...BUILT_IN.candlelight, darkness: 1, brightness: 0, opacity: 1 },
];

test('panels can be read on every page, in every light', () => {
  for (const colors of pages)
    for (const scene of scenes) {
      const theme = pageTheme(colors, scene);
      const on = theme['--surface'];
      for (const name of ['--ink', '--ink-soft', '--danger'] as const)
        expect(contrast(theme[name], on), `${name} on ${on}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(theme['--on-leaf'], theme['--leaf'])).toBeGreaterThanOrEqual(4.5);
    }
});

test('panels take the color of the page and of its light', () => {
  const blueness = (hex: string) =>
    parseInt(hex.slice(5, 7), 16) / parseInt(hex.slice(1, 3), 16);
  const plain = pageTheme(PAGE_COLORS.white, null)['--surface'];
  const sepia = pageTheme(PAGE_COLORS.sepia, null)['--surface'];
  const candle = pageTheme(PAGE_COLORS.sepia, BUILT_IN.candlelight)['--surface'];
  expect(blueness(sepia)).toBeLessThan(blueness(plain));
  expect(blueness(candle)).toBeLessThan(blueness(sepia));
});

test('small pages in a panel never glare beside the page', () => {
  for (const colors of pages)
    for (const scene of scenes) {
      const theme = pageTheme(colors, scene);
      const apart = contrast(theme['--sheet'], theme['--surface']);
      expect(apart, `${theme['--sheet']} on ${theme['--surface']}`).toBeLessThan(1.4);
    }
});
