import { LayoutGrid, List, Pencil, Plus, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Mark } from '@/components/brand/Mark';
import { Button, IconButton } from '@/components/ui/Button';
import { Select, TextInput } from '@/components/ui/Field';
import { UpdateNotice } from '@/features/updates/UpdateNotice';
import { t } from '@/i18n';
import { platform, type Book, type Collection } from '@/services/platform';
import { useLibrary } from '@/stores/library';
import { useNavigation } from '@/stores/navigation';
import { useSettings, type LibrarySort } from '@/stores/settings';
import { BookCover } from './BookCover';
import { BookDetails } from './BookDetails';
import { BookCard, BookRow } from './BookItems';
import { CollectionDialog } from './CollectionDialog';
import { ImportStatus } from './ImportStatus';
import { arrange, isReading, type Filter } from './shelf';

const SORTS: LibrarySort[] = ['opened', 'added', 'title', 'author'];
const FILTERS = ['all', 'reading', 'favorites'] as const;

function ContinueReading({ book, onRead }: { book: Book; onRead(): void }) {
  return (
    <section className="mb-12 flex items-center gap-7 rounded-panel bg-surface p-6">
      <div className="w-28 shrink-0">
        <BookCover book={book} />
      </div>
      <div className="min-w-0">
        <h2 className="line-clamp-2 font-book text-2xl leading-snug">{book.title}</h2>
        {book.author && <p className="mt-1 truncate text-ink-soft">{book.author}</p>}
        <div className="mt-5 flex items-center gap-4">
          <Button onClick={onRead}>{t('library.continue')}</Button>
          <span className="text-sm text-ink-soft">
            {t('library.progress', { percent: Math.round(book.progress * 100) })}
          </span>
        </div>
      </div>
    </section>
  );
}

function Empty({ onAdd }: { onAdd(): void }) {
  return (
    <div className="flex flex-col items-center py-10 text-center">
      <Mark className="size-36 text-line" />
      {/* The shelf the arch stands on. */}
      <div className="h-px w-64 bg-line" />
      <h2 className="mt-9 font-book text-2xl">{t('library.empty.title')}</h2>
      <p className="mt-3 max-w-sm leading-relaxed text-ink-soft">
        {t('library.empty.body')}
      </p>
      <Button className="mt-7" onClick={onAdd}>
        <Plus size={18} aria-hidden="true" />
        {t('library.add')}
      </Button>
    </div>
  );
}

export function LibraryView() {
  const { books, collections, load, chooseAndImport, importPaths, importing } =
    useLibrary();
  const { view, sort } = useSettings((state) => state.library);
  const change = useSettings((state) => state.change);
  const read = useNavigation((state) => state.read);

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [details, setDetails] = useState<number | null>(null);
  const [editing, setEditing] = useState<Collection | 'new' | null>(null);
  const [hovering, setHovering] = useState(false);

  useEffect(() => void load(), [load]);
  useEffect(
    () =>
      platform.onFileDrop({
        onHover: setHovering,
        onDrop: (paths) => void importPaths(paths),
      }),
    [importPaths],
  );

  if (!books) return null;

  const shown = arrange(books, { filter, query, sort });
  const browsing = filter === 'all' && query === '';
  const current = browsing
    ? arrange(books, { filter: 'reading', query: '', sort: 'opened' }).find(
        (book) => !book.missing,
      )
    : undefined;
  const selected =
    typeof filter === 'object'
      ? collections.find((collection) => collection.id === filter.collection)
      : undefined;
  const detailed = books.find((book) => book.id === details);
  const open = (book: Book) => (book.missing ? setDetails(book.id) : read(book.id));

  return (
    <div className="mx-auto min-h-full max-w-6xl px-8 py-10">
      <div className="mb-8 flex items-center justify-between gap-4">
        <h1 className="font-book text-3xl">{t('library.title')}</h1>
        {books.length > 0 && (
          <Button disabled={importing?.running} onClick={() => void chooseAndImport()}>
            <Plus size={18} aria-hidden="true" />
            {t('library.add')}
          </Button>
        )}
      </div>

      <ImportStatus />
      {books.length > 0 && <UpdateNotice />}

      {books.length === 0 ? (
        !importing?.running && <Empty onAdd={() => void chooseAndImport()} />
      ) : (
        <>
          {current && isReading(current) && (
            <ContinueReading book={current} onRead={() => open(current)} />
          )}

          <div className="mb-8 flex flex-wrap items-center gap-3">
            <div className="relative min-w-52 flex-1">
              <Search
                size={16}
                aria-hidden="true"
                className="absolute top-1/2 left-3 -translate-y-1/2 text-ink-soft"
              />
              <TextInput
                type="search"
                aria-label={t('library.search')}
                placeholder={t('library.search')}
                className="pl-9"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            <Select
              aria-label={t('library.filter')}
              className="max-w-52"
              value={typeof filter === 'object' ? String(filter.collection) : filter}
              onChange={({ target: { value } }) => {
                if (value === 'new') setEditing('new');
                else if (/^\d+$/.test(value)) setFilter({ collection: Number(value) });
                else setFilter(value as Filter);
              }}
            >
              {FILTERS.map((name) => (
                <option key={name} value={name}>
                  {t(`library.filter.${name}`)}
                </option>
              ))}
              <optgroup label={t('book.collections')}>
                {collections.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
                <option value="new">{t('library.collection.new')}…</option>
              </optgroup>
            </Select>
            {selected && (
              <IconButton
                label={t('library.collection.options')}
                onClick={() => setEditing(selected)}
              >
                <Pencil size={16} aria-hidden="true" />
              </IconButton>
            )}
            <Select
              aria-label={t('library.sort')}
              className="max-w-52"
              value={sort}
              onChange={(event) =>
                change('library', { sort: event.target.value as LibrarySort })
              }
            >
              {SORTS.map((name) => (
                <option key={name} value={name}>
                  {t(`library.sort.${name}`)}
                </option>
              ))}
            </Select>
            <div className="flex">
              <IconButton
                label={t('library.view.grid')}
                active={view === 'grid'}
                onClick={() => change('library', { view: 'grid' })}
              >
                <LayoutGrid size={18} aria-hidden="true" />
              </IconButton>
              <IconButton
                label={t('library.view.list')}
                active={view === 'list'}
                onClick={() => change('library', { view: 'list' })}
              >
                <List size={18} aria-hidden="true" />
              </IconButton>
            </div>
          </div>

          {shown.length === 0 ? (
            <div className="py-16 text-center">
              <h2 className="font-book text-2xl">{t('library.none.title')}</h2>
              <p className="mt-3 text-ink-soft">{t('library.none.body')}</p>
              <Button
                variant="quiet"
                className="mt-6"
                onClick={() => {
                  setQuery('');
                  setFilter('all');
                }}
              >
                {t('library.none.reset')}
              </Button>
            </div>
          ) : (
            <ul
              className={
                view === 'grid'
                  ? 'grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-x-7 gap-y-9'
                  : ''
              }
            >
              {shown.map((book) => {
                const Item = view === 'grid' ? BookCard : BookRow;
                return (
                  <Item
                    key={book.id}
                    book={book}
                    onRead={() => open(book)}
                    onDetails={() => setDetails(book.id)}
                  />
                );
              })}
            </ul>
          )}
        </>
      )}

      {detailed && <BookDetails book={detailed} onClose={() => setDetails(null)} />}
      {editing && (
        <CollectionDialog
          collection={editing === 'new' ? undefined : editing}
          onClose={(result) => {
            setEditing(null);
            if (result) {
              setFilter(
                result.selected === null ? 'all' : { collection: result.selected },
              );
            }
          }}
        />
      )}
      {hovering && (
        <div className="pointer-events-none fixed inset-4 z-40 grid place-items-center rounded-panel border-2 border-dashed border-lamp bg-paper/90">
          <p className="font-book text-2xl">{t('library.drop')}</p>
        </div>
      )}
    </div>
  );
}
