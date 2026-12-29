import type { ReaderStyle, Zoom } from '@/stores/settings';
import type { Pinch } from './pinch';

export interface TocEntry {
  label: string;
  /** Pass to `goTo`. Empty when the entry leads nowhere. */
  target: string;
  children: TocEntry[];
}

/** Where the reader is now. */
export interface Place {
  location: string;
  /** From 0 to 1. */
  progress: number;
  chapter: string;
  /** Printed pages, for documents that have them. */
  page?: { current: number; total: number };
  /** Estimated minutes left in the chapter, when it can be known. */
  minutesLeft?: number;
}

/**
 * A piece of text that can be found again. The words around it are kept so the
 * place can be checked, and searched for if the document has changed.
 */
export interface Anchor {
  location: string;
  text: string;
  before: string;
  after: string;
}

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface TextSelection {
  anchor: Anchor;
  /** Relative to the window. */
  rect: Rect;
}

export interface Mark {
  id: number;
  location: string;
  color: string;
}

export interface SearchHit {
  location: string;
  before: string;
  match: string;
  after: string;
  chapter: string;
}

export interface PageColors {
  background: string;
  ink: string;
  dark: boolean;
}

export interface EngineEvents {
  onPlace(place: Place): void;
  /** Null when the selection is cleared. */
  onSelection(selection: TextSelection | null): void;
  onMark(id: number, rect: Rect): void;
  /** A click on the page that was not on a link, a mark or a selection. */
  onTap(): void;
  onKey(event: KeyboardEvent): void;
  /** Any sign of the reader, with the pointer's height in the window if it moved. */
  onActivity(y?: number): void;
  onExternalLink(url: string): void;
  /** Two fingers on a trackpad. The position is in the window. */
  onPinch(pinch: Pinch): void;
}

export interface Section {
  title: string;
  /** Loads the section's plain text. */
  text(): Promise<string>;
  target: string;
}

/** A sentence to be read aloud. */
export interface Sentence {
  text: string;
  /** As the book says, or empty. */
  lang: string;
  /** Sentences of one paragraph share a number. */
  paragraph: number;
}

/** What the reader needs from any kind of document. */
export interface Engine {
  readonly toc: TocEntry[];
  /** Chapters of an EPUB, or pages of a PDF. */
  readonly sections: Section[];
  /** The index in `sections` of what is on screen. */
  currentSection(): number;
  /**
   * Shows the first page. Call after the first `applyStyle`. A book's file can change, so
   * `progress` says about where to open when the location is no longer in it.
   */
  start(location: string | null, progress: number): Promise<void>;
  goTo(location: string): Promise<void>;
  goToFraction(fraction: number): Promise<void>;
  next(): void;
  previous(): void;
  back(): void;
  applyStyle(style: ReaderStyle, colors: PageColors, zoom: Zoom): void;
  search(
    query: string,
    signal: AbortSignal,
  ): AsyncGenerator<SearchHit | { progress: number }>;
  /** Goes to a search result and marks it. */
  showFound(location: string): Promise<void>;
  clearSearch(): void;
  clearSelection(): void;
  /**
   * Where an anchor is now: its own location if the text still matches, a new one if
   * the text moved, or null if it cannot be found with confidence.
   */
  resolve(anchor: Anchor): Promise<string | null>;
  showMarks(marks: Mark[]): void;
  /** The text at the top of what is on screen, for a bookmark. */
  anchorHere(): Promise<Anchor | null>;
  /** Whether a location is on screen now. */
  shows(location: string): boolean;
  /** Opens a section, if it is not open, and splits it for reading aloud. */
  sentences(section: number): Promise<Sentence[]>;
  /** The sentence at a location, or the first one on screen. */
  speakFrom(location?: string): Promise<{ section: number; index: number }>;
  /** Marks what is being said and keeps it on screen. Null clears it. */
  showSpoken(
    spoken: { section: number; index: number; word?: [number, number] } | null,
  ): Promise<void>;
  /** How large pages are drawn now. Only for documents that zoom. */
  readonly scale?: number;
  /** Keeps this point of the window still the next time the zoom changes. */
  holdStill?(x: number, y: number): void;
  /** Draws a small picture of a page. Only for documents with pages. */
  thumbnail?(page: number, width: number): Promise<HTMLCanvasElement>;
  destroy(): void;
}
