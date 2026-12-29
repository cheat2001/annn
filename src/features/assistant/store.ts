import { create } from 'zustand';
import { t } from '@/i18n';
import type { Anchor, Engine } from '@/services/document/types';
import {
  platform,
  toPlatformError,
  type AnswerEnding,
  type AssistantTurn,
  type Book,
  type PlatformError,
  type Provider,
} from '@/services/platform';
import { notify } from '@/stores/notices';
import { useProviders } from '@/stores/providers';
import { countTokens, gather, type Scope } from './context';
import { placeOf } from './place';
import { instructions, questionText, type ActionName } from './prompts';

export interface Exchange {
  /** What the reader sees they asked. */
  question: string;
  passage: string | null;
  /** What was sent for it, without the text of the book. */
  sent: string;
  answer: string;
  state: 'reading' | 'writing' | 'failed' | AnswerEnding;
  error?: PlatformError;
  provider: string;
  destination: string;
  shared: { scope: Scope; words: number; fraction: number; sections: number[] } | null;
}

export interface Question {
  engine: Engine;
  book: Book;
  provider: Provider;
  scope: Scope;
  /** Shown to the reader. */
  question: string;
  /** Sent to the AI, when it differs. */
  prompt?: string;
  keep: boolean;
}

interface AssistantState {
  exchanges: Exchange[];
  passage: Anchor | null;
  /** An action chosen beside the page, which the panel carries out. */
  pending: ActionName | null;
  busy: boolean;
  conversation: number | null;
  setPassage(passage: Anchor | null, pending?: ActionName): void;
  takePending(): ActionName | null;
  ask(question: Question): Promise<void>;
  stop(): void;
  open(conversation: number, exchanges: Exchange[]): void;
  reset(): void;
}

/** What a model is taken to read at once, in tokens, unless the reader says otherwise. */
export const CONTEXT_TOKENS: Record<Provider['kind'], number> = {
  anthropic: 200_000,
  openai: 100_000,
  compatible: 16_000,
  // Must match the default in ollama.rs.
  ollama: 16_384,
  tool: 100_000,
};
/** Room for the instructions and the answer. */
const RESERVE = 3_500;

let lastId = 0;
/** The answer being written. Zero when there is none. */
let running = 0;

const EMPTY = {
  exchanges: [],
  passage: null,
  pending: null,
  busy: false,
  conversation: null,
};

export const useAssistant = create<AssistantState>()((set, get) => ({
  ...EMPTY,

  setPassage: (passage, pending) => set({ passage, pending: pending ?? null }),

  takePending() {
    const { pending } = get();
    if (pending) set({ pending: null });
    return pending;
  },

  async ask({ engine, book, provider, scope, question, prompt, keep }) {
    if (get().busy) return;
    const id = ++lastId;
    running = id;
    const { passage: anchor, exchanges: earlier } = get();
    const passage = anchor?.text ?? null;
    const sent = questionText(prompt ?? question, passage);
    const index = earlier.length;
    const change = (patch: Partial<Exchange>) =>
      set(({ exchanges }) => ({
        exchanges: exchanges.map((old, i) => (i === index ? { ...old, ...patch } : old)),
      }));
    set({
      busy: true,
      passage: null,
      exchanges: [
        ...earlier,
        {
          question,
          passage,
          sent,
          answer: '',
          state: 'reading',
          provider: provider.name,
          destination: provider.local ? '' : placeOf(provider),
          shared: null,
        },
      ],
    });

    let answer = '';
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const turns: AssistantTurn[] = earlier
        .filter(
          ({ answer, state }) => answer && state !== 'refused' && state !== 'failed',
        )
        .flatMap(({ sent, answer }) => [
          { role: 'user' as const, text: sent },
          { role: 'assistant' as const, text: answer },
        ]);
      turns.push({ role: 'user', text: sent });
      const limit = provider.settings.contextTokens ?? CONTEXT_TOKENS[provider.kind];
      const used = turns.reduce((sum, { text }) => sum + countTokens(text), 0);
      const budget = Math.max(500, limit - RESERVE - used);
      const { text: context, ...shared } = await gather(engine, {
        scope,
        anchor,
        budget,
        question: `${question} ${passage ?? ''}`,
      });
      if (running !== id) return;
      change({ shared, state: 'writing' });

      const state = await platform.askAssistant(
        provider.id,
        id,
        { instructions: instructions(book), context, turns },
        (piece) => {
          if (running !== id) return;
          answer += piece;
          // A few times a second is smooth to read and costs little.
          timer ??= setTimeout(() => {
            timer = undefined;
            if (running === id) change({ answer });
          }, 60);
        },
      );
      if (running === id) change({ answer, state });
    } catch (error) {
      console.error(error);
      if (running === id)
        change({ answer, state: 'failed', error: toPlatformError(error) });
      // It learned where the model runs, so the next question asks first.
      if (toPlatformError(error).kind === 'aiNotAllowed')
        await useProviders.getState().loadProviders().catch(console.error);
    } finally {
      clearTimeout(timer);
    }
    if (running !== id) return;
    running = 0;
    set({ busy: false });
    if (keep) await save(book.id);
  },

  stop() {
    if (!running) return;
    const { exchanges } = get();
    const last = exchanges.at(-1);
    if (last?.state !== 'reading') {
      platform.stopAnswer(running).catch(notify.error);
      return;
    }
    // Nothing has been sent yet, so there is nobody to tell.
    running = 0;
    set({
      busy: false,
      exchanges: [...exchanges.slice(0, -1), { ...last, state: 'stopped' }],
    });
  },

  open: (conversation, exchanges) => {
    get().stop();
    running = 0;
    set({ ...EMPTY, conversation, exchanges });
  },

  reset() {
    get().stop();
    running = 0;
    set(EMPTY);
  },
}));

async function save(bookId: number) {
  const { conversation, exchanges } = useAssistant.getState();
  // Failures are worth seeing now, not next month.
  const kept = exchanges.filter(({ answer }) => answer);
  if (kept.length === 0) return;
  const [first] = kept;
  const title = first!.passage
    ? t('assistant.titled', { question: first!.question, passage: first!.passage })
    : first!.question;
  try {
    const id = await platform.saveConversation(
      conversation,
      bookId,
      title.slice(0, 120),
      kept,
    );
    useAssistant.setState((state) =>
      state.conversation === conversation ? { conversation: id } : {},
    );
  } catch (error) {
    notify.error(error);
  }
}
