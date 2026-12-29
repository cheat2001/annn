export type Theme = 'system' | 'light' | 'dark';

export interface Preferences {
  theme: Theme;
  welcomed: boolean;
  copyOnImport: boolean;
}

export interface AppInfo {
  version: string;
  dataDir: string;
}

export interface Book {
  id: number;
  path: string;
  /** ANNN's own copy, deleted along with the book. */
  managed: boolean;
  format: 'epub' | 'pdf';
  fileSize: number;
  title: string;
  author: string | null;
  publisher: string | null;
  published: string | null;
  description: string | null;
  language: string | null;
  favorite: boolean;
  /** False until a PDF's details and cover have been read. */
  inspected: boolean;
  addedAt: string;
  lastOpenedAt: string | null;
  location: string | null;
  progress: number;
  coverVersion: number | null;
  collections: number[];
  missing: boolean;
}

export type BookPatch = Partial<
  Record<
    'title' | 'author' | 'publisher' | 'published' | 'description' | 'language',
    string
  > & { favorite: boolean }
>;

export interface Collection {
  id: number;
  name: string;
}

export type ImportEvent =
  | { type: 'started'; total: number }
  | { type: 'reading'; name: string }
  | { type: 'finished'; outcome: 'added' | 'alreadyThere' }
  | { type: 'failed'; name: string; error: { kind: string; message: string } };

export type HighlightColor = 'amber' | 'green' | 'blue' | 'rose';

export interface NewAnnotation {
  kind: 'highlight' | 'bookmark';
  color: HighlightColor;
  location: string;
  text: string;
  before: string;
  after: string;
  chapter: string;
  progress: number;
  note: string;
}

export interface Annotation extends NewAnnotation {
  id: number;
  bookId: number;
  /** `unchecked` after the file changed; `lost` when its words could not be found. */
  state: 'ok' | 'unchecked' | 'lost';
  createdAt: string;
}

export interface DictionaryEntry {
  word: string;
  language: 'en' | 'km';
  romanization: string;
  ipa: string;
  groups: {
    part: string;
    senses: { definition: string; examples: string[]; synonyms: string[] }[];
  }[];
  /** Khmer words for an English one. */
  translations: { word: string; romanization: string }[];
}

export interface NewWord {
  word: string;
  definition: string;
  example: string;
  bookTitle: string;
  chapter: string;
  location: string;
}

export interface Word extends NewWord {
  id: number;
  /** Null once the book has left the library. */
  bookId: number | null;
  note: string;
  status: 'new' | 'learning' | 'known';
  /** The review schedule, as the review feature stores it. */
  card: string;
  due: string;
  createdAt: string;
}

export type WordPatch = Partial<
  Pick<Word, 'definition' | 'note' | 'status' | 'card' | 'due'>
>;

export interface ImportedNotes {
  added: number;
  skipped: number;
  missingBooks: string[];
}

const ERROR_KINDS = [
  'io',
  'fileMissing',
  'database',
  'databaseTooNew',
  'window',
  'notFound',
  'unsupportedFile',
  'damagedFile',
  'protectedFile',
  'differentFile',
  'badImage',
  'nameTaken',
  'blockedLink',
  'badBackup',
  'badNotesFile',
  'unknown',
] as const;

export type PlatformErrorKind = (typeof ERROR_KINDS)[number];

export class PlatformError extends Error {
  constructor(
    readonly kind: PlatformErrorKind,
    message: string,
  ) {
    super(message);
    this.name = 'PlatformError';
  }
}

export function toPlatformError(error: unknown): PlatformError {
  if (error instanceof PlatformError) return error;
  if (typeof error === 'object' && error !== null && 'kind' in error) {
    const { kind, message } = error as { kind: unknown; message?: unknown };
    const known = ERROR_KINDS.find((name) => name === kind);
    if (known) return new PlatformError(known, String(message));
  }
  return new PlatformError('unknown', String(error));
}
