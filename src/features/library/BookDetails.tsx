import { Heart } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Field, inputStyle, TextInput } from '@/components/ui/Field';
import { t } from '@/i18n';
import { platform, type Book } from '@/services/platform';
import { useLibrary } from '@/stores/library';
import { notify } from '@/stores/notices';
import { BookCover } from './BookCover';

const FIELDS = ['title', 'author', 'publisher', 'published', 'language'] as const;

export function BookDetails({ book, onClose }: { book: Book; onClose(): void }) {
  const { collections, replace, load } = useLibrary();
  const [removing, setRemoving] = useState(false);
  const [notes, setNotes] = useState(0);

  /** Runs an action that may return the updated book. */
  const run = async (action: Promise<Book | null | void>) => {
    try {
      const updated = await action;
      if (updated) replace(updated);
      return true;
    } catch (error) {
      notify.error(error);
      return false;
    }
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const patch = Object.fromEntries(
      [...FIELDS, 'description' as const].map((name) => [name, String(form.get(name))]),
    );
    if (await run(platform.updateBook(book.id, patch))) onClose();
  };

  if (removing) {
    return (
      <Dialog
        title={t('book.remove.title', { title: book.title })}
        onClose={() => setRemoving(false)}
        className="max-w-md"
      >
        <p className="leading-relaxed text-ink-soft">
          {t(book.managed ? 'book.remove.body.managed' : 'book.remove.body')}
        </p>
        {notes > 0 && (
          <p className="mt-3 leading-relaxed">
            {notes === 1
              ? t('book.remove.notes.one')
              : t('book.remove.notes', { count: notes })}
          </p>
        )}
        <div className="mt-6 flex justify-end gap-3">
          <Button variant="quiet" onClick={() => setRemoving(false)}>
            {t('action.cancel')}
          </Button>
          <Button
            variant="danger"
            onClick={async () => {
              await run(platform.removeBook(book.id));
              await load();
              onClose();
            }}
          >
            {t('action.remove')}
          </Button>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog title={t('book.edit')} onClose={onClose} className="max-w-2xl">
      <form onSubmit={(event) => void save(event)} className="flex gap-7 max-sm:flex-col">
        <div className="w-40 shrink-0 space-y-3">
          <BookCover book={book} />
          <Button
            variant="quiet"
            className="w-full"
            onClick={() => void run(platform.chooseCover(book.id))}
          >
            {t('book.cover')}
          </Button>
          <Button
            variant="quiet"
            aria-pressed={book.favorite}
            className="w-full"
            onClick={() =>
              void run(platform.updateBook(book.id, { favorite: !book.favorite }))
            }
          >
            <Heart
              size={16}
              aria-hidden="true"
              className={book.favorite ? 'fill-lamp text-lamp' : ''}
            />
            {t('book.favorite')}
          </Button>
        </div>

        <div className="min-w-0 flex-1 space-y-4">
          {FIELDS.map((name) => (
            <Field key={name} label={t(`book.${name}`)}>
              <TextInput name={name} defaultValue={book[name] ?? ''} />
            </Field>
          ))}
          <Field label={t('book.description')}>
            <textarea
              name="description"
              rows={4}
              className={inputStyle}
              defaultValue={book.description ?? ''}
            />
          </Field>

          <fieldset>
            <legend className="mb-1.5 text-sm text-ink-soft">
              {t('book.collections')}
            </legend>
            {collections.length === 0 && (
              <p className="text-sm">{t('book.collections.none')}</p>
            )}
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {collections.map(({ id, name }) => (
                <label key={id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="size-4 accent-leaf"
                    checked={book.collections.includes(id)}
                    onChange={async (event) => {
                      const { checked } = event.target;
                      if (await run(platform.setCollectionMember(id, book.id, checked))) {
                        await load();
                      }
                    }}
                  />
                  {name}
                </label>
              ))}
            </div>
          </fieldset>

          <div className="text-sm">
            <p className="text-ink-soft">{t('book.file')}</p>
            <p className="mt-1 break-all select-text">{book.path}</p>
            {book.missing && (
              <div className="mt-3">
                <p className="mb-3 text-danger">{t('book.missing')}</p>
                <Button
                  variant="quiet"
                  onClick={() => void run(platform.locateBook(book.id))}
                >
                  {t('book.locate')}
                </Button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
            <Button
              variant="danger"
              onClick={async () => {
                try {
                  setNotes((await platform.listAnnotations(book.id)).length);
                  setRemoving(true);
                } catch (error) {
                  notify.error(error);
                }
              }}
            >
              {t('book.remove')}
            </Button>
            <Button type="submit">{t('action.save')}</Button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}
