import type { LightPosition, Settings } from '@/stores/settings';

export type Surface = Settings['desk']['surface'];
export const SURFACES: Surface[] = ['oak', 'walnut', 'linen'];
export const surfaceImage = (surface: Surface) => `/desk/${surface}.jpg`;

export interface BookSize {
  width: number;
  height: number;
  /** Two facing pages, or one when the window is too narrow for two. */
  spread: boolean;
}

/** Room for the cover, the edges of the pages and some of the table. */
const AROUND = { x: 44, y: 18 };
/** Narrower pages than this break lines too often. */
const NARROWEST = 360;

/** As large as fits, in the proportions of a book someone could hold, with table to spare. */
export function bookSize(room: { width: number; height: number }): BookSize {
  const height = Math.max(200, room.height - AROUND.y * 2);
  const across = Math.max(240, room.width - AROUND.x * 2);
  const two = Math.min(across, height * 1.42);
  if (two / 2 >= NARROWEST) return { width: Math.round(two), height, spread: true };
  return {
    width: Math.round(Math.min(across, height * 0.86)),
    height,
    spread: false,
  };
}

/** Which way each light lies from the middle of the page: right and down are positive. */
const TOWARD: Record<LightPosition, [number, number]> = {
  top: [0, -1],
  bottom: [0, 1],
  left: [-1, 0],
  right: [1, 0],
  topLeft: [-0.75, -0.75],
  topRight: [0.75, -0.75],
  bottomLeft: [-0.75, 0.75],
  bottomRight: [0.75, 0.75],
};

/** A shadow falls away from its light, so each light casts its own, and shares the depth. */
export function shadows(lights: LightPosition[], height = 1): string {
  // Under an ordinary ceiling lamp, shadows are short and soft.
  const from = lights.length > 0 ? lights.map((at) => TOWARD[at]) : [[0, -0.3] as const];
  const depth = 0.55 / from.length;
  const px = (value: number) => `${(value * height).toFixed(1)}px`;
  return [
    // Where the book touches the table, hardly any light gets in.
    `0 ${px(1)} ${px(4)} rgb(0 0 0 / 0.5)`,
    ...from.flatMap(([x, y]) => [
      `${px(-x * 9)} ${px(-y * 9)} ${px(14)} rgb(0 0 0 / ${(depth * 0.7).toFixed(2)})`,
      `${px(-x * 26)} ${px(-y * 26)} ${px(46)} rgb(0 0 0 / ${depth.toFixed(2)})`,
    ]),
  ].join(', ');
}

/**
 * Pages curve down into the spine. The slope that faces the light stays bright and the
 * other one falls into shade. `at` is where the spine is, in percent of the width.
 * Only the margins get properly dark: over text, `SHADE` in lighting.ts is the limit.
 */
export function curve(lights: LightPosition[], at: 0 | 50): string {
  const side =
    lights.reduce((sum, light) => sum + TOWARD[light][0], 0) / Math.max(1, lights.length);
  const shade = (alpha: number, where: number) =>
    `rgb(0 0 0 / ${Math.max(0, alpha).toFixed(3)}) ${where.toFixed(2)}%`;
  const slope = (direction: 1 | -1) => {
    // On the page right of the spine, the slope faces left.
    const away = 1 + direction * side * 0.55;
    return [
      [0.42 * away, 0],
      [0.2 * away, 0.9],
      [0.085 * away, 2.4],
      [0.02 * away, 5],
      [0, 11],
    ].map(([alpha, distance]) => shade(alpha!, at + direction * distance!));
  };
  // The outer edges bend away too, over the margins only.
  const right = [shade(0, 96), shade(0.05, 98.6), shade(0.14, 100)];
  const left = [shade(0.14, 0), shade(0.05, 1.4), shade(0, 4)];
  const stops =
    at === 0
      ? [...slope(1), ...right]
      : [...left, ...slope(-1).reverse(), ...slope(1), ...right];
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}

/** How thick the pages on each side are, in pixels: the read ones move to the left. */
export function stacks(progress: number): { left: number; right: number } {
  return { left: 3 + 12 * progress, right: 3 + 12 * (1 - progress) };
}
