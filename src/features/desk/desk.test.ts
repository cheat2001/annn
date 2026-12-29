import { expect, test } from 'vitest';
import { GRAIN_DEPTH, SHADE } from '@/features/light/lighting';
import { bookSize, curve, shadows, stacks } from './desk';

test('opens two pages when there is room, and always fits the window', () => {
  const wide = bookSize({ width: 1120, height: 660 });
  expect(wide.spread).toBe(true);
  const narrow = bookSize({ width: 640, height: 390 });
  expect(narrow.spread).toBe(false);
  for (const [width, height] of [
    [1120, 660],
    [640, 390],
    [2560, 1300],
    [700, 1400],
  ] as const) {
    const book = bookSize({ width, height });
    expect(book.width).toBeLessThan(width);
    expect(book.height).toBeLessThan(height);
  }
});

test('casts shadows away from the light', () => {
  // The last shadow is the long one: x, then y.
  const long = (light: 'left' | 'right' | 'top') =>
    shadows([light])
      .split(/, (?=-?\d)/)
      .at(-1)!
      .split(' ')
      .map(parseFloat);
  expect(long('left')[0]).toBeGreaterThan(0);
  expect(long('right')[0]).toBeLessThan(0);
  expect(long('top')[1]).toBeGreaterThan(0);
});

test('shades the slope that faces away, and spares the text', () => {
  const alphas = (gradient: string) =>
    [...gradient.matchAll(/\/ ([\d.]+)\) ([\d.]+)%/g)].map(([, alpha, at]) => ({
      alpha: Number(alpha),
      at: Number(at),
    }));
  const lit = alphas(curve(['right'], 50));
  const at = (where: number) => lit.find((stop) => stop.at === where)!.alpha;
  expect(at(52.4)).toBeGreaterThan(at(47.6));
  for (const lights of [['left'], ['right'], []] as const)
    for (const { alpha, at } of alphas(curve([...lights], 50)))
      if (Math.abs(at - 50) >= 5 && at >= 4 && at <= 96)
        expect((1 - alpha) * (1 - GRAIN_DEPTH)).toBeGreaterThanOrEqual(SHADE);
});

test('moves pages from right to left as the book is read', () => {
  expect(stacks(0).left).toBeLessThan(stacks(0).right);
  expect(stacks(1).left).toBeGreaterThan(stacks(1).right);
});
