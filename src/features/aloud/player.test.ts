import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Engine } from '@/services/document/types';
import { DEFAULTS, useSettings } from '@/stores/settings';
import { useNotices } from '@/stores/notices';
import { useAloud } from './player';
import { chooseVoice, languageOf } from './voices';

const voice = (name: string, lang: string, localService = true) =>
  ({ name, lang, localService, voiceURI: name, default: false }) as SpeechSynthesisVoice;
const ENGLISH = voice('Reed', 'en-US');

class Utterance {
  voice: SpeechSynthesisVoice | null = null;
  rate = 1;
  onend?: () => void;
  onerror?: (event: { error: string }) => void;
  constructor(readonly text: string) {}
}
let said: Utterance[] = [];
const synth = {
  voices: [ENGLISH],
  getVoices: () => synth.voices,
  speak: (utterance: Utterance) => void said.push(utterance),
  // WebKit reports this before `cancel` returns.
  cancel: () => said.at(-1)?.onerror?.({ error: 'canceled' }),
  pause: vi.fn(),
  resume: vi.fn(),
};

const BOOK = [
  { title: 'One', text: [['A lamp.', 'It shines.'], ['Night fell.']] },
  { title: 'Two', text: [['Morning.']] },
];
const shown: unknown[] = [];
const engine = {
  sections: BOOK.map(({ title }) => ({ title })),
  speakFrom: async () => ({ section: 0, index: 0 }),
  sentences: async (section: number) =>
    BOOK[section]!.text.flatMap((group, paragraph) =>
      group.map((text) => ({ text, lang: 'en', paragraph })),
    ),
  showSpoken: async (spoken: unknown) => void shown.push(spoken),
} as unknown as Engine;

const settle = () => new Promise((resolve) => setTimeout(resolve));
const finishSentence = async () => {
  said.at(-1)!.onend?.();
  await settle();
};
const words = () => said.map(({ text }) => text);

beforeEach(() => {
  said = [];
  shown.length = 0;
  synth.voices = [ENGLISH];
  vi.stubGlobal('speechSynthesis', synth);
  vi.stubGlobal('SpeechSynthesisUtterance', Utterance);
  vi.spyOn(useSettings.getState(), 'change');
  useSettings.setState({ aloud: DEFAULTS.aloud });
});
afterEach(() => {
  useAloud.getState().stop();
  useAloud.setState({ voices: [] });
  vi.unstubAllGlobals();
});

test('reads a chapter sentence by sentence, and stops at its end', async () => {
  await useAloud.getState().readFrom(engine);
  await finishSentence();
  await finishSentence();
  expect(words()).toEqual(['A lamp.', 'It shines.', 'Night fell.']);
  await finishSentence();
  expect(useAloud.getState().status).toBe('off');
  expect(shown.at(-1)).toBeNull();
});

test('can stop after a paragraph or go on to the next chapter', async () => {
  useSettings.setState({ aloud: { ...DEFAULTS.aloud, until: 'paragraph' } });
  await useAloud.getState().readFrom(engine);
  await finishSentence();
  await finishSentence();
  expect(words()).toEqual(['A lamp.', 'It shines.']);

  useSettings.setState({ aloud: { ...DEFAULTS.aloud, until: 'book' } });
  await useAloud.getState().readFrom(engine);
  for (let i = 0; i < 3; i++) await finishSentence();
  expect(words().at(-1)).toBe('Morning.');
});

test('skips while paused, and starts from there', async () => {
  const { readFrom, toggle, skip } = useAloud.getState();
  await readFrom(engine);
  const old = said[0]!;
  toggle();
  await skip(1);
  expect(words()).toEqual(['A lamp.']);
  expect(useAloud.getState().status).toBe('paused');
  // The interrupted sentence may still report its end.
  old.onend?.();
  toggle();
  await settle();
  expect(words()).toEqual(['A lamp.', 'It shines.']);
});

test('never uses a voice that sends the text away', async () => {
  synth.voices = [voice('Cloud', 'en-US', false), ENGLISH];
  await useAloud.getState().readFrom(engine);
  expect(said[0]!.voice).toBe(ENGLISH);
});

test('says when there is no voice for a language', async () => {
  await useAloud.getState().readText('ខ្ញុំអានសៀវភៅ។');
  expect(said).toEqual([]);
  expect(JSON.stringify(useNotices.getState())).toContain('Khmer');
});

test('knows Khmer by its letters and respects the chosen voice', () => {
  expect(languageOf('ខ្ញុំអាន book', 'en')).toBe('km');
  expect(languageOf('A lamp', 'km')).toBe('en');
  expect(languageOf('Une lampe', 'fr-FR')).toBe('fr');
  const other = voice('Fern', 'en-GB');
  expect(chooseVoice([ENGLISH, other], 'en', { en: 'Fern' })).toBe(other);
  expect(chooseVoice([ENGLISH], 'km', {})).toBeUndefined();
});
