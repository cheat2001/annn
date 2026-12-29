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
    darkness: 0.4,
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
    softness: 0.35,
    darkness: 0.24,
    window: true,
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
    darkness: 0.42,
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

/** Where a lamp stands over the table: its brightest spot falls just inside the edge. */
const ORIGIN: Record<LightPosition, string> = {
  top: '50% 2%',
  bottom: '50% 98%',
  left: '5% 48%',
  right: '95% 48%',
  topLeft: '9% 6%',
  topRight: '91% 6%',
  bottomLeft: '9% 94%',
  bottomRight: '91% 94%',
};

export type Rgb = [number, number, number];

const WHITE: Rgb = [255, 255, 255];

export const mix = (a: Rgb, b: Rgb, amount: number) =>
  a.map((value, i) => value + (b[i]! - value) * amount) as Rgb;
const scale = (color: Rgb, amount: number) => color.map((value) => value * amount) as Rgb;

/** What the browser's `multiply` and `screen` blending do to a colour. */
export const multiply = (a: Rgb, b: Rgb) =>
  a.map((value, i) => (value * b[i]!) / 255) as Rgb;
export const screen = (a: Rgb, b: Rgb) =>
  a.map((value, i) => 255 - ((255 - value) * (255 - b[i]!)) / 255) as Rgb;

export const toRgb = (hex: string) =>
  [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as Rgb;
export const toHex = (rgb: Rgb) =>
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

/** The darkest that paper grain and the curve of a page may make text, together. */
export const SHADE = 0.92;

/** The darkest speck in public/desk/grain.png, which scripts/desks.py draws. */
export const GRAIN_DEPTH = 0.04;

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
  const shaded = scale(light, SHADE);
  const see = (hex: string) => toHex(screen(multiply(toRgb(hex), shaded), glow));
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
  const limit = Math.min(MIN_CONTRAST, contrastUnder(colors, WHITE));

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

/**
 * Paper lit by a small lamp a little above it: light weakens with the square of the
 * distance, and again as it arrives at a flatter angle. `height` is the lamp's, as a part
 * of how far its light reaches.
 */
export function falloff(distance: number, height: number): number {
  const at = (r: number) => (1 + (r / height) ** 2) ** -1.5;
  return Math.max(0, (at(distance) - at(1)) / (1 - at(1)));
}

const STEPS = [0, 0.08, 0.16, 0.25, 0.35, 0.46, 0.58, 0.72, 0.86, 1];

/** Sunlight through a window: six panes, slanting away from it, with soft edges. */
function panes(color: Rgb, alpha: number, position: LightPosition, softness: number) {
  const fromRight = position.endsWith('ight');
  const rects = [0, 1, 2]
    .flatMap((row) => [0, 1].map((column) => [58 + column * 27, 4 + row * 32]))
    .map(([x, y]) => `<rect x="${x}" y="${y}" width="24" height="29"/>`)
    .join('');
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 100" preserveAspectRatio="none">` +
    `<filter id="b" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="${(0.5 + softness * 2.4).toFixed(2)}"/></filter>` +
    `<g filter="url(#b)" fill="${css(color)}" fill-opacity="${alpha.toFixed(3)}" transform="${fromRight ? 'translate(160 0) scale(-1 1) ' : ''}skewY(12) skewX(-16) translate(0 -14)">${rects}</g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") center / 100% 100% no-repeat`;
}

/** A pool of light under each lamp, paler close to it. Its colour shows as it fades. */
function poolsOf(scene: LightScene, color: Rgb, middle: Rgb, strength = 1) {
  const reach = 60 + scene.spread * 80;
  const height = 0.4 + scene.softness * 0.6;
  return scene.positions.map((position) => {
    const stops = STEPS.map((at) => {
      const amount = falloff(at, height);
      const shown = mix(color, middle, 0.45 * amount ** 2);
      return `${css(shown, amount * strength)} ${(at * reach).toFixed(1)}%`;
    });
    return `radial-gradient(circle farthest-side at ${ORIGIN[position]}, ${stops.join(', ')})`;
  });
}

/**
 * The same light on the table, which has no text to keep readable, so there it can fall off
 * as far as it really would. This is what makes the page seem to lie in a pool of light.
 */
export function tableLight(scene: LightScene): string {
  const color = lightColor(scene.warmth);
  const open = scene.window || scene.positions.length === 0;
  const far = scale(mix(WHITE, color, 0.5), (open ? 0.8 : 0.5) - scene.darkness * 0.45);
  return [...poolsOf(scene, WHITE, WHITE), css(far)].join(', ');
}

/** Still images: painted when a setting changes, then only composited. */
export function layers(scene: LightScene, colors: PageColors): Layers {
  const { lit, dim, glow, limited } = lighting(scene, colors);
  const pools = (color: Rgb, middle: Rgb, strength?: number) =>
    poolsOf(scene, color, middle, strength);
  const light = (color: Rgb, middle: Rgb) => {
    if (!scene.window) return pools(color, middle);
    const from = scene.positions[0];
    // The rest of the sky still lights the room a little.
    return [
      ...(from ? [panes(color, 0.92, from, scene.softness)] : []),
      ...pools(color, middle, 0.5),
    ];
  };
  return {
    multiply: [GRAIN, ...light(lit, WHITE), css(dim)].join(', '),
    screen:
      colors.dark && scene.positions.length > 0 ? light(glow, glow).join(', ') : null,
    limited,
  };
}

/** Light across paper picks out its fibres. */
const GRAIN = 'url(/desk/grain.png) 0 0 / 128px';
