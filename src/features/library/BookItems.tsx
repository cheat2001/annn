import { Ellipsis, Heart } from 'lucide-react';
import { IconButton } from '@/components/ui/Button';
import { t } from '@/i18n';
import type { Book } from '@/services/platform';
import { BookCover } from './BookCover';
import { isReading } from './shelf';

interface Props {
  book: Book;
  onRead(): void;
  onDetails(): void;
}

function status(book: Book) {
  if (book.missing) return t('library.missing');
  if (book.progress === 0) return '';
  return t('library.progress', { percent: Math.round(book.progress * 100) });
}

function Status({ book }: { book: Book }) {
  return <span className={book.missing ? 'text-danger' : ''}>{status(book)}</span>;
}

export function BookCard({ book, onRead, onDetails }: Props) {
  return (
    <li className="group relative">
      <button
        type="button"
        // Says all that the cover shows, so that it can also be pressed by voice.
        aria-label={t('book.openNamed', {
          title: [book.title, book.author].filter(Boolean).join(', '),
        })}
        onClick={onRead}
        className={`block w-full text-left ${book.missing ? 'opacity-55' : ''}`}
      >
        <BookCover book={book} />
        {isReading(book) && (
          <span className="mt-2 block h-0.5 bg-line">
            <span
              className="block h-full bg-lamp"
              style={{ width: `${book.progress * 100}%` }}
            />
          </span>
        )}
      </button>
      <div className="mt-2.5 flex items-start gap-1">
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-sm leading-snug font-medium">{book.title}</p>
          <p className="mt-0.5 truncate text-[0.8125rem] text-ink-soft">
            {book.missing ? <Status book={book} /> : book.author}
          </p>
        </div>
        <IconButton
          label={t('book.detailsNamed', { title: book.title })}
          className="-mt-2 -mr-2 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
          onClick={onDetails}
        >
          <Ellipsis size={18} aria-hidden="true" />
        </IconButton>
      </div>
    </li>
  );
}

export function BookRow({ book, onRead, onDetails }: Props) {
  return (
    <li className="flex items-center gap-4 border-b border-line py-3">
      <button
        type="button"
        onClick={onRead}
        className={`flex min-w-0 flex-1 items-center gap-4 text-left ${
          book.missing ? 'opacity-55' : ''
        }`}
      >
        <span className="sr-only">{t('book.open')}</span>
        <span className="w-10 shrink-0">
          <BookCover book={book} tiny />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{book.title}</span>
          <span className="block truncate text-sm text-ink-soft">
            {book.author ?? t('library.unknownAuthor')}
          </span>
        </span>
        {book.favorite && (
          <Heart size={16} className="shrink-0 fill-lamp text-lamp" aria-hidden="true" />
        )}
        <span className="w-28 shrink-0 text-right text-sm text-ink-soft">
          <Status book={book} />
        </span>
        <span className="w-10 shrink-0 text-right text-xs text-ink-soft uppercase">
          {book.format}
        </span>
      </button>
      <IconButton
        label={t('book.detailsNamed', { title: book.title })}
        onClick={onDetails}
      >
        <Ellipsis size={18} aria-hidden="true" />
      </IconButton>
    </li>
  );
}
