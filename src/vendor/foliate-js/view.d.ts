// Types for the parts of foliate-js that ANNN uses.

export interface TocItem {
  label?: string;
  href?: string;
  subitems?: TocItem[] | null;
}

export interface BookSection {
  id: unknown;
  linear?: string;
  size: number;
  createDocument(): Promise<Document>;
}

export interface EpubBook {
  /** Announces each file and page of the book before it is used. */
  transformTarget: EventTarget;
  sections: BookSection[];
  toc?: TocItem[] | null;
  dir?: string;
  metadata?: { language?: string | string[] };
  rendition?: { layout?: string };
  resolveHref(href: string): { index: number } | null;
}

export interface Relocation {
  fraction?: number;
  cfi: string;
  range?: Range;
  tocItem?: TocItem | null;
  time?: { section: number; total: number };
  section?: { current: number; total: number };
}

export interface Renderer extends HTMLElement {
  setStyles?(styles: string | [string, string]): void;
  getContents(): { doc: Document; index: number; overlayer?: unknown }[];
  goTo(target: { index: number }): Promise<void>;
  scrollToAnchor?(anchor: Range): Promise<void>;
  destroy(): void;
}

export interface FoliateSearchHit {
  cfi: string;
  excerpt: { pre: string; match: string; post: string };
}

export class View extends HTMLElement {
  book: EpubBook;
  renderer: Renderer;
  isFixedLayout: boolean;
  history: EventTarget & { back(): void; readonly canGoBack: boolean };
  open(book: EpubBook | Blob): Promise<void>;
  close(): void;
  init(options: { lastLocation?: string | null; showTextStart?: boolean }): Promise<void>;
  goTo(target: string | number): Promise<{ index: number } | undefined>;
  goToFraction(fraction: number): Promise<void>;
  goLeft(): Promise<void>;
  goRight(): Promise<void>;
  prev(): Promise<void>;
  next(): Promise<void>;
  deselect(): void;
  getCFI(index: number, range?: Range): string;
  resolveCFI(cfi: string): { index: number; anchor(doc: Document): Range | Element | null };
  addAnnotation(annotation: { value: string; color?: string }): Promise<unknown>;
  deleteAnnotation(annotation: { value: string }): Promise<unknown>;
  search(options: {
    query: string;
    index?: number;
  }): AsyncGenerator<
    { progress: number } | { label: string; subitems: FoliateSearchHit[] } | 'done'
  >;
  clearSearch(): void;
}

export function makeBook(file: File): Promise<EpubBook>;
