import { expect, test } from 'vitest';
import { actionFor } from './shortcuts';

const press = (key: string, more: Partial<KeyboardEvent> = {}) =>
  actionFor({
    key,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    target: document.body,
    ...more,
  });

test('maps keys to actions', () => {
  expect(press(' ')).toBe('next');
  expect(press(' ', { shiftKey: true })).toBe('previous');
  expect(press('H', { shiftKey: true })).toBe('hide');
  expect(press('?', { shiftKey: true })).toBe('help');
  expect(press('l')).toBe('light');
  expect(press('L', { shiftKey: true })).toBe('lightPanel');
  expect(press('f')).toBe('fullscreen');
  expect(press('f', { metaKey: true })).toBe('search');
});

test('leaves other shortcuts and typing alone', () => {
  expect(press('c', { metaKey: true })).toBeNull();
  const input = document.createElement('input');
  expect(press('h', { target: input })).toBeNull();
  expect(press('Escape', { target: input })).toBe('close');
  const button = document.createElement('button');
  expect(press(' ', { target: button })).toBeNull();
});
