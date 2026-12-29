import { ArrowUp, Copy, Square, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, IconButton } from '@/components/ui/Button';
import { ErrorDetails } from '@/components/ui/ErrorDetails';
import { inputStyle, Select } from '@/components/ui/Field';
import { Panel } from '@/features/reader/Panel';
import { t } from '@/i18n';
import type { Engine } from '@/services/document/types';
import { platform, type Book, type Conversation } from '@/services/platform';
import { useNavigation } from '@/stores/navigation';
import { notify } from '@/stores/notices';
import { useProviders } from '@/stores/providers';
import { useSettings } from '@/stores/settings';
import { Answer } from './Answer';
import { ConsentDialog } from './ConsentDialog';
import { SCOPES, type Scope } from './context';
import { placeOf } from './place';
import {
  BOOK_ACTIONS,
  NEEDS,
  PASSAGE_ACTIONS,
  promptFor,
  type ActionName,
} from './prompts';
import { useAssistant, type Exchange } from './store';

interface Props {
  engine: Engine;
  book: Book;
  onClose(): void;
}

interface Ready {
  question: string;
  prompt?: string;
  scope: Scope;
}

const chip =
  'rounded-full border border-line px-3 py-1.5 text-left text-sm hover:border-ink-soft disabled:opacity-50';

export function AssistantPanel({ engine, book, onClose }: Props) {
  const go = useNavigation((state) => state.go);
  const settings = useSettings((state) => state.assistant);
  const change = useSettings((state) => state.change);
  const { providers, loadProviders } = useProviders();
  const { exchanges, passage, busy, conversation, pending } = useAssistant();
  const { ask, stop, reset, setPassage, takePending, open } = useAssistant.getState();
  const [draft, setDraft] = useState('');
  /** A question waiting for the reader to agree. */
  const [waiting, setWaiting] = useState<Ready | null>(null);
  const [earlier, setEarlier] = useState<Conversation[]>([]);
  const input = useRef<HTMLTextAreaElement>(null);
  const last = useRef<HTMLElement>(null);

  const provider = providers.find(({ id }) => id === settings.provider) ?? providers[0];

  const send = (ready: Ready, agreed = false) => {
    if (!provider || busy) return;
    if (!agreed && !provider.local && !provider.allowed) return setWaiting(ready);
    void ask({ ...ready, engine, book, provider, keep: settings.keep });
  };
  const run = (action: ActionName) => {
    const least = SCOPES.indexOf(NEEDS[action] ?? 'passage');
    send({
      question: t(`assistant.action.${action}`),
      prompt: promptFor(action, settings.language.trim() || 'English'),
      scope: SCOPES[Math.max(least, SCOPES.indexOf(settings.scope))]!,
    });
  };
  const submit = () => {
    const question = draft.trim();
    if (!question || busy) return;
    setDraft('');
    send({ question, scope: settings.scope });
  };
  const agree = async () => {
    const ready = waiting;
    setWaiting(null);
    if (!provider || !ready) return;
    try {
      await platform.allowProvider(provider.id, true);
      await loadProviders();
      send(ready, true);
    } catch (error) {
      notify.error(error);
    }
  };

  const latestRun = useRef(run);
  latestRun.current = run;
  useEffect(() => {
    if (!pending || !provider) return;
    const action = takePending();
    if (action) latestRun.current(action);
  }, [pending, provider, takePending]);

  useEffect(() => {
    if (passage && !pending) input.current?.focus();
  }, [passage, pending]);
  useEffect(() => {
    last.current?.scrollIntoView({ block: 'start' });
  }, [exchanges.length]);
  useEffect(() => {
    if (settings.keep && !busy)
      platform.listConversations(book.id).then(setEarlier, notify.error);
  }, [settings.keep, busy, book.id, conversation]);

  const goTo = useCallback(
    (part: number) => {
      const target = engine.sections[part - 1]?.target;
      if (target) void engine.goTo(target);
    },
    [engine],
  );

  if (!provider) {
    return (
      <Panel title={t('assistant.title')} onClose={onClose}>
        <p className="leading-relaxed">{t('assistant.none')}</p>
        <p className="mt-3 text-sm leading-relaxed text-ink-soft">
          {t('assistant.none.help')}
        </p>
        <Button className="mt-6 self-start" onClick={() => go('settings')}>
          {t('assistant.setUp')}
        </Button>
      </Panel>
    );
  }

  const removeEarlier = async (id: number) => {
    try {
      await platform.removeConversation(id);
      if (id === conversation) reset();
      setEarlier((all) => all.filter((one) => one.id !== id));
    } catch (error) {
      notify.error(error);
    }
  };

  const others = earlier.filter(({ id }) => id !== conversation);
  return (
    <Panel title={t('assistant.title')} onClose={onClose}>
      <div className="flex-1">
        {exchanges.length > 0 && (
          <button
            type="button"
            className="mb-4 text-sm text-ink-soft underline underline-offset-4 hover:text-ink"
            onClick={reset}
          >
            {t('assistant.new')}
          </button>
        )}
        <div className="space-y-8">
          {exchanges.map((exchange, index) => (
            <Turn
              key={index}
              exchange={exchange}
              shared={exchanges
                .slice(0, index + 1)
                .flatMap((one) => one.shared?.sections ?? [])}
              engine={engine}
              book={book}
              onGo={goTo}
              ref={index === exchanges.length - 1 ? last : undefined}
            />
          ))}
        </div>

        {exchanges.length === 0 && !passage && (
          <div className="flex flex-col items-start gap-2">
            <p className="mb-2 text-sm leading-relaxed text-ink-soft">
              {t('assistant.start')}
            </p>
            {BOOK_ACTIONS.map((action) => (
              <button
                key={action}
                type="button"
                className={chip}
                disabled={busy}
                onClick={() => run(action)}
              >
                {t(`assistant.action.${action}`)}
              </button>
            ))}
          </div>
        )}
        {exchanges.length === 0 && others.length > 0 && (
          <section className="mt-8">
            <h3 className="text-sm text-ink-soft">{t('assistant.earlier')}</h3>
            <ul className="mt-2 divide-y divide-line">
              {others.map(({ id, title, turns }) => (
                <li key={id} className="flex items-center gap-1">
                  <button
                    type="button"
                    className="min-w-0 flex-1 truncate py-2 text-left text-sm hover:underline"
                    onClick={() => open(id, turns as Exchange[])}
                  >
                    {title}
                  </button>
                  <IconButton
                    label={t('assistant.earlier.remove', { title })}
                    onClick={() => void removeEarlier(id)}
                  >
                    <X size={16} aria-hidden="true" />
                  </IconButton>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      <div className="sticky -bottom-6 -mx-5 mt-6 border-t border-line bg-surface px-5 pt-4 pb-5">
        {passage && (
          <div className="mb-3">
            <div className="flex items-start gap-1">
              <blockquote className="line-clamp-3 min-w-0 flex-1 border-l-2 border-lamp pl-3 font-book text-sm leading-relaxed">
                {passage.text}
              </blockquote>
              <IconButton
                label={t('assistant.passage.clear')}
                onClick={() => setPassage(null)}
              >
                <X size={16} aria-hidden="true" />
              </IconButton>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {PASSAGE_ACTIONS.map((action) => (
                <button
                  key={action}
                  type="button"
                  className={chip}
                  disabled={busy}
                  onClick={() => run(action)}
                >
                  {t(`assistant.action.${action}`)}
                </button>
              ))}
            </div>
          </div>
        )}
        <form
          className="relative"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <textarea
            ref={input}
            rows={2}
            className={`${inputStyle} resize-none pr-12`}
            aria-label={t('assistant.question')}
            placeholder={t(passage ? 'assistant.question.passage' : 'assistant.question')}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (
                event.key !== 'Enter' ||
                event.shiftKey ||
                event.nativeEvent.isComposing
              )
                return;
              event.preventDefault();
              submit();
            }}
          />
          <span className="absolute right-1.5 bottom-3">
            {busy ? (
              <IconButton label={t('assistant.stop')} onClick={stop}>
                <Square size={15} aria-hidden="true" className="fill-current" />
              </IconButton>
            ) : (
              <IconButton
                label={t('assistant.send')}
                type="submit"
                disabled={!draft.trim()}
              >
                <ArrowUp size={18} aria-hidden="true" />
              </IconButton>
            )}
          </span>
        </form>
        <label className="mt-2 flex items-center gap-3 text-sm text-ink-soft">
          <span className="shrink-0">{t('assistant.share')}</span>
          <Select
            className="min-w-0 flex-1"
            value={settings.scope}
            onChange={(event) =>
              change('assistant', { scope: event.target.value as Scope })
            }
          >
            {SCOPES.map((scope) => (
              <option key={scope} value={scope}>
                {t(`assistant.scope.${scope}`)}
              </option>
            ))}
          </Select>
        </label>
        {providers.length > 1 && (
          <label className="mt-2 flex items-center gap-3 text-sm text-ink-soft">
            <span className="shrink-0">{t('assistant.with')}</span>
            <Select
              className="min-w-0 flex-1"
              value={provider.id}
              onChange={(event) =>
                change('assistant', { provider: Number(event.target.value) })
              }
            >
              {providers.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </Select>
          </label>
        )}
        <p className="mt-2.5 text-xs leading-relaxed text-ink-soft">
          {provider.local
            ? t('assistant.local', { name: provider.name })
            : t('assistant.remote', {
                name: provider.name,
                destination: placeOf(provider),
              })}
        </p>
      </div>

      {waiting && (
        <ConsentDialog
          provider={provider}
          onAgree={() => void agree()}
          onClose={() => setWaiting(null)}
        />
      )}
    </Panel>
  );
}

interface TurnProps {
  exchange: Exchange;
  /** Every section shared up to here, which this answer may point to. */
  shared: number[];
  engine: Engine;
  book: Book;
  onGo(part: number): void;
  ref?: React.Ref<HTMLElement>;
}

function Turn({ exchange, shared, engine, book, onGo, ref }: TurnProps) {
  const { question, passage, answer, state, error, provider, destination } = exchange;
  const known = shared.join();
  const nameOf = useCallback(
    (part: number) => {
      if (!known.split(',').includes(String(part - 1))) return null;
      const title = engine.sections[part - 1]?.title;
      return book.format === 'pdf'
        ? t('assistant.page', { page: part })
        : title || t('assistant.part', { part });
    },
    [known, engine, book.format],
  );
  const copy = () =>
    navigator.clipboard
      .writeText(answer)
      .then(() => notify.say(t('assistant.copied')), notify.error);
  const working = state === 'reading' || state === 'writing';
  const { shared: sent } = exchange;

  return (
    <article ref={ref} className="scroll-mt-2">
      <h3 className="font-medium">{question}</h3>
      {passage && (
        <blockquote className="mt-2 line-clamp-3 border-l-2 border-lamp pl-3 font-book text-sm leading-relaxed text-ink-soft">
          {passage}
        </blockquote>
      )}
      <div className="mt-3">
        {answer && <Answer text={answer} nameOf={nameOf} onGo={onGo} />}
        {working && (
          <p role="status" className="mt-2 text-sm text-ink-soft">
            {t(state === 'reading' ? 'assistant.reading' : 'assistant.writing')}
          </p>
        )}
        {(state === 'length' || state === 'refused' || state === 'stopped') && (
          <p className="mt-2 text-sm text-ink-soft">{t(`assistant.${state}`)}</p>
        )}
        {error && (
          <div role="alert" className="mt-2">
            <ErrorDetails error={error} />
          </div>
        )}
      </div>
      {!working && answer && (
        <div className="mt-2 flex items-start gap-1 text-xs leading-relaxed text-ink-soft">
          <p className="flex-1 pt-2">
            {sent && sent.words > 0
              ? t(destination ? 'assistant.sent' : 'assistant.read', {
                  words: sent.words.toLocaleString('en'),
                  scope: t(`assistant.scope.${sent.scope}`).toLowerCase(),
                  name: provider,
                })
              : t('assistant.sent.none', { name: provider })}
            {sent && sent.fraction < 0.995 && (
              <>
                {' '}
                {t('assistant.partial', {
                  percent: Math.max(1, Math.round(sent.fraction * 100)),
                })}
              </>
            )}
          </p>
          <IconButton label={t('assistant.copy')} onClick={() => void copy()}>
            <Copy size={16} aria-hidden="true" />
          </IconButton>
        </div>
      )}
    </article>
  );
}
