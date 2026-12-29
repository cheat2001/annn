import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { localDay } from '@/features/reader/useReadingTime';
import { t } from '@/i18n';
import { platform, type ReadingSession } from '@/services/platform';
import { useNavigation } from '@/stores/navigation';
import { notify } from '@/stores/notices';
import { useSettings } from '@/stores/settings';
import { DaysChart } from './DaysChart';
import { dayName, duration } from './format';
import { daysInARow, history, lastDays, total, usualTime } from './statistics';

const DAYS = 30;
const PAGE = 14;

/** What was read and for how long. Kept on this computer, for the reader alone. */
export function HistoryView() {
  const [sessions, setSessions] = useState<ReadingSession[] | null>(null);
  const [pages, setPages] = useState(1);
  const [clearing, setClearing] = useState(false);
  const read = useNavigation((state) => state.read);
  const { record, insights } = useSettings((state) => state.history);
  const change = useSettings((state) => state.change);

  useEffect(() => {
    platform.listSessions().then(setSessions, notify.error);
  }, []);

  const facts = useMemo(() => {
    if (!sessions) return null;
    const today = localDay();
    const days = lastDays(sessions, today, DAYS);
    return {
      days,
      today: days.at(-1)!.seconds,
      week: total(days.slice(-7)),
      all: total(sessions),
      row: daysInARow(sessions, today),
      usual: usualTime(sessions),
      past: history(sessions),
    };
  }, [sessions]);
  if (!facts) return null;

  const clear = async () => {
    setClearing(false);
    try {
      await platform.clearSessions();
      setSessions([]);
    } catch (error) {
      notify.error(error);
    }
  };

  const notes = [
    facts.row > 1 && t('history.row', { count: facts.row }),
    facts.usual && t(`history.usual.${facts.usual}`),
  ].filter(Boolean);

  return (
    <div className="mx-auto max-w-2xl px-8 py-10">
      <h1 className="font-book text-3xl">{t('history.title')}</h1>
      {facts.all === 0 ? (
        <p className="mt-4 leading-relaxed text-ink-soft">
          {t(record ? 'history.empty' : 'history.off')}
        </p>
      ) : (
        <>
          <dl className="mt-6 flex flex-wrap gap-x-12 gap-y-4">
            {(['today', 'week', 'all'] as const).map((name) => (
              <div key={name} className="flex flex-col-reverse">
                <dt className="text-sm text-ink-soft">{t(`history.${name}`)}</dt>
                <dd className="font-book text-2xl">{duration(facts[name])}</dd>
              </div>
            ))}
          </dl>
          {insights && notes.length > 0 && (
            <p className="mt-5 leading-relaxed text-ink-soft">{notes.join(' ')}</p>
          )}

          <h2 className="mt-10 mb-8 font-medium">{t('history.month')}</h2>
          <DaysChart days={facts.days} />

          <h2 className="mt-10 font-medium">{t('history.past')}</h2>
          <ol className="mt-3">
            {facts.past.slice(0, pages * PAGE).map(({ day, books }) => (
              <li key={day} className="border-t border-line py-3">
                <h3 className="text-sm text-ink-soft">{dayName(day)}</h3>
                <ul className="mt-1">
                  {books.map(({ key, bookId, title, seconds }) => (
                    <li
                      key={key}
                      className="flex items-baseline justify-between gap-4 py-1"
                    >
                      {bookId === null ? (
                        <span className="min-w-0 truncate font-book">
                          {title}
                          <span className="ml-2 font-ui text-sm text-ink-soft">
                            {t('history.gone')}
                          </span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="min-w-0 truncate text-left font-book hover:underline"
                          onClick={() => read(bookId)}
                        >
                          {title}
                        </button>
                      )}
                      <span className="shrink-0 text-sm text-ink-soft tabular-nums">
                        {duration(seconds)}
                      </span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
          {facts.past.length > pages * PAGE && (
            <Button variant="quiet" className="mt-4" onClick={() => setPages(pages + 1)}>
              {t('history.more')}
            </Button>
          )}
        </>
      )}

      <section className="mt-10 space-y-4 border-t border-line pt-8">
        {(['record', 'insights'] as const).map((name) => (
          <label key={name} className="flex items-start gap-3">
            <input
              type="checkbox"
              className="mt-1 size-4 accent-leaf"
              checked={name === 'record' ? record : insights}
              onChange={(event) => change('history', { [name]: event.target.checked })}
            />
            <span>
              {t(`history.${name}`)}
              <span className="mt-1 block text-sm text-ink-soft">
                {t(`history.${name}.help`)}
              </span>
            </span>
          </label>
        ))}
        {facts.all > 0 && (
          <Button variant="quiet" onClick={() => setClearing(true)}>
            {t('history.clear')}
          </Button>
        )}
      </section>

      {clearing && (
        <Dialog
          title={t('history.clear.title')}
          onClose={() => setClearing(false)}
          className="max-w-md"
        >
          <p className="leading-relaxed text-ink-soft">{t('history.clear.help')}</p>
          <div className="mt-6 flex justify-end gap-3">
            <Button variant="quiet" onClick={() => setClearing(false)}>
              {t('action.cancel')}
            </Button>
            <Button variant="danger" onClick={() => void clear()}>
              {t('history.clear.agree')}
            </Button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
