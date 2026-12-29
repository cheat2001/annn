import type { TextContent } from 'pdfjs-dist/types/src/display/api';

export interface PageText {
  text: string;
  /** Where each text item begins in `text`. */
  starts: number[];
  lengths: number[];
}

/** Joins a page's text items, putting back the space that a line break stands for. */
export function joinItems(content: Pick<TextContent, 'items'>): PageText {
  let text = '';
  const starts: number[] = [];
  const lengths: number[] = [];
  for (const item of content.items) {
    if (!('str' in item)) continue;
    starts.push(text.length);
    lengths.push(item.str.length);
    text += item.str;
    if (item.hasEOL && !/\s$/.test(text)) text += ' ';
  }
  return { text, starts, lengths };
}

export interface PdfRange {
  /** Pages count from 1. Offsets are into each page's joined text. */
  startPage: number;
  start: number;
  endPage: number;
  end: number;
}

/** `pdf:12@0.3500` is a place on a page. `pdf:12:40-12:95` is a passage. */
export const placeLocation = (page: number, offset: number) =>
  `pdf:${page}@${Math.min(Math.max(offset, 0), 1).toFixed(4)}`;

export const rangeLocation = ({ startPage, start, endPage, end }: PdfRange) =>
  `pdf:${startPage}:${start}-${endPage}:${end}`;

export function parseRange(location: string): PdfRange | null {
  const match = /^pdf:(\d+):(\d+)-(\d+):(\d+)$/.exec(location);
  if (!match) return null;
  const [startPage, start, endPage, end] = match.slice(1).map(Number) as [
    number,
    number,
    number,
    number,
  ];
  return { startPage, start, endPage, end };
}

export function parsePlace(location: string): { page: number; offset: number } | null {
  const match = /^pdf:(\d+)(?:@([\d.]+))?/.exec(location);
  return match ? { page: Number(match[1]), offset: Number(match[2] ?? 0) } : null;
}

/** Finds every occurrence, ignoring capitals and how white space is broken up. */
export function* findAll(text: string, query: string): Generator<[number, number]> {
  const words = query.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return;
  const pattern = words
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('\\s+');
  for (const match of text.matchAll(new RegExp(pattern, 'giu'))) {
    yield [match.index, match.index + match[0].length];
  }
}
