import type { LightPosition, LightScene } from '@/stores/settings';

export interface Thing {
  name: 'lamp' | 'candle' | 'cup' | 'pencil';
  side: 'left' | 'right';
  /** Where its middle is, in percent of the height. */
  y: number;
  flipX: boolean;
  flipY: boolean;
}

const sideOf = (light: LightPosition) =>
  /left/i.test(light) ? 'left' : /right/i.test(light) ? 'right' : null;
const heightOf = (light: LightPosition) =>
  light.startsWith('top') ? 5 : light.startsWith('bottom') ? 95 : 48;

/** Warmer than this, the light can only be a flame. */
const FLAME = 0.85;

/**
 * What stands on the table. The light comes from something that can be seen, unless it is
 * overhead or outside, and the rest keeps to the other side, out of its way.
 */
export function things(scene: LightScene | null): Thing[] {
  const lights = scene?.positions ?? [];
  const flame = (scene?.warmth ?? 0) >= FLAME;
  const sources: Thing[] = scene?.window
    ? []
    : lights.flatMap((light): Thing[] => {
        const side = sideOf(light);
        if (!side) return [];
        const y = heightOf(light);
        return flame
          ? // A candle has to stand on the table, and no one leans a flame against a book.
            [
              {
                name: 'candle',
                side,
                y: y > 50 ? 84 : y < 40 ? 16 : y,
                flipX: false,
                flipY: false,
              },
            ]
          : [{ name: 'lamp', side, y, flipX: side === 'right', flipY: y > 50 }];
      });

  const first = lights[0];
  const lit = (first && sideOf(first)) ?? 'left';
  const side = lit === 'left' ? 'right' : 'left';
  if (lights.some((light) => sideOf(light) === side)) return sources;
  const below = first?.startsWith('bottom') ?? false;
  // The pictures are lit from the top left.
  const flip = { flipX: side === 'left', flipY: below };
  return [
    ...sources,
    { name: 'cup', side, y: below ? 22 : 78, ...flip },
    { name: 'pencil', side, y: below ? 67 : 33, ...flip },
  ];
}
