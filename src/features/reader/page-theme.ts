import {
  lighting,
  mix,
  multiply,
  screen,
  toHex,
  toRgb,
  type Rgb,
} from '@/features/light/lighting';
import type { PageColors } from '@/services/document/types';
import type { LightScene } from '@/stores/settings';
import { contrast } from './page-colors';

/** A little over the 4.5 that text needs, because some of it sits on a tinted field. */
const ENOUGH = 5;
const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];

/**
 * Colours for everything beside the page: panels, menus and buttons. They are made from the
 * page and its light, so that opening the contents by candlelight does not feel like
 * switching on the ceiling lamp.
 */
export function pageTheme(colors: PageColors, scene: LightScene | null) {
  let surface = toRgb(colors.background);
  if (scene) {
    const { lit, dim, glow } = lighting(scene, colors);
    surface = multiply(surface, mix(dim, lit, 0.6));
    if (colors.dark) surface = screen(surface, mix(BLACK, glow, 0.5));
  }
  // One step above the page, as a sheet lying on it would be.
  surface = mix(surface, WHITE, colors.dark ? 0.05 : 0.14);

  const ink = toRgb(colors.ink);
  const soft = (on: Rgb) => mix(on, ink, 0.78);
  const reads = (on: Rgb) => contrast(toHex(on), toHex(soft(on))) >= ENOUGH;
  for (let i = 0; i < 60 && !reads(surface); i++)
    surface = mix(surface, colors.dark ? BLACK : WHITE, 0.05);

  let danger = toRgb(colors.dark ? '#ec9c90' : '#9b2f25');
  for (let i = 0; i < 40 && contrast(toHex(danger), toHex(surface)) < ENOUGH; i++)
    danger = mix(danger, ink, 0.05);

  return {
    '--surface': toHex(surface),
    '--ink': colors.ink,
    '--ink-soft': toHex(soft(surface)),
    '--line': toHex(mix(surface, ink, 0.17)),
    '--leaf': toHex(mix(surface, ink, 0.88)),
    '--leaf-hover': toHex(ink),
    '--on-leaf': toHex(surface),
    '--danger': toHex(danger),
  };
}
