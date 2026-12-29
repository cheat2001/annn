import { create } from 'zustand';
import type { Engine, Sentence } from '@/services/document/types';
import { sentencesIn } from '@/services/document/sentences';
import { notify } from '@/stores/notices';
import { useSettings } from '@/stores/settings';
import { t } from '@/i18n';
import { canSpeak, chooseVoice, languageOf, loadVoices } from './voices';

type Status = 'off' | 'starting' | 'playing' | 'paused';

interface AloudState {
  status: Status;
  voices: SpeechSynthesisVoice[];
  /** What the current sentence is in, for choosing a voice. */
  language: string;
  /** Only a selected passage is being read. */
  passage: boolean;
  /** Reads on from a location, or from the top of the page. */
  readFrom(engine: Engine, location?: string): Promise<void>;
  /** Reads just this text. */
  readText(text: string): Promise<void>;
  toggle(): void;
  skip(direction: 1 | -1): Promise<void>;
  /** Says the current sentence again, after a change of voice or speed. */
  repeat(): void;
  stop(): void;
}

/** What is being read. Null for a passage on its own, which has no place to show. */
let engine: Engine | null = null;
let section = 0;
let index = 0;
let sentences: Sentence[] = [];
let lastSection = 0;
let paragraph = 0;
/** Anything that arrives for an older turn is ignored. */
let turn = 0;
/** WebKit forgets an utterance that nothing else refers to, and never ends it. */
let utterance: SpeechSynthesisUtterance | null = null;
let spoken = false;
let warned = false;

export const useAloud = create<AloudState>()((set, get) => {
  /** Ends what is being said, and returns the number of the new turn. */
  const interrupt = () => {
    // First, because cancelling reports an error for the sentence at once.
    const mine = ++turn;
    utterance = null;
    speechSynthesis.cancel();
    // A paused voice stays paused for whatever comes next.
    speechSynthesis.resume();
    return mine;
  };

  const begin = async (start: () => Promise<void>, passage: boolean) => {
    const voices = await loadVoicesOnce();
    if (voices.length === 0) {
      notify.say(t(canSpeak() ? 'aloud.none' : 'aloud.unsupported'));
      return;
    }
    const mine = interrupt();
    void engine?.showSpoken(null);
    set({ status: 'starting', voices, passage });
    try {
      await start();
      if (mine !== turn) return;
      spoken = false;
      warned = false;
      paragraph = sentences[index]?.paragraph ?? 0;
      set({ status: 'playing' });
      await say(mine);
    } catch (error) {
      if (mine !== turn) return;
      get().stop();
      notify.error(error);
    }
  };

  const loadVoicesOnce = async () => {
    const { voices } = get();
    return voices.length > 0 ? voices : loadVoices();
  };

  /** Moves to the next section that has words. False at the end. */
  const nextSection = async (mine: number) => {
    while (engine && section < lastSection) {
      const next = await engine.sentences(section + 1);
      if (mine !== turn) return false;
      section++;
      sentences = next;
      index = 0;
      if (next.length > 0) return true;
    }
    return false;
  };

  const say = async (mine: number): Promise<void> => {
    const { until, rate, voices: chosen } = useSettings.getState().aloud;
    for (;;) {
      if (index >= sentences.length && !(await nextSection(mine))) {
        if (mine === turn) finish();
        return;
      }
      if (mine !== turn) return;
      const sentence = sentences[index]!;
      if (engine && until === 'paragraph' && sentence.paragraph !== paragraph)
        return finish();
      const language = languageOf(sentence.text, sentence.lang);
      const voice = chooseVoice(get().voices, language, chosen);
      if (!voice) {
        if (!warned) notify.say(t('aloud.noVoice', { language: nameOf(language) }));
        warned = true;
        index++;
        continue;
      }
      set({ language });
      await engine?.showSpoken({ section, index });
      if (mine !== turn) return;

      spoken = true;
      const next = new SpeechSynthesisUtterance(sentence.text);
      next.voice = voice;
      next.lang = voice.lang;
      next.rate = rate;
      next.onboundary = ({ charIndex, charLength, name }) => {
        if (mine !== turn || name === 'sentence' || !charLength) return;
        void engine?.showSpoken({
          section,
          index,
          word: [charIndex, charIndex + charLength],
        });
      };
      next.onend = () => {
        if (mine !== turn) return;
        index++;
        void say(mine);
      };
      next.onerror = ({ error }) => {
        if (mine !== turn) return;
        console.error(`Reading aloud failed: ${error}`);
        notify.say(t('aloud.failed'));
        get().stop();
      };
      utterance = next;
      speechSynthesis.speak(next);
      return;
    }
  };

  const finish = () => {
    // Saying nothing at all was explained by the notice about voices.
    if (!spoken && !warned) notify.say(t('aloud.empty'));
    get().stop();
  };

  return {
    status: 'off',
    voices: [],
    language: 'en',
    passage: false,

    readFrom: (from, location) =>
      begin(async () => {
        engine = from;
        const start = await from.speakFrom(location);
        const found = await from.sentences(start.section);
        ({ section, index } = start);
        sentences = found;
        lastSection = chapterEnd(from, section);
      }, false),

    readText: (text) =>
      begin(async () => {
        engine = null;
        index = 0;
        section = lastSection = 0;
        sentences = sentencesIn(text).map(([start, end]) => ({
          text: text.slice(start, end),
          lang: '',
          paragraph: 0,
        }));
      }, true),

    toggle() {
      const { status } = get();
      if (status === 'playing') {
        speechSynthesis.pause();
        set({ status: 'paused' });
      } else if (status === 'paused') {
        set({ status: 'playing' });
        // Moving while paused leaves nothing to resume.
        if (utterance) speechSynthesis.resume();
        else void say(interrupt());
      }
    },

    async skip(direction) {
      const { status } = get();
      if (status !== 'playing' && status !== 'paused') return;
      const mine = interrupt();
      if (direction < 0 && index === 0 && engine && section > 0) {
        const before = await engine.sentences(section - 1);
        if (mine !== turn) return;
        section--;
        sentences = before;
        index = before.length;
      }
      index = Math.max(0, index + direction);
      paragraph = sentences[index]?.paragraph ?? paragraph;
      if (status === 'playing') return say(mine);
      if (index < sentences.length) await engine?.showSpoken({ section, index });
    },

    repeat() {
      const { status } = get();
      if (engine) lastSection = chapterEnd(engine, section);
      paragraph = sentences[index]?.paragraph ?? paragraph;
      if (status === 'playing') void say(interrupt());
      else if (status === 'paused') interrupt();
    },

    stop() {
      if (get().status === 'off') return;
      interrupt();
      void engine?.showSpoken(null);
      engine = null;
      sentences = [];
      set({ status: 'off' });
    },
  };
});

/** The last section to read: a chapter of a PDF is many pages. */
function chapterEnd({ sections }: Engine, from: number): number {
  if (useSettings.getState().aloud.until === 'book') return sections.length - 1;
  const title = sections[from]?.title;
  let last = from;
  // Without titles there are no chapters to stop at.
  while (last < sections.length - 1 && sections[last + 1]!.title === title) last++;
  return last;
}

function nameOf(language: string): string {
  try {
    return new Intl.DisplayNames('en', { type: 'language' }).of(language) ?? language;
  } catch {
    return language;
  }
}
