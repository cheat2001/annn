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
 * overhead or outside, and the rest keeps to the other side, out of its way. In Deep Focus
 * there is always a candle, because it tells the time.
 */
export function things(scene: LightScene | null, timed = false): Thing[] {
  const laid = lay(scene);
  if (!timed) return laid;
  // A tall candle needs room above it.
  const tall = (y: number) => Math.max(y, 40);
  if (laid.some(({ name }) => name === 'candle'))
    return laid.map((thing) =>
      thing.name === 'candle' ? { ...thing, y: tall(thing.y) } : thing,
    );
  const candle = { name: 'candle', flipX: false, flipY: false } as const;
  if (laid.some(({ name }) => name === 'cup'))
    return laid.map((thing) =>
      thing.name === 'cup' ? { ...candle, side: thing.side, y: tall(thing.y) } : thing,
    );
  // Lamps on both sides: it stands at the far end from one of them.
  const lamp = laid[0];
  return [
    ...laid,
    { ...candle, side: lamp?.side ?? 'right', y: lamp && lamp.y > 50 ? 40 : 84 },
  ];
}

function lay(scene: LightScene | null): Thing[] {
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
