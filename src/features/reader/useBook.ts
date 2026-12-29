import { useEffect, useRef, useState, type RefObject } from 'react';
import type { Engine, EngineEvents, Place } from '@/services/document/types';
import { useNavigation } from '@/stores/navigation';
import {
  platform,
  toPlatformError,
  type Book,
  type PlatformError,
} from '@/services/platform';

export interface OpenBook {
  book: Book | null;
  engine: Engine | null;
  place: Place | null;
  changed: boolean;
  error: PlatformError | null;
}

const CLOSED: OpenBook = {
  book: null,
  engine: null,
  place: null,
  changed: false,
  error: null,
};

/** Opens a book in `host`, keeps the reader's place saved, and closes it afterwards. */
export function useBook(
  bookId: number,
  host: RefObject<HTMLElement | null>,
  events: Omit<EngineEvents, 'onPlace'>,
  /** Styles the engine before the first page shows, so it never appears unstyled. */
  prepare: (engine: Engine) => void,
  askPassword: (wrong: boolean) => Promise<string | null>,
): OpenBook {
  const [state, setState] = useState(CLOSED);
  const latest = useRef({ events, prepare, askPassword });
  latest.current = { events, prepare, askPassword };

  useEffect(() => {
    const container = host.current;
    if (!container) return;
    let closed = false;
    let engine: Engine | null = null;
    let place: Place | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const save = () => {
      clearTimeout(timer);
      timer = undefined;
      if (place) {
        // The next page turn tries again, so a single failure needs no message.
        platform
          .savePosition(bookId, place.location, place.progress)
          .catch((error) => console.error(error));
      }
    };
    const handlers: EngineEvents = {
      onPlace: (next) => {
        if (closed) return;
        place = next;
        setState((old) => ({ ...old, place: next }));
        timer ??= setTimeout(save, 800);
      },
      onSelection: (selection) => latest.current.events.onSelection(selection),
      onMark: (id, rect) => latest.current.events.onMark(id, rect),
      onTap: () => latest.current.events.onTap(),
      onKey: (event) => latest.current.events.onKey(event),
      onActivity: (y) => latest.current.events.onActivity(y),
      onExternalLink: (url) => latest.current.events.onExternalLink(url),
      onPinch: (pinch) => latest.current.events.onPinch(pinch),
    };

    const open = async () => {
      try {
        const { book, changed } = await platform.openBook(bookId);
        if (closed) return;
        setState((old) => ({ ...old, book, changed }));
        if (book.format === 'epub') {
          const { openEpub } = await import('@/services/document/epub-engine');
          engine = await openEpub(book, container, handlers);
        } else {
          const { openPdfEngine } = await import('@/services/document/pdf-engine');
          engine = await openPdfEngine(book, container, handlers, (wrong) =>
            latest.current.askPassword(wrong),
          );
        }
        if (closed) return engine.destroy();
        latest.current.prepare(engine);
        await engine.start(
          useNavigation.getState().location ?? book.location,
          book.progress,
        );
        if (!closed) setState((old) => ({ ...old, engine }));
      } catch (error) {
        console.error(error);
        if (!closed) setState((old) => ({ ...old, error: toPlatformError(error) }));
      }
    };
    void open();
    addEventListener('pagehide', save);

    return () => {
      closed = true;
      if (timer) save();
      removeEventListener('pagehide', save);
      engine?.destroy();
      container.replaceChildren();
      setState(CLOSED);
    };
  }, [bookId, host]);

  return state;
}
