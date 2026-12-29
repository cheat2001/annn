import { contrast } from '@/features/reader/page-colors';
import type { PageColors } from '@/services/document/types';
import type { LightPosition, LightScene } from '@/stores/settings';

export const BUILT_IN = {
  candlelight: {
    positions: ['bottomRight'],
    brightness: 0.7,
    warmth: 1,
    opacity: 0.6,
    spread: 0.5,
    softness: 0.8,
    darkness: 0.45,
  },
  warmLibrary: {
    positions: ['topRight'],
    brightness: 0.75,
    warmth: 0.6,
    opacity: 0.5,
    spread: 0.7,
    softness: 0.75,
    darkness: 0.3,
  },
  morning: {
    positions: ['topLeft', 'left'],
    brightness: 1,
    warmth: 0.38,
    opacity: 0.5,
    spread: 0.9,
    softness: 0.9,
    darkness: 0.08,
  },
  evening: {
    positions: ['left'],
    brightness: 0.65,
    warmth: 0.72,
    opacity: 0.45,
    spread: 0.75,
    softness: 1,
    darkness: 0.38,
  },
  deepNight: {
    positions: ['top'],
    brightness: 0.45,
    warmth: 0.85,
    opacity: 0.4,
    spread: 0.4,
    softness: 0.9,
    darkness: 0.47,
  },
  daylight: {
    positions: ['top'],
    brightness: 1,
    warmth: 0.12,
    opacity: 0.35,
    spread: 1,
    softness: 1,
    darkness: 0.04,
  },
} satisfies Record<string, LightScene>;

/** Laid out as they appear around the page. */
export const POSITIONS: LightPosition[][] = [
  ['topLeft', 'top', 'topRight'],
  ['left', 'right'],
  ['bottomLeft', 'bottom', 'bottomRight'],
];

/** Slightly outside the page, as a lamp beside a book would be. */
const ORIGIN: Record<LightPosition, string> = {
  top: '50% -8%',
  bottom: '50% 108%',
  left: '-6% 50%',
  right: '106% 50%',
  topLeft: '-4% -6%',
  topRight: '104% -6%',
  bottomLeft: '-4% 106%',
  bottomRight: '104% 106%',
};

type Rgb = [number, number, number];

const WHITE: Rgb = [255, 255, 255];

const mix = (a: Rgb, b: Rgb, amount: number) =>
  a.map((value, i) => value + (b[i]! - value) * amount) as Rgb;
const scale = (color: Rgb, amount: number) => color.map((value) => value * amount) as Rgb;

/** What the browser's `multiply` and `screen` blending do to a colour. */
const multiply = (a: Rgb, b: Rgb) => a.map((value, i) => (value * b[i]!) / 255) as Rgb;
const screen = (a: Rgb, b: Rgb) =>
  a.map((value, i) => 255 - ((255 - value) * (255 - b[i]!)) / 255) as Rgb;

const toRgb = (hex: string) =>
  [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as Rgb;
const toHex = (rgb: Rgb) =>
  `#${rgb.map((value) => Math.round(value).toString(16).padStart(2, '0')).join('')}`;
const css = (color: Rgb, alpha = 1) =>
  `rgb(${color.map(Math.round).join(' ')} / ${alpha.toFixed(3)})`;

/** Cool daylight through lamplight to candle orange. */
export function lightColor(warmth: number): Rgb {
  return warmth < 0.5
    ? mix([222, 236, 255], [255, 224, 170], warmth * 2)
    : mix([255, 224, 170], [255, 172, 92], warmth * 2 - 1);
}

/** Text keeps at least this contrast everywhere on the page: the WCAG AA level. */
export const MIN_CONTRAST = 4.5;

export interface Lighting {
  /** Colour the page is multiplied by where the light falls. */
  lit: Rgb;
  /** Colour it is multiplied by away from the light. */
  dim: Rgb;
  /** Light added to dark pages, which multiplying alone could never brighten. */
  glow: Rgb;
  /** The room is lighter than asked, to keep the text readable. */
  limited: boolean;
}

export function contrastUnder(colors: PageColors, light: Rgb, glow: Rgb = [0, 0, 0]) {
  const see = (hex: string) => toHex(screen(multiply(toRgb(hex), light), glow));
  return contrast(see(colors.background), see(colors.ink));
}

/**
 * Light changes the colour of the paper, and ink stays dark under it. Multiplying does
 * the same, so text keeps its contrast where a tinted overlay would wash it out.
 */
export function lighting(scene: LightScene, colors: PageColors): Lighting {
  const color = lightColor(scene.warmth);
  let lit = scale(mix(WHITE, color, scene.opacity), 0.72 + scene.brightness * 0.28);
  // Shadows in a warm room are warm too.
  const shadow = mix(WHITE, mix(WHITE, color, 0.75), Math.min(1, scene.darkness * 2));
  const limit = Math.min(MIN_CONTRAST, contrast(colors.background, colors.ink));

  // A dim, strongly colored light can also cost too much; let it pale toward white.
  for (let i = 0; i < 100 && contrastUnder(colors, lit) < limit; i++) {
    lit = mix(lit, WHITE, 0.04);
  }
  let darkness = scene.darkness * 0.85;
  while (darkness > 0 && contrastUnder(colors, scale(shadow, 1 - darkness)) < limit) {
    darkness = Math.max(0, darkness - 0.01);
  }
  // Light added to a dark page lifts the paper toward the ink, so it has a limit too.
  let strength = colors.dark ? scene.opacity * scene.brightness * 0.24 : 0;
  while (strength > 0 && contrastUnder(colors, lit, scale(color, strength)) < limit) {
    strength = Math.max(0, strength - 0.01);
  }
  return {
    lit,
    dim: scale(shadow, 1 - darkness),
    glow: scale(color, strength),
    limited: darkness < scene.darkness * 0.85 - 0.02,
  };
}

export interface Layers {
  multiply: string;
  screen: string | null;
  limited: boolean;
}

/** Still gradients: painted when a setting changes, then only composited. */
export function layers(scene: LightScene, colors: PageColors): Layers {
  const { lit, dim, glow, limited } = lighting(scene, colors);
  const reach = 45 + scene.spread * 95;
  // Softness decides how much of the reach is spent fading.
  const core = reach * (1 - scene.softness) * 0.6;
  const pools = (color: Rgb) =>
    scene.positions.map((position) => {
      const stops = [
        [1, core],
        [0.72, core + (reach - core) * 0.3],
        [0.28, core + (reach - core) * 0.65],
        [0, reach],
      ].map(([alpha, at]) => `${css(color, alpha)} ${at!.toFixed(1)}%`);
      return `radial-gradient(circle farthest-side at ${ORIGIN[position]}, ${stops.join(', ')})`;
    });
  return {
    multiply: [...pools(lit), css(dim)].join(', '),
    screen: colors.dark && scene.positions.length > 0 ? pools(glow).join(', ') : null,
    limited,
  };
}
