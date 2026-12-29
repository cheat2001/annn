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

export interface ReadingSession {
  id: number;
  /** Null once the book has been removed. */
  bookId: number | null;
  title: string;
  /** The reader's own calendar day, as YYYY-MM-DD. */
  day: string;
  startedAt: string;
  seconds: number;
}

export type ProviderKind = 'anthropic' | 'openai' | 'compatible' | 'ollama' | 'tool';

export type ToolName = 'claude' | 'codex' | 'gemini' | 'aider' | 'custom';

export interface FoundTool {
  tool: ToolName;
  path: string;
  version: string;
}

export interface ProviderSettings {
  baseUrl: string;
  model: string;
  effort: string;
  temperature: number | null;
  /** About how much the model can read at once. Null for a sensible default. */
  contextTokens: number | null;
  /** Learned from Ollama when a model runs somewhere else. */
  remoteHost: string;
  /** The rest is only for command-line tools. */
  tool: ToolName | null;
  /** Empty to look for the program. */
  path: string;
  args: string[];
  minutes: number | null;
}

export interface NewProvider {
  kind: ProviderKind;
  name: string;
  settings: ProviderSettings;
}

export interface Provider extends NewProvider {
  id: number;
  /** The key itself never comes back to the interface. */
  hasKey: boolean;
  /** Text stays on this computer. */
  local: boolean;
  /** Where text goes otherwise. */
  destination: string;
  /** The reader agreed to send text there. */
  allowed: boolean;
}

export interface AssistantTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface AssistantRequest {
  instructions: string;
  /** Text from the book. */
  context: string;
  turns: AssistantTurn[];
}

export type AnswerEnding = 'complete' | 'length' | 'refused' | 'stopped';

export interface Conversation {
  id: number;
  title: string;
  /** Written and read by the assistant feature. */
  turns: unknown;
  updatedAt: string;
}

export interface ImportedNotes {
  added: number;
  skipped: number;
  missingBooks: string[];
}

/** A newer ANNN than this one. */
export interface NewVersion {
  version: string;
  /** What changed, as plain text. */
  notes: string;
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
  'keyStore',
  'aiAddress',
  'aiBusy',
  'aiFailed',
  'aiKey',
  'aiLimit',
  'aiModel',
  'aiNotAllowed',
  'aiOffline',
  'aiTimeout',
  'aiTooLong',
  'toolFailed',
  'toolMissing',
  'blockedLink',
  'badBackup',
  'badNotesFile',
  'updateOffline',
  'updateRefused',
  'updateNotPossible',
  'updateFailed',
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
