import { expect, test } from 'vitest';
import { PAGE_COLORS } from '@/features/reader/page-colors';
import type { LightScene } from '@/stores/settings';
import {
  BUILT_IN,
  contrastUnder,
  layers,
  lightColor,
  lighting,
  MIN_CONTRAST,
} from './lighting';

test('text stays readable in light and shadow, whatever the settings', () => {
  const ends = [0, 1];
  for (const colors of Object.values(PAGE_COLORS))
    for (const brightness of ends)
      for (const warmth of ends)
        for (const opacity of ends)
          for (const darkness of [0, 0.5, 1]) {
            const scene: LightScene = {
              ...BUILT_IN.candlelight,
              positions: ['top'],
              brightness,
              warmth,
              opacity,
              darkness,
            };
            const { lit, dim, glow } = lighting(scene, colors);
            expect(contrastUnder(colors, dim)).toBeGreaterThanOrEqual(MIN_CONTRAST);
            expect(contrastUnder(colors, lit, glow)).toBeGreaterThanOrEqual(MIN_CONTRAST);
          }
});

test('built-in presets look as designed on the default pages', () => {
  const limited = Object.entries(BUILT_IN).filter(
    ([, scene]) => lighting(scene, PAGE_COLORS.paper).limited,
  );
  expect(limited).toEqual([]);
  const dark = { ...BUILT_IN.deepNight, darkness: 1 };
  expect(lighting(dark, PAGE_COLORS.dusk).limited).toBe(true);
});

test('draws one pool per light, and copes with none', () => {
  const scene = BUILT_IN.morning;
  expect(
    layers(scene, PAGE_COLORS.paper).multiply.match(/radial-gradient/g),
  ).toHaveLength(2);
  expect(layers(scene, PAGE_COLORS.paper).screen).toBeNull();
  expect(layers(scene, PAGE_COLORS.night).screen).toContain('radial-gradient');
  const none = layers({ ...scene, positions: [] }, PAGE_COLORS.night);
  expect(none.multiply).toMatch(/^rgb\(/);
  expect(none.screen).toBeNull();
});

test('gets warmer from daylight to candle', () => {
  const [coolRed, , coolBlue] = lightColor(0);
  const [warmRed, , warmBlue] = lightColor(1);
  expect(coolBlue).toBeGreaterThan(coolRed);
  expect(warmRed).toBeGreaterThan(warmBlue * 2);
});
