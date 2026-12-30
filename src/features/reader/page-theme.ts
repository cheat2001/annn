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

  // The words give way before the colour does. A surface bleached until the page's own ink
  // could be read on it would shine beside a page in warm light.
  const [far, near] = colors.dark ? [WHITE, BLACK] : [BLACK, WHITE];
  let ink = toRgb(colors.ink);
  let part = 0.78;
  const soft = () => mix(surface, ink, part);
  const reads = () => contrast(toHex(surface), toHex(soft())) >= ENOUGH;
  for (let i = 0; i < 12 && !reads(); i++) {
    ink = mix(ink, far, 0.12);
    part = Math.min(0.92, part + 0.02);
  }
  for (let i = 0; i < 60 && !reads(); i++) surface = mix(surface, near, 0.05);

  let danger = toRgb(colors.dark ? '#ec9c90' : '#9b2f25');
  for (let i = 0; i < 40 && contrast(toHex(danger), toHex(surface)) < ENOUGH; i++)
    danger = mix(danger, ink, 0.05);

  return {
    '--surface': toHex(surface),
    // Small pages in a panel: the same paper, set off a little from what they lie on.
    '--sheet': toHex(colors.dark ? mix(surface, BLACK, 0.18) : mix(surface, WHITE, 0.2)),
    // What pdf.css does to a whole page of the same colour.
    '--sheet-filter': colors.dark ? 'invert(0.92) hue-rotate(180deg)' : 'none',
    '--sheet-blend': colors.dark ? 'screen' : 'multiply',
    '--ink': toHex(ink),
    '--ink-soft': toHex(soft()),
    '--line': toHex(mix(surface, ink, 0.17)),
    '--leaf': toHex(mix(surface, ink, 0.88)),
    '--leaf-hover': toHex(ink),
    '--on-leaf': toHex(surface),
    '--danger': toHex(danger),
    // Behind a window, the room gets darker, not greyer.
    '--veil': `rgb(${mix(BLACK, surface, colors.dark ? 0 : 0.12)
      .map(Math.round)
      .join(' ')} / ${colors.dark ? 0.5 : 0.3})`,
  };
}
