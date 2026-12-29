import type { CSSProperties, ReactNode } from 'react';
import { CLOTH } from '@/features/library/BookCover';
import type { Book } from '@/services/platform';
import type { LightPosition } from '@/stores/settings';
import { curve, shadows, stacks, type BookSize } from './desk';

interface Props {
  /** Null reads on the plain page, or on loose sheets. */
  size: BookSize | null;
  /** Loose sheets: each page of a PDF lies on the table by itself. */
  sheets: boolean;
  book: Book | null;
  chapter: string;
  progress: number;
  lights: LightPosition[];
  dark: boolean;
  children: ReactNode;
}

/**
 * Lays the book on the table: its cover, the edges of its pages, and the curve into the
 * spine. The page inside always stays the same element, so the document keeps its place.
 */
export function BookOnDesk({
  size,
  sheets,
  book,
  chapter,
  progress,
  lights,
  dark,
  children,
}: Props) {
  const edges = stacks(progress);
  const paper = 'var(--paper)';
  const edge = (direction: 'left' | 'right'): CSSProperties => ({
    [direction]: -edges[direction],
    width: edges[direction],
    background: `repeating-linear-gradient(90deg, color-mix(in srgb, ${paper} 94%, black) 0 1px, color-mix(in srgb, ${paper} 76%, black) 1px 2px)`,
  });
  const head = 'absolute top-3 z-[4] w-[36%] truncate text-[0.6875rem] text-ink';
  return (
    <div
      data-book={size ? (size.spread ? 'spread' : 'page') : undefined}
      className={size ? 'absolute inset-0 m-auto' : 'absolute inset-0'}
      style={size ? { width: size.width, height: size.height } : undefined}
    >
      {size && (
        <div aria-hidden="true" className="pointer-events-none">
          <div
            className={`absolute -inset-y-2 rounded-md ${CLOTH[(book?.id ?? 0) % CLOTH.length]}`}
            style={{
              left: size.spread ? -edges.left - 7 : -4,
              right: -edges.right - 7,
              boxShadow: shadows(lights),
              // Beside a dark page, the cover would be the brightest thing in sight.
              filter: dark ? 'brightness(0.4)' : undefined,
            }}
          />
          {size.spread && (
            <div
              className="absolute -bottom-7 left-1/2 ml-4 h-10 w-2.5 bg-cloth-2 [clip-path:polygon(0_0,100%_0,100%_100%,50%_82%,0_100%)]"
              style={{ filter: dark ? 'brightness(0.5)' : 'brightness(1.25)' }}
            />
          )}
          {size.spread && (
            <div className="absolute inset-y-0 rounded-l-xs" style={edge('left')} />
          )}
          <div className="absolute inset-y-0 rounded-r-xs" style={edge('right')} />
        </div>
      )}
      <div
        className={`absolute inset-0 overflow-hidden ${size ? 'bg-paper' : ''}`}
        style={
          sheets
            ? ({ '--sheet-shadow': shadows(lights, 0.6) } as CSSProperties)
            : undefined
        }
      >
        {children}
      </div>
      {size && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[4]">
          <div
            className="absolute inset-0"
            style={{ background: curve(lights, size.spread ? 50 : 0) }}
          />
          {size.spread && (
            <span className={`${head} left-[7%] text-left`}>{book?.title}</span>
          )}
          <span className={`${head} right-[7%] text-right`}>{chapter}</span>
        </div>
      )}
    </div>
  );
}
