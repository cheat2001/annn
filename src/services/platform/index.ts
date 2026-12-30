import { Channel, convertFileSrc, invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  toPlatformError,
  type Annotation,
  type AnswerEnding,
  type AssistantRequest,
  type Conversation,
  type FoundTool,
  type NewProvider,
  type NewVersion,
  type Provider,
  type ReadingSession,
  type DictionaryEntry,
  type NewWord,
  type Word,
  type WordPatch,
  type HighlightColor,
  type ImportedNotes,
  type NewAnnotation,
  type AppInfo,
  type Book,
  type BookPatch,
  type Collection,
  type ImportEvent,
  type Preferences,
} from './types';

export * from './types';

async function call<T>(
  command: string,
  args?: Record<string, unknown> | Uint8Array,
  headers?: Record<string, string>,
): Promise<T> {
  try {
    return await invoke<T>(command, args, headers && { headers });
  } catch (error) {
    throw toPlatformError(error);
  }
}

export interface DropHandlers {
  onHover(hovering: boolean): void;
  onDrop(paths: string[]): void;
}

/**
 * Everything the interface needs from the device it runs on. This is the only
 * module that knows about Tauri, so mobile can be added without touching features.
 */
export const platform = {
  /** The window's own controls overlap the top-left corner of the page. */
  overlaysWindowControls: navigator.userAgent.includes('Mac'),

  getPreferences: () => call<Preferences>('get_preferences'),
  updatePreferences: (patch: Partial<Preferences>) =>
    call<Preferences>('update_preferences', { patch }),
  getSettings: () => call<Record<string, unknown>>('get_settings'),
  saveSetting: (key: string, value: unknown) =>
    call<void>('save_setting', { key, value }),
  getAppInfo: () => call<AppInfo>('get_app_info'),

  /** Asks GitHub, so only when the reader agreed or asked. */
  findUpdate: () => call<NewVersion | null>('find_update'),
  /** Ends with the new version starting in place of this one. */
  installUpdate(onProgress: (part: number) => void) {
    const channel = new Channel<number>(onProgress);
    return call<void>('install_update', { onProgress: channel });
  },

  chooseBooks: () => call<string[]>('choose_books'),
  importBooks(paths: string[], onEvent: (event: ImportEvent) => void) {
    const channel = new Channel<ImportEvent>(onEvent);
    return call<void>('import_books', { paths, onEvent: channel });
  },
  listBooks: () => call<Book[]>('list_books'),
  openBook: (id: number) => call<{ book: Book; changed: boolean }>('open_book', { id }),
  savePosition: (id: number, location: string, progress: number) =>
    call<void>('save_position', { id, location, progress }),
  updateBook: (id: number, patch: BookPatch) => call<Book>('update_book', { id, patch }),
  removeBook: (id: number) => call<void>('remove_book', { id }),
  locateBook: (id: number) => call<Book | null>('locate_book', { id }),
  chooseCover: (id: number) => call<Book | null>('choose_cover', { id }),
  savePdfDetails: (id: number, title: string, author: string, cover: Uint8Array) =>
    call<Book>('save_pdf_details', cover, {
      id: String(id),
      title: encodeURIComponent(title),
      author: encodeURIComponent(author),
    }),

  listAnnotations: (bookId?: number) =>
    call<Annotation[]>('list_annotations', { bookId: bookId ?? null }),
  addAnnotation: (bookId: number, annotation: NewAnnotation) =>
    call<Annotation>('add_annotation', { bookId, annotation }),
  updateAnnotation: (id: number, patch: { color?: HighlightColor; note?: string }) =>
    call<Annotation>('update_annotation', { id, ...patch }),
  settleAnnotation: (id: number, location: string | null) =>
    call<Annotation>('settle_annotation', { id, location }),
  removeAnnotation: (id: number) => call<void>('remove_annotation', { id }),

  lookUp: (text: string) => call<DictionaryEntry[]>('look_up', { text }),
  listWords: () => call<Word[]>('list_words'),
  findWord: (word: string) => call<Word | null>('find_word', { word }),
  addWord: (bookId: number, word: NewWord) => call<Word>('add_word', { bookId, word }),
  updateWord: (id: number, patch: WordPatch) => call<Word>('update_word', { id, patch }),
  removeWord: (id: number) => call<void>('remove_word', { id }),

  listSessions: () => call<ReadingSession[]>('list_sessions'),
  clearSessions: () => call<void>('clear_sessions'),

  listProviders: () => call<Provider[]>('list_providers'),
  /** A null `key` leaves the stored one as it is. */
  saveProvider: (id: number | null, provider: NewProvider, key: string | null) =>
    call<Provider>('save_provider', { id, provider, key }),
  removeProvider: (id: number) => call<void>('remove_provider', { id }),
  allowProvider: (id: number, allowed: boolean) =>
    call<void>('allow_provider', { id, allowed }),
  listModels: (id: number) => call<string[]>('list_models', { id }),
  findTools: () => call<FoundTool[]>('find_tools'),
  /** Asks for a program in the system's file dialog. Null when cancelled. */
  chooseProgram: () => call<string | null>('choose_program'),
  checkTool: (id: number) => call<FoundTool>('check_tool', { id }),
  async askAssistant(
    provider: number,
    question: number,
    request: AssistantRequest,
    onText: (text: string) => void,
  ) {
    // The text and the result travel separately, and the result can arrive first. A null
    // ends the text, so that the last words of an answer are never lost.
    let end = () => {};
    const ended = new Promise<void>((resolve) => (end = resolve));
    const channel = new Channel<string | null>((piece) =>
      piece === null ? end() : onText(piece),
    );
    const ending = await call<AnswerEnding>('ask_assistant', {
      provider,
      question,
      request,
      onText: channel,
    });
    await ended;
    return ending;
  },
  stopAnswer: (question: number) => call<void>('stop_answer', { question }),
  listConversations: (bookId: number) =>
    call<Conversation[]>('list_conversations', { bookId }),
  saveConversation: (
    id: number | null,
    bookId: number,
    title: string,
    turns: readonly unknown[],
  ) => call<number>('save_conversation', { id, bookId, title, turns }),
  removeConversation: (id: number) => call<void>('remove_conversation', { id }),
  clearConversations: () => call<void>('clear_conversations'),

  exportNotes: (format: 'markdown' | 'json' | 'words', name: string) =>
    call<boolean>('export_notes', { format, name }),
  importNotes: () => call<ImportedNotes | null>('import_notes'),
  createBackup: (name: string) => call<boolean>('create_backup', { name }),
  restoreBackup: () => call<boolean>('restore_backup'),
  checkData: () => call<string[]>('check_data'),

  startSession: (bookId: number, day: string) =>
    call<number>('start_session', { bookId, day }),
  extendSession: (id: number, seconds: number) =>
    call<void>('extend_session', { id, seconds }),
  openLink: (url: string) => call<void>('open_link', { url }),
  async toggleFullscreen() {
    const window = getCurrentWindow();
    const fullscreen = !(await window.isFullscreen());
    await window.setFullscreen(fullscreen);
    return fullscreen;
  },

  /** Resolves to whether the window filled the screen before. */
  async setFullscreen(fullscreen: boolean) {
    const window = getCurrentWindow();
    const before = await window.isFullscreen();
    if (before !== fullscreen) await window.setFullscreen(fullscreen);
    return before;
  },

  listCollections: () => call<Collection[]>('list_collections'),
  createCollection: (name: string) => call<Collection>('create_collection', { name }),
  renameCollection: (id: number, name: string) =>
    call<void>('rename_collection', { id, name }),
  removeCollection: (id: number) => call<void>('remove_collection', { id }),
  setCollectionMember: (id: number, bookId: number, member: boolean) =>
    call<void>('set_collection_member', { id, bookId, member }),

  bookUrl: (id: number) => convertFileSrc(`book/${id}`, 'annn'),
  coverUrl: (book: Pick<Book, 'id' | 'coverVersion'>) =>
    `${convertFileSrc(`cover/${book.id}`, 'annn')}?v=${book.coverVersion}`,

  /** Calls back when files are dragged over or dropped on the window. */
  onFileDrop(handlers: DropHandlers): () => void {
    const stops = [
      listen('tauri://drag-enter', () => handlers.onHover(true)),
      listen('tauri://drag-leave', () => handlers.onHover(false)),
      listen<{ paths: string[] }>('tauri://drag-drop', ({ payload }) => {
        handlers.onHover(false);
        if (payload.paths.length > 0) handlers.onDrop(payload.paths);
      }),
    ];
    return () => stops.forEach((stop) => void stop.then((unlisten) => unlisten()));
  },
};

export type Platform = typeof platform;
