import { platform, type Book } from '@/services/platform';

export const CLOTH = [
  'bg-cloth-1',
  'bg-cloth-2',
  'bg-cloth-3',
  'bg-cloth-4',
  'bg-cloth-5',
];

interface Props {
  book: Book;
  /** Too small for a title anyone could read. */
  tiny?: boolean;
  className?: string;
}

/** The book's cover, or a plain cloth binding with its title when it has none. */
export function BookCover({ book, tiny, className = '' }: Props) {
  const frame = `block aspect-2/3 w-full overflow-hidden rounded-[3px] shadow-book ${className}`;
  if (book.coverVersion !== null) {
    return (
      <img
        src={platform.coverUrl(book)}
        alt=""
        loading="lazy"
        decoding="async"
        draggable={false}
        className={`${frame} bg-line object-cover`}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`${frame} @container relative text-on-cloth ${CLOTH[book.id % CLOTH.length]}`}
    >
      {/* The hinge along the spine. */}
      <span className="absolute inset-y-0 left-[6%] w-px bg-black/25" />
      {!tiny && (
        <span className="flex h-full flex-col justify-between py-[14cqw] pr-[9cqw] pl-[14cqw]">
          <span className="line-clamp-5 font-book text-[11cqw] leading-snug">
            {book.title}
          </span>{' '}
          <span className="line-clamp-2 text-[7cqw] opacity-80">{book.author}</span>
        </span>
      )}
    </span>
  );
}
