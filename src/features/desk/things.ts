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

/** Heights with room for a tall candle and its flame. */
const HIGH = 40;
const LOW = 84;
/** Things on one side stand on each other when their middles are closer than this. */
export const ROOM = 30;

/**
 * What stands on the table. The light comes from something that can be seen, unless it is
 * overhead or outside, and the rest keeps to the other side, out of its way. In Deep Focus
 * there is always a candle, because it tells the time.
 */
export function things(scene: LightScene | null, timed = false): Thing[] {
  const laid = lay(scene);
  if (!timed) return laid;
  const candles = laid.filter(({ name }) => name === 'candle');
  if (candles.length > 0) {
    // They all tell the same time, so one on each side is enough, and leaves room for it.
    const middle = ({ y }: Thing) => Math.abs(y - 48);
    const kept = (['left', 'right'] as const).flatMap((side) =>
      candles
        .filter((candle) => candle.side === side)
        .sort((a, b) => middle(a) - middle(b))
        .slice(0, 1),
    );
    return [
      ...kept.map((candle) => ({ ...candle, y: Math.max(candle.y, HIGH) })),
      ...laid.filter(({ name }) => name !== 'candle'),
    ];
  }
  const candle = { name: 'candle', flipX: false, flipY: false } as const;
  if (laid.some(({ name }) => name === 'cup'))
    return laid.map((thing) =>
      thing.name === 'cup'
        ? { ...candle, side: thing.side, y: LOW }
        : thing.name === 'pencil'
          ? { ...thing, y: 33 }
          : thing,
    );
  // Lamps on both sides: it stands where they leave the most room, and takes the place of
  // one if there is none.
  const space = (side: Thing['side'], y: number) =>
    Math.min(...laid.map((lamp) => (lamp.side === side ? Math.abs(lamp.y - y) : 100)));
  const [best] = (['right', 'left'] as const)
    .flatMap((side) => [LOW, HIGH].map((y) => ({ side, y, space: space(side, y) })))
    .sort((a, b) => b.space - a.space);
  const { side, y } = best!;
  return [
    ...laid.filter((lamp) => lamp.side !== side || Math.abs(lamp.y - y) >= ROOM),
    { ...candle, side, y },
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
