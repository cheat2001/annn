import { clearMocks, mockIPC } from '@tauri-apps/api/mocks';
import { afterEach, expect, test } from 'vitest';
import { platform } from '.';

afterEach(clearMocks);

test('an answer is not finished before its last words have arrived', async () => {
  // The pieces and the result of a command travel separately, so the result can win.
  mockIPC((command, payload) => {
    expect(command).toBe('ask_assistant');
    const { onText } = payload as { onText: { id: number } };
    const internals = (
      window as unknown as {
        __TAURI_INTERNALS__: { runCallback(id: number, data: unknown): void };
      }
    ).__TAURI_INTERNALS__;
    ['A **her', 'on** is a bird.', null].forEach((message, index) =>
      setTimeout(() => internals.runCallback(onText.id, { message, index }), 20 * index),
    );
    return 'complete';
  });
  let answer = '';
  const request = { instructions: '', context: '', turns: [] };
  const ending = await platform.askAssistant(1, 1, request, (piece) => (answer += piece));
  expect(ending).toBe('complete');
  expect(answer).toBe('A **heron** is a bird.');
});
