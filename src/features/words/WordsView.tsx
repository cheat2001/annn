import { Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Select, TextInput } from '@/components/ui/Field';
import { t } from '@/i18n';
import { platform, type Word, type WordPatch } from '@/services/platform';
import { useNavigation } from '@/stores/navigation';
import { notify } from '@/stores/notices';
import { Review } from './Review';
import { isDue } from './schedule';
import { WordDetails } from './WordDetails';

const FILTERS = ['all', 'due', 'new', 'learning', 'known'] as const;
type Filter = (typeof FILTERS)[number];

function matches(word: Word, filter: Filter, query: string) {
  if (filter === 'due' && !isDue(word)) return false;
  if (filter !== 'all' && filter !== 'due' && word.status !== filter) return false;
  const text = [word.word, word.definition, word.example, word.note, word.bookTitle]
    .join(' ')
    .toLowerCase();
  return text.includes(query.trim().toLowerCase());
}

export function WordsView() {
  const read = useNavigation((state) => state.read);
  const [words, setWords] = useState<Word[] | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [selected, setSelected] = useState<number | null>(null);
  /** The words being reviewed, fixed when the session starts. */
  const [session, setSession] = useState<Word[] | null>(null);

  useEffect(() => {
    platform.listWords().then(setWords, notify.error);
  }, []);
  if (!words) return null;

  const replace = (word: Word) =>
    setWords((all) => all!.map((old) => (old.id === word.id ? word : old)));

  if (session) {
    return <Review words={session} onUpdate={replace} onDone={() => setSession(null)} />;
  }

  const due = words
    .filter((word) => isDue(word))
    .sort((a, b) => (a.due < b.due ? -1 : 1));
  const shown = words.filter((word) => matches(word, filter, query));
  const open = words.find(({ id }) => id === selected);

  const attempt = async (work: () => Promise<void>) => {
    try {
      await work();
    } catch (error) {
      notify.error(error);
    }
  };
  const save = (id: number, patch: WordPatch) =>
    attempt(async () => {
      replace(await platform.updateWord(id, patch));
      setSelected(null);
    });
  const remove = (id: number) =>
    attempt(async () => {
      await platform.removeWord(id);
      setSelected(null);
      setWords(words.filter((word) => word.id !== id));
    });
  const exportWords = () =>
    attempt(async () => {
      if (await platform.exportNotes('words', t('words.file')))
        notify.say(t('words.exported'));
    });

  return (
    <div className="mx-auto max-w-3xl px-8 py-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-book text-3xl">{t('words.title')}</h1>
        {words.length > 0 && (
          <div className="flex gap-3">
            <Button variant="quiet" onClick={() => void exportWords()}>
              {t('notes.export')}
            </Button>
            {due.length > 0 && (
              <Button onClick={() => setSession(due)}>
                {due.length === 1
                  ? t('review.startOne')
                  : t('review.start', { count: due.length })}
              </Button>
            )}
          </div>
        )}
      </div>

      {words.length === 0 ? (
        <div className="mt-16 max-w-md">
          <h2 className="font-book text-xl">{t('words.empty.title')}</h2>
          <p className="mt-2 leading-relaxed text-ink-soft">{t('words.empty.body')}</p>
        </div>
      ) : (
        <>
          <div className="mt-8 flex gap-3">
            <div className="relative flex-1">
              <Search
                size={18}
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-soft"
              />
              <TextInput
                type="search"
                className="pl-10"
                aria-label={t('words.search')}
                placeholder={t('words.search')}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            <Select
              className="w-44"
              aria-label={t('notes.filter')}
              value={filter}
              onChange={(event) => setFilter(event.target.value as Filter)}
            >
              {FILTERS.map((name) => (
                <option key={name} value={name}>
                  {t(`words.filter.${name}`)}
                </option>
              ))}
            </Select>
          </div>
          {shown.length === 0 && <p className="mt-8 text-ink-soft">{t('words.none')}</p>}
          <ul className="mt-6 divide-y divide-line">
            {shown.map((word) => (
              <li key={word.id}>
                <button
                  type="button"
                  onClick={() => setSelected(word.id)}
                  className="flex w-full items-baseline gap-5 rounded-control px-2 py-3 text-left hover:bg-line/30"
                >
                  <span className="w-40 shrink-0 font-book text-lg">{word.word}</span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-sm leading-relaxed">
                      {word.definition || word.example}
                    </span>
                    {word.bookTitle && (
                      <span className="mt-0.5 block truncate text-xs text-ink-soft">
                        {word.bookTitle}
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 text-xs text-ink-soft">
                    {t(`words.status.${word.status}`)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {open && (
        <WordDetails
          word={open}
          onClose={() => setSelected(null)}
          onSave={(patch) => void save(open.id, patch)}
          onRemove={() => void remove(open.id)}
          onOpen={
            open.bookId !== null && open.location
              ? () => read(open.bookId!, open.location)
              : undefined
          }
        />
      )}
    </div>
  );
}
