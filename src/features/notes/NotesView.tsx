import { Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Select, TextInput } from '@/components/ui/Field';
import { t } from '@/i18n';
import { platform, type Annotation } from '@/services/platform';
import { useLibrary } from '@/stores/library';
import { useNavigation } from '@/stores/navigation';
import { notify } from '@/stores/notices';
import { FILTERS, filterNotes, type Filter } from './filter';
import { NoteItem } from './NoteItem';

/** Every note in the library, grouped by book. */
export function NotesView() {
  const { books, load } = useLibrary();
  const read = useNavigation((state) => state.read);
  const [notes, setNotes] = useState<Annotation[] | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  useEffect(() => {
    if (!books) void load();
    platform.listAnnotations().then(setNotes, notify.error);
  }, [books, load]);

  const groups = useMemo(() => {
    const shown = Map.groupBy(filterNotes(notes ?? [], filter, query), (n) => n.bookId);
    return (books ?? []).flatMap((book) => {
      const own = shown.get(book.id);
      return own ? [{ book, own }] : [];
    });
  }, [books, notes, filter, query]);

  if (!notes || !books) return null;

  const exportNotes = async () => {
    try {
      if (await platform.exportNotes('markdown', t('notes.file')))
        notify.say(t('notes.exported'));
    } catch (error) {
      notify.error(error);
    }
  };

  const remove = async (id: number) => {
    try {
      await platform.removeAnnotation(id);
      setNotes(notes.filter((note) => note.id !== id));
    } catch (error) {
      notify.error(error);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-8 py-12">
      <div className="flex items-center justify-between gap-4">
        <h1 className="font-book text-3xl">{t('notes.title')}</h1>
        {notes.length > 0 && (
          <Button variant="quiet" onClick={() => void exportNotes()}>
            {t('notes.export')}
          </Button>
        )}
      </div>

      {notes.length === 0 ? (
        <div className="mt-16 max-w-md">
          <h2 className="font-book text-xl">{t('notes.empty.title')}</h2>
          <p className="mt-2 leading-relaxed text-ink-soft">{t('notes.empty.body')}</p>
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
                aria-label={t('notes.search')}
                placeholder={t('notes.search')}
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
                  {t(`notes.filter.${name}`)}
                </option>
              ))}
            </Select>
          </div>
          {groups.length === 0 && <p className="mt-8 text-ink-soft">{t('notes.none')}</p>}
          {groups.map(({ book, own }) => (
            <section key={book.id} className="mt-10">
              <h2 className="font-book text-xl">{book.title}</h2>
              {book.author && <p className="text-sm text-ink-soft">{book.author}</p>}
              <ul className="mt-2 divide-y divide-line">
                {own.map((annotation) => (
                  <NoteItem
                    key={annotation.id}
                    annotation={annotation}
                    onGo={() => read(book.id, annotation.location)}
                    onRemove={() => void remove(annotation.id)}
                  />
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
    </div>
  );
}
