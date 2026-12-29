import { expect, test } from 'vitest';
import { toPlatformError } from './tauri';

test('keeps the kind of an error raised by the Rust side', () => {
  expect(toPlatformError({ kind: 'io', message: 'denied' })).toMatchObject({
    kind: 'io',
    message: 'denied',
  });
});

test('treats anything unrecognised as unknown', () => {
  expect(toPlatformError('command not allowed').kind).toBe('unknown');
  expect(toPlatformError({ kind: 'surprise' }).kind).toBe('unknown');
});
