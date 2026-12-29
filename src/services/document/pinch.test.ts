import { expect, test, vi } from 'vitest';
import { watchPinch, type Pinch } from './pinch';

function watched() {
  const target = document.createElement('div');
  const pinches: Pinch[] = [];
  watchPinch(target, (pinch) => pinches.push(pinch));
  const send = (type: string, details: object) => {
    const event = Object.assign(new Event(type, { cancelable: true }), details);
    target.dispatchEvent(event);
    return event;
  };
  return { pinches, send };
}

test('follows a trackpad pinch from where it began', () => {
  const { pinches, send } = watched();
  send('gesturestart', { scale: 1, clientX: 30, clientY: 40 });
  const change = send('gesturechange', { scale: 1.4, clientX: 90, clientY: 90 });
  send('gestureend', { scale: 1.5, clientX: 90, clientY: 90 });
  expect(change.defaultPrevented).toBe(true);
  expect(pinches.map(({ scale, done }) => [scale, done])).toEqual([
    [1, false],
    [1.4, false],
    [1.5, true],
  ]);
  expect(pinches.at(-1)).toMatchObject({ x: 30, y: 40 });
});

test('takes a wheel with Control as a pinch, and leaves plain scrolling alone', () => {
  vi.useFakeTimers();
  const { pinches, send } = watched();
  const wheel = { deltaY: -10, deltaMode: 0, clientX: 5, clientY: 6 };
  expect(send('wheel', { ...wheel, ctrlKey: false }).defaultPrevented).toBe(false);
  expect(pinches).toEqual([]);
  send('wheel', { ...wheel, ctrlKey: true });
  send('wheel', { ...wheel, ctrlKey: true });
  vi.runAllTimers();
  expect(pinches).toHaveLength(3);
  expect(pinches[1]!.scale).toBeGreaterThan(pinches[0]!.scale);
  expect(pinches[2]).toEqual({ ...pinches[1], done: true });
  // The next pinch starts afresh.
  send('wheel', { ...wheel, ctrlKey: true });
  expect(pinches[3]!.scale).toBe(pinches[0]!.scale);
  vi.useRealTimers();
});
