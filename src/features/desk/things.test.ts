import { expect, test } from 'vitest';
import { BUILT_IN } from '@/features/light/lighting';
import type { LightPosition } from '@/stores/settings';
import { ROOM, things } from './things';

const names = (scene: Parameters<typeof things>[0]) =>
  things(scene).map(({ name }) => name);

test('shows where the light comes from', () => {
  expect(names(BUILT_IN.warmLibrary)).toContain('lamp');
  expect(names(BUILT_IN.candlelight)).toContain('candle');
  // The sun is outside.
  expect(names(BUILT_IN.morning)).toEqual(['cup', 'pencil']);
});

test('keeps other things away from the light, with shadows falling away from it', () => {
  const [lamp, cup] = things(BUILT_IN.warmLibrary);
  expect(lamp!.side).toBe('right');
  expect(cup).toMatchObject({ side: 'left', flipX: true, flipY: false });
  const candle = things(BUILT_IN.candlelight);
  expect(candle.find(({ name }) => name === 'cup')!.y).toBeLessThan(50);
  const both = { ...BUILT_IN.warmLibrary, positions: ['topRight', 'left'] } as const;
  expect(names({ ...both, positions: [...both.positions] })).toEqual(['lamp', 'lamp']);
});

test('always has one candle in Deep Focus, to tell the time', () => {
  for (const scene of [
    null,
    ...Object.values(BUILT_IN),
    { ...BUILT_IN.warmLibrary, positions: ['topRight' as const, 'left' as const] },
  ]) {
    const candles = things(scene, true).filter(({ name }) => name === 'candle');
    expect(candles).toHaveLength(1);
    // A tall one needs room above it.
    expect(candles[0]!.y).toBeGreaterThanOrEqual(40);
  }
});

test('nothing stands on anything else, wherever the light comes from', () => {
  const all: LightPosition[] = [
    'top',
    'bottom',
    'left',
    'right',
    'topLeft',
    'topRight',
    'bottomLeft',
    'bottomRight',
  ];
  for (let chosen = 0; chosen < 2 ** all.length; chosen++) {
    const positions = all.filter((_, i) => chosen & (1 << i));
    for (const preset of [BUILT_IN.warmLibrary, BUILT_IN.candlelight, BUILT_IN.morning])
      for (const timed of [false, true]) {
        const laid = things({ ...preset, positions }, timed);
        const candles = laid.filter(({ name }) => name === 'candle');
        if (timed) expect(candles.length, positions.join()).toBeGreaterThan(0);
        for (const side of ['left', 'right']) {
          const here = laid.filter((thing) => thing.side === side);
          here.sort((a, b) => a.y - b.y);
          here.slice(1).forEach((thing, i) => {
            const names = `${here[i]!.name} and ${thing.name}: ${positions.join()}`;
            expect(thing.y - here[i]!.y, names).toBeGreaterThanOrEqual(ROOM);
          });
          if (timed)
            expect(
              candles.filter((candle) => candle.side === side).length,
            ).toBeLessThanOrEqual(1);
        }
      }
  }
});
