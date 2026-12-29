import { create } from 'zustand';
import {
  platform,
  toPlatformError,
  type Book,
  type Collection,
  type PlatformError,
} from '@/services/platform';
import { inspectPdf } from '@/services/document/inspect-pdf';
import { notify } from './notices';

export interface ImportProgress {
  total: number;
  done: number;
  added: number;
  alreadyThere: number;
  current: string;
  failures: { name: string; error: PlatformError }[];
  running: boolean;
}

interface LibraryState {
  books: Book[] | null;
  collections: Collection[];
  importing: ImportProgress | null;
  load(): Promise<void>;
  replace(book: Book): void;
  chooseAndImport(): Promise<void>;
  importPaths(paths: string[]): Promise<void>;
  dismissImport(): void;
}

/** Reads the details and cover of PDFs that have not been looked at yet, one at a time. */
let inspecting = false;
async function inspectNewPdfs() {
  if (inspecting) return;
  inspecting = true;
  try {
    for (;;) {
      const book = useLibrary
        .getState()
        .books?.find((book) => !book.inspected && !book.missing);
      if (!book) return;
      useLibrary.getState().replace(await inspectPdf(book));
    }
  } catch (error) {
    notify.error(error);
  } finally {
    inspecting = false;
  }
}

export const useLibrary = create<LibraryState>()((set, get) => ({
  books: null,
  collections: [],
  importing: null,

  async load() {
    try {
      const [books, collections] = await Promise.all([
        platform.listBooks(),
        platform.listCollections(),
      ]);
      set({ books, collections });
      void inspectNewPdfs();
    } catch (error) {
      notify.error(error);
    }
  },

  replace: (book) =>
    set((state) => ({
      books: state.books?.map((old) => (old.id === book.id ? book : old)),
    })),

  async chooseAndImport() {
    try {
      const paths = await platform.chooseBooks();
      if (paths.length > 0) await get().importPaths(paths);
    } catch (error) {
      notify.error(error);
    }
  },

  async importPaths(paths) {
    if (get().importing?.running) return;
    const progress: ImportProgress = {
      total: paths.length,
      done: 0,
      added: 0,
      alreadyThere: 0,
      current: '',
      failures: [],
      running: true,
    };
    const show = () => set({ importing: { ...progress } });
    show();
    try {
      await platform.importBooks(paths, (event) => {
        if (event.type === 'started') progress.total = event.total;
        if (event.type === 'reading') progress.current = event.name;
        if (event.type === 'finished') {
          progress.done++;
          progress[event.outcome]++;
        }
        if (event.type === 'failed') {
          progress.done++;
          progress.failures.push({
            name: event.name,
            error: toPlatformError(event.error),
          });
        }
        show();
      });
    } catch (error) {
      notify.error(error);
    }
    progress.running = false;
    show();
    await get().load();
  },

  dismissImport: () => set({ importing: null }),
}));
