import { expect, test, vi } from 'vitest';
import { platform, type Book, type Provider } from '@/services/platform';
import type { Engine } from '@/services/document/types';
import { useAssistant } from './store';

test('a question stopped while the book is still being read is never sent', async () => {
  const ask = vi.spyOn(platform, 'askAssistant').mockResolvedValue('complete');
  const stop = vi.spyOn(platform, 'stopAnswer').mockResolvedValue();
  let finish: (text: string) => void = () => {};
  const text = new Promise<string>((resolve) => (finish = resolve));
  const engine = {
    sections: [{ title: 'One', target: '1', text: () => text }],
    toc: [],
    currentSection: () => 0,
    anchorHere: async () => null,
  } as unknown as Engine;
  const asking = useAssistant.getState().ask({
    engine,
    book: { id: 1, title: 'A book', author: null, format: 'epub' } as Book,
    provider: { id: 1, name: 'AI', kind: 'openai', settings: {} } as unknown as Provider,
    scope: 'book',
    question: 'Why?',
    keep: false,
  });
  expect(useAssistant.getState().busy).toBe(true);
  useAssistant.getState().stop();
  expect(useAssistant.getState()).toMatchObject({
    busy: false,
    exchanges: [{ state: 'stopped', shared: null }],
  });
  finish('The lamp was lit.');
  await asking;
  expect(ask).not.toHaveBeenCalled();
  expect(stop).not.toHaveBeenCalled();
  expect(useAssistant.getState().exchanges[0]).toMatchObject({ state: 'stopped' });
});
