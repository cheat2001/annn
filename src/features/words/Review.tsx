import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { t } from '@/i18n';
import { platform, type Word } from '@/services/platform';
import { notify } from '@/stores/notices';
import { formatWait, GRADES, outcomes, type Grade } from './schedule';

interface Props {
  words: Word[];
  onUpdate(word: Word): void;
  onDone(): void;
}

/** Flashcards: remember the word, look at the answer, say how it went. */
export function Review({ words, onUpdate, onDone }: Props) {
  const [queue, setQueue] = useState(words);
  const [shown, setShown] = useState(false);
  const [saving, setSaving] = useState(false);
  const [word] = queue;
  const next = useMemo(() => word && outcomes(word), [word]);

  const answer = async (grade: Grade) => {
    if (!word || !next || saving) return;
    setSaving(true);
    try {
      const updated = await platform.updateWord(word.id, next[grade].patch);
      onUpdate(updated);
      setShown(false);
      // A forgotten word comes round again before the session ends.
      setQueue(([, ...rest]) => (grade === 'again' ? [...rest, updated] : rest));
    } catch (error) {
      notify.error(error);
    }
    setSaving(false);
  };

  const onKey = (event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === 'Escape') return onDone();
    const onButton = (event.target as Element).closest?.('button');
    if (!shown && event.key === ' ' && !onButton) {
      event.preventDefault();
      setShown(true);
    }
    const grade = GRADES[Number(event.key) - 1];
    if (shown && grade) void answer(grade);
  };
  const latest = useRef(onKey);
  latest.current = onKey;
  useEffect(() => {
    const listener = (event: KeyboardEvent) => latest.current(event);
    addEventListener('keydown', listener);
    return () => removeEventListener('keydown', listener);
  }, []);

  if (!word || !next) {
    return (
      <div className="mx-auto mt-24 max-w-md px-8 text-center">
        <h1 className="font-book text-3xl">{t('review.done.title')}</h1>
        <p className="mt-3 leading-relaxed text-ink-soft">{t('review.done.body')}</p>
        <Button className="mt-8" onClick={onDone}>
          {t('review.back')}
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-full max-w-xl flex-col px-8 py-10">
      <div className="flex items-center justify-between text-sm text-ink-soft">
        <span role="status">
          {queue.length === 1
            ? t('review.leftOne')
            : t('review.left', { count: queue.length })}
        </span>
        <Button variant="quiet" onClick={onDone}>
          {t('review.stop')}
        </Button>
      </div>

      <section
        aria-live="polite"
        className="mt-8 flex min-h-72 flex-1 flex-col justify-center rounded-panel bg-surface p-10 text-center shadow-book"
      >
        <h1 className="font-book text-4xl leading-snug">{word.word}</h1>
        {word.example && (
          <p className="mt-5 font-book leading-relaxed text-ink-soft">{word.example}</p>
        )}
        {shown && (
          <div className="mt-6 border-t border-line pt-6 text-left leading-relaxed whitespace-pre-line select-text">
            {word.definition || t('words.noDefinition')}
            {word.note && <p className="mt-3 text-ink-soft">{word.note}</p>}
          </div>
        )}
      </section>

      <div className="mt-6 flex justify-center gap-3">
        {shown ? (
          GRADES.map((grade) => (
            <Button
              key={grade}
              variant="quiet"
              className="flex-1 flex-col gap-0!"
              onClick={() => void answer(grade)}
            >
              {t(`review.${grade}`)}
              <span className="text-xs font-normal text-ink-soft">
                {formatWait(next[grade].minutes)}
              </span>
            </Button>
          ))
        ) : (
          <Button onClick={() => setShown(true)}>{t('review.show')}</Button>
        )}
      </div>
      <p className="mt-4 text-center text-xs text-ink-soft">
        {t(shown ? 'review.keys.answer' : 'review.keys.show')}
      </p>
    </div>
  );
}
