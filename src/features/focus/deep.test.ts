import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { platform } from '@/services/platform';
import { DEFAULTS, useSettings } from '@/stores/settings';
import { burnt, roomFor, useDeep } from './deep';

const setFullscreen = vi.spyOn(platform, 'setFullscreen');
const save = vi.spyOn(platform, 'saveSetting').mockResolvedValue(undefined);

beforeEach(() => {
  vi.useFakeTimers();
  setFullscreen.mockReset().mockResolvedValue(false);
  useSettings.setState(DEFAULTS);
});
afterEach(() => {
  useDeep.getState().leave();
  vi.useRealTimers();
});

test('covers the settings, and never changes them', () => {
  const { enter, leave } = useDeep.getState();
  const room = () => roomFor(useSettings.getState(), useDeep.getState());
  const plain = room();
  expect(plain.desk.on).toBe(false);
  enter();
  expect(room()).toMatchObject({
    desk: { on: true },
    light: { on: true },
    sound: 'fire',
  });
  expect(useSettings.getState()).toMatchObject(DEFAULTS);
  leave();
  expect(room()).toEqual(plain);
  vi.runAllTimers();
  expect(save).not.toHaveBeenCalled();
});

test('keeps a light the reader has already chosen', () => {
  const light = { ...DEFAULTS.light, on: true };
  useSettings.setState({ light });
  useDeep.getState().enter();
  expect(roomFor(useSettings.getState(), useDeep.getState()).light).toBe(light);
});

test('the candle burns down and goes out when the time is up', () => {
  useDeep.getState().enter();
  const candle = useDeep.getState().candle!;
  expect(burnt(candle, candle.litAt)).toBe(0);
  expect(burnt(candle, candle.litAt + 12.5 * 60_000)).toBe(0.5);
  vi.advanceTimersByTime(25 * 60_000 - 1000);
  expect(useDeep.getState().out).toBe(false);
  vi.advanceTimersByTime(1000);
  expect(useDeep.getState().out).toBe(true);
  // It stays dark until the reader leaves, however long that takes.
  expect(useDeep.getState().candle).toBe(candle);
});

test('leaves the window as it found it', async () => {
  const { enter, leave } = useDeep.getState();
  enter();
  leave();
  await vi.runAllTimersAsync();
  expect(setFullscreen.mock.calls).toEqual([[true], [false]]);

  setFullscreen.mockReset().mockResolvedValue(true);
  enter();
  leave();
  await vi.runAllTimersAsync();
  expect(setFullscreen.mock.calls).toEqual([[true]]);

  setFullscreen.mockReset();
  useSettings.setState({ deep: { ...DEFAULTS.deep, fullscreen: false } });
  enter();
  leave();
  await vi.runAllTimersAsync();
  expect(setFullscreen).not.toHaveBeenCalled();
});
