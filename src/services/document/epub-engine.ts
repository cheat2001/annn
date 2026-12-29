import type { Settings, ReaderStyle } from '@/stores/settings';
import { platform, type Book } from '@/services/platform';
import { Overlayer } from '@/vendor/foliate-js/overlayer.js';
import {
  makeBook,
  View,
  type Relocation,
  type TocItem,
} from '@/vendor/foliate-js/view.js';
import { collapse, compare, isCFI } from '@/vendor/foliate-js/epubcfi.js';
import { BOOKMARK_TEXT, CONTEXT, findAnchor, sameText } from './anchors';
import { fontFaces, readerCss } from './reader-css';
import type {
  Anchor,
  Engine,
  EngineEvents,
  Mark,
  PageColors,
  Rect,
  Section,
  TocEntry,
} from './types';

function toEntries(items: TocItem[] | null | undefined): TocEntry[] {
  return (items ?? []).map(({ label, href, subitems }) => ({
    label: label?.trim() ?? '',
    target: href ?? '',
    children: toEntries(subitems),
  }));
}

/** All text nodes under `root`, with where each begins in their joined text. */
function textNodes(root: Node) {
  const walker = root.ownerDocument!.createTreeWalker(
    root,
    NodeFilter.SHOW_TEXT,
    (node) => (node.parentElement?.closest('script, style') ? 2 : 1),
  );
  const nodes: { node: Text; start: number }[] = [];
  let text = '';
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    nodes.push({ node, start: text.length });
    text += node.data;
  }
  return { nodes, text };
}

/** Where a point in the document falls in its joined text. */
function textOffset(root: Node, container: Node, offset: number): number {
  const range = root.ownerDocument!.createRange();
  range.selectNodeContents(root);
  range.setEnd(container, offset);
  const { nodes } = textNodes(root);
  const last = nodes.findLast(({ node }) => range.intersectsNode(node));
  if (!last) return 0;
  return last.start + (last.node === container ? offset : last.node.data.length);
}

export function rangeAt(root: Node, start: number, end: number): Range {
  const { nodes } = textNodes(root);
  const range = root.ownerDocument!.createRange();
  for (const { node, start: from } of nodes) {
    const to = from + node.data.length;
    if (start >= from && start <= to) range.setStart(node, start - from);
    if (end >= from && end <= to) {
      range.setEnd(node, end - from);
      break;
    }
  }
  return range;
}

const BLOCKS = 'p, div, li, h1, h2, h3, h4, h5, h6, td, th, dt, dd, blockquote, section';

/**
 * Up to `CONTEXT` characters before or after a point, with a line break between
 * paragraphs, which the document's own text would run together.
 */
function textBeside(node: Node, offset: number, direction: 1 | -1): string {
  const doc = node.ownerDocument!;
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  const edge = doc.createRange();
  edge.setStart(node, offset);
  let out = '';
  let block: Element | null = null;
  const take = (text: Text, part: string) => {
    const own = text.parentElement?.closest(BLOCKS) ?? null;
    const gap = out && own !== block ? '\n' : '';
    block = own;
    out = direction > 0 ? out + gap + part : part + gap + out;
  };
  if (node instanceof doc.defaultView!.Text) {
    walker.currentNode = node;
    const part = direction > 0 ? node.data.slice(offset) : node.data.slice(0, offset);
    take(node, part);
  } else {
    // The point is between elements: start from the text nearest to it.
    while (walker.nextNode() && edge.comparePoint(walker.currentNode, 0) < 0);
    if (direction > 0)
      take(walker.currentNode as Text, (walker.currentNode as Text).data);
  }
  while (
    out.length < CONTEXT &&
    (direction > 0 ? walker.nextNode() : walker.previousNode())
  )
    take(walker.currentNode as Text, (walker.currentNode as Text).data);
  return direction > 0 ? out.slice(0, CONTEXT) : out.slice(-CONTEXT);
}

function anchorFor(range: Range, location: string): Anchor {
  return {
    location,
    text: range.toString(),
    before: textBeside(range.startContainer, range.startOffset, -1),
    after: textBeside(range.endContainer, range.endOffset, 1),
  };
}

/** Chapter documents sit in a frame that scrolls, so add the frame's own position. */
function rectInWindow(range: Range): Rect {
  const frame = range.startContainer.ownerDocument?.defaultView?.frameElement;
  const offset = frame?.getBoundingClientRect() ?? { left: 0, top: 0 };
  const rects = [...range.getClientRects()].map((rect) => ({
    left: rect.left + offset.left,
    top: rect.top + offset.top,
    right: rect.right + offset.left,
    bottom: rect.bottom + offset.top,
  }));
  // A selection can continue on a page that is not showing.
  const visible = rects.filter(
    ({ left, right, top, bottom }) =>
      right > 0 && left < innerWidth && bottom > 0 && top < innerHeight,
  );
  const shown = visible.length > 0 ? visible : rects;
  return {
    left: Math.min(...shown.map((rect) => rect.left)),
    top: Math.min(...shown.map((rect) => rect.top)),
    right: Math.max(...shown.map((rect) => rect.right)),
    bottom: Math.max(...shown.map((rect) => rect.bottom)),
  };
}

export async function openEpub(
  book: Book,
  container: HTMLElement,
  events: EngineEvents,
): Promise<Engine> {
  const response = await fetch(platform.bookUrl(book.id));
  if (!response.ok) throw new Error(`Reading the book failed: ${response.status}`);
  const file = new File([await response.blob()], 'book.epub');
  const epub = await makeBook(file);
  const view = document.createElement('foliate-view') as View;
  view.style.cssText = 'display:block;width:100%;height:100%';
  container.append(view);
  await view.open(epub);
  return new EpubEngine(view, events);
}

export class EpubEngine implements Engine {
  readonly toc: TocEntry[];
  readonly sections: Section[];
  #view: View;
  #events: EngineEvents;
  #marks: Mark[] = [];
  #fonts = fontFaces(location.origin);
  #section = 0;
  #here: Relocation | null = null;

  constructor(view: View, events: EngineEvents) {
    this.#view = view;
    this.#events = events;
    this.toc = toEntries(view.book.toc);
    const titles = this.#sectionTitles();
    this.sections = view.book.sections.map((section, index) => ({
      title: titles[index] ?? '',
      target: view.getCFI(index),
      text: async () => {
        const doc = await section.createDocument();
        // Keep paragraphs apart; textContent alone would run them together.
        for (const block of doc.querySelectorAll(
          'p, div, li, h1, h2, h3, h4, h5, h6, br, tr',
        ))
          block.append('\n');
        return textNodes(doc.body ?? doc.documentElement)
          .text.replace(/[ \t]+/g, ' ')
          .replace(/\s*\n\s*/g, '\n')
          .trim();
      },
    }));

    view.addEventListener('relocate', (event) => {
      const { detail } = event as CustomEvent<Relocation>;
      this.#here = detail;
      this.#section = detail.section?.current ?? this.#section;
      events.onPlace({
        location: detail.cfi,
        progress: detail.fraction ?? 0,
        chapter: detail.tocItem?.label?.trim() ?? '',
        minutesLeft: detail.time?.section,
      });
    });
    view.addEventListener('load', (event) => {
      const { doc, index } = (event as CustomEvent<{ doc: Document; index: number }>)
        .detail;
      this.#watch(doc, index);
    });
    view.addEventListener('create-overlay', () => this.#drawMarks());
    view.addEventListener('draw-annotation', (event) => {
      const { draw, annotation } = (
        event as CustomEvent<{
          draw(kind: unknown, options: object): void;
          annotation: { color: string };
        }>
      ).detail;
      draw(Overlayer.highlight, { color: annotation.color });
    });
    view.addEventListener('show-annotation', (event) => {
      const { value, range } = (event as CustomEvent<{ value: string; range: Range }>)
        .detail;
      const mark = this.#marks.find((mark) => mark.location === value);
      if (mark) events.onMark(mark.id, rectInWindow(range));
    });
    view.addEventListener('external-link', (event) => {
      event.preventDefault();
      events.onExternalLink((event as CustomEvent<{ href_: string }>).detail.href_);
    });
  }

  /** A section without its own entry in the contents belongs to the one before it. */
  #sectionTitles(): string[] {
    const titles: string[] = [];
    const visit = (entries: TocEntry[]) => {
      for (const { label, target, children } of entries) {
        try {
          const index = target ? this.#view.book.resolveHref(target)?.index : undefined;
          if (index !== undefined && index >= 0) titles[index] ??= label;
        } catch {
          // A broken entry in the contents is not worth failing for.
        }
        visit(children);
      }
    };
    visit(this.toc);
    let last = '';
    return this.#view.book.sections.map((_, index) => (last = titles[index] ?? last));
  }

  #watch(doc: Document, index: number) {
    const { onActivity, onKey, onSelection, onTap } = this.#events;
    doc.addEventListener('keydown', onKey);
    const pointer = (event: PointerEvent) => {
      const frame = doc.defaultView?.frameElement?.getBoundingClientRect();
      onActivity(event.clientY + (frame?.top ?? 0));
    };
    doc.addEventListener('pointermove', pointer, { passive: true });
    doc.addEventListener('wheel', () => onActivity(), { passive: true });

    let selecting = false;
    let hadSelection = false;
    const report = () => {
      const selection = doc.getSelection();
      const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
      if (!range || range.collapsed || range.toString().trim() === '') {
        if (hadSelection) onSelection(null);
        hadSelection = false;
        return;
      }
      hadSelection = true;
      onSelection({
        anchor: anchorFor(range, this.#view.getCFI(index, range)),
        rect: rectInWindow(range),
      });
    };
    doc.addEventListener('pointerdown', () => {
      selecting = true;
      onActivity();
    });
    doc.addEventListener('pointerup', () => {
      selecting = false;
      // The browser updates the selection just after the pointer is released.
      setTimeout(report);
    });
    doc.addEventListener('selectionchange', () => !selecting && report());
    doc.addEventListener('click', (event) => {
      const onLink = (event.target as Element | null)?.closest?.('a[href]');
      if (!onLink && !hadSelection && doc.getSelection()?.isCollapsed !== false) onTap();
    });
  }

  currentSection = () => this.#section;

  async goTo(location: string) {
    await this.#view.goTo(location);
  }

  goToFraction = (fraction: number) => this.#view.goToFraction(fraction);
  next = () => void this.#view.next();
  previous = () => void this.#view.prev();
  back = () => this.#view.history.back();

  async start(location: string | null) {
    await this.#view.init({ lastLocation: location, showTextStart: true });
  }

  applyStyle(style: ReaderStyle, colors: PageColors, _pdf: Settings['pdf']) {
    const { renderer } = this.#view;
    const attributes = {
      flow: style.flow,
      gap: `${style.margin}%`,
      margin: '36px',
      'max-inline-size': `${style.width}px`,
      'max-column-count': String(style.columns),
    };
    for (const [name, value] of Object.entries(attributes)) {
      if (renderer.getAttribute(name) !== value) renderer.setAttribute(name, value);
    }
    renderer.setStyles?.([this.#fonts, readerCss(style, colors)]);
    const { style: css } = this.#view;
    css.setProperty('--overlayer-highlight-opacity', colors.dark ? '0.4' : '0.45');
    css.setProperty(
      '--overlayer-highlight-blend-mode',
      colors.dark ? 'normal' : 'multiply',
    );
  }

  async *search(query: string, signal: AbortSignal) {
    for await (const result of this.#view.search({ query })) {
      if (signal.aborted || result === 'done') return;
      if ('progress' in result) {
        yield result;
        continue;
      }
      for (const { cfi, excerpt } of result.subitems) {
        yield {
          location: cfi,
          before: excerpt.pre,
          match: excerpt.match,
          after: excerpt.post,
          chapter: result.label,
        };
      }
    }
  }

  // Every result in an open chapter is outlined already.
  showFound = (location: string) => this.goTo(location);
  clearSearch = () => this.#view.clearSearch();
  clearSelection = () => this.#view.deselect();

  async resolve(anchor: Anchor) {
    const { sections } = this.#view.book;
    let index = -1;
    try {
      const resolved = this.#view.resolveCFI(anchor.location);
      index = resolved.index;
      const doc = await sections[index]!.createDocument();
      const range = resolved.anchor(doc);
      if (range instanceof Range && sameText(range.toString(), anchor.text)) {
        return anchor.location;
      }
      const match = findAnchor(textNodes(doc.body).text, anchor);
      if (match)
        return this.#view.getCFI(index, rangeAt(doc.body, match.start, match.end));
    } catch {
      // The location no longer makes sense in this file. Look for the words instead.
    }
    const found: string[] = [];
    for (const [other, section] of sections.entries()) {
      if (other === index) continue;
      const doc = await section.createDocument();
      if (!doc.body) continue;
      const match = findAnchor(textNodes(doc.body).text, anchor);
      if (match) {
        found.push(this.#view.getCFI(other, rangeAt(doc.body, match.start, match.end)));
      }
    }
    return found.length === 1 ? found[0]! : null;
  }

  async anchorHere() {
    const { cfi, range } = this.#here ?? {};
    if (!cfi || !range) return null;
    const anchor = anchorFor(range, cfi);
    // A page of words is more than a bookmark needs; its beginning identifies it.
    const text = anchor.text.trimStart().slice(0, BOOKMARK_TEXT);
    if (text.trim() === '') return { location: cfi, text: '', before: '', after: '' };
    const { body } = range.startContainer.ownerDocument!;
    const skipped = anchor.text.length - anchor.text.trimStart().length;
    const start = textOffset(body, range.startContainer, range.startOffset) + skipped;
    const words = rangeAt(body, start, start + text.length);
    return anchorFor(words, this.#view.getCFI(this.#section, words));
  }

  shows(location: string) {
    const cfi = this.#here?.cfi;
    if (!cfi || !isCFI.test(location)) return false;
    const at = collapse(location);
    return compare(collapse(cfi), at) <= 0 && compare(at, collapse(cfi, true)) < 0;
  }

  showMarks(marks: Mark[]) {
    const kept = new Set(marks.map((mark) => mark.location));
    for (const { location } of this.#marks) {
      if (!kept.has(location)) void this.#view.deleteAnnotation({ value: location });
    }
    this.#marks = marks;
    this.#drawMarks();
  }

  #drawMarks() {
    for (const { location, color } of this.#marks) {
      // Does nothing for chapters that are not loaded.
      this.#view.addAnnotation({ value: location, color }).catch(() => {});
    }
  }

  destroy() {
    this.#view.close();
    this.#view.remove();
  }
}
