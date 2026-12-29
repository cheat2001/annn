import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import type { Book } from '@/services/platform';
import type { ReaderStyle, Zoom } from '@/stores/settings';
import { BOOKMARK_TEXT, CONTEXT, findAnchor, sameText } from './anchors';
import './pdf.css';
import {
  findAll,
  joinItems,
  parsePlace,
  parseRange,
  placeLocation,
  rangeLocation,
  type PageText,
  type PdfRange,
} from './pdf-text';
import { openPdf, pdfjs } from './pdfjs';
import { watchPinch } from './pinch';
import { sentencesIn } from './sentences';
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

const GAP = 20;
const PADDING = 28;
/** WebKit refuses canvases much larger than this. */
const MAX_CANVAS_PIXELS = 16_000_000;
/** Pages kept drawn before and after the ones on screen. */
const NEARBY = 1;
const TEXT_CACHE = 40;

interface Size {
  width: number;
  height: number;
}

/** A page that is on screen or about to be. */
class PageView {
  readonly element = document.createElement('div');
  readonly #canvas = document.createElement('canvas');
  readonly #marks = document.createElement('div');
  readonly #textBox = document.createElement('div');
  readonly #links = document.createElement('div');
  #page: PDFPageProxy | null = null;
  #cancel: (() => void) | null = null;
  #layer: InstanceType<typeof pdfjs.TextLayer> | null = null;
  #scale = 0;
  #gone = false;
  text: PageText | null = null;

  constructor(
    readonly number: number,
    private readonly engine: PdfEngine,
  ) {
    this.element.className = 'pdf-page';
    this.element.dataset.page = String(number);
    this.#marks.className = 'pdf-marks';
    this.#textBox.className = 'textLayer';
    this.#links.className = 'pdf-links';
    this.element.append(this.#canvas, this.#marks, this.#textBox, this.#links);
  }

  async draw(scale: number) {
    if (this.#scale === scale) return;
    this.#scale = scale;
    this.#cancel?.();
    try {
      this.#page ??= await this.engine.pdf.getPage(this.number);
      if (this.#gone || this.#scale !== scale) return;
      const natural = this.#page.getViewport({ scale: 1 });
      this.engine.learnSize(this.number, natural);
      const viewport = this.#page.getViewport({ scale });
      const density = Math.min(
        devicePixelRatio,
        Math.sqrt(MAX_CANVAS_PIXELS / (viewport.width * viewport.height)),
      );
      // Draw away from the page, so the old picture stays until the new one is ready.
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width * density);
      canvas.height = Math.floor(viewport.height * density);
      const task = this.#page.render({
        canvas,
        viewport,
        transform: [density, 0, 0, density, 0, 0],
      });
      this.#cancel = () => task.cancel();
      const [content] = await Promise.all([this.#page.getTextContent(), task.promise]);
      this.#cancel = null;
      if (this.#gone || this.#scale !== scale) return;
      this.#canvas.width = canvas.width;
      this.#canvas.height = canvas.height;
      this.#canvas.getContext('2d')!.drawImage(canvas, 0, 0);
      canvas.width = 0;

      this.element.style.setProperty('--total-scale-factor', String(scale));
      if (this.#layer) {
        this.#layer.update({ viewport });
      } else {
        this.#layer = new pdfjs.TextLayer({
          textContentSource: content,
          container: this.#textBox,
          viewport,
        } as ConstructorParameters<typeof pdfjs.TextLayer>[0]);
        await this.#layer.render();
        if (this.#gone) return;
        this.text = joinItems(content);
        await this.#drawLinks();
      }
      this.engine.onDrawn(this);
    } catch (error) {
      if ((error as Error).name !== 'RenderingCancelledException' && !this.#gone) {
        this.element.dataset.failed = '';
        console.error(error);
      }
    }
  }

  async #drawLinks() {
    const viewport = this.#page!.getViewport({ scale: 1 });
    for (const note of await this.#page!.getAnnotations()) {
      if (note.subtype !== 'Link' || !(note.url || note.dest)) continue;
      const [left, bottom, right, top] = note.rect as [number, number, number, number];
      const [x1, y1] = viewport.convertToViewportPoint(left, bottom) as [number, number];
      const [x2, y2] = viewport.convertToViewportPoint(right, top) as [number, number];
      const link = document.createElement('a');
      link.href = '#';
      link.setAttribute('aria-label', note.url ?? 'Go to linked page');
      link.style.cssText = [
        `left:${(Math.min(x1, x2) / viewport.width) * 100}%`,
        `top:${(Math.min(y1, y2) / viewport.height) * 100}%`,
        `width:${(Math.abs(x2 - x1) / viewport.width) * 100}%`,
        `height:${(Math.abs(y2 - y1) / viewport.height) * 100}%`,
      ].join(';');
      link.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.engine.follow(note.url, note.dest);
      });
      this.#links.append(link);
    }
  }

  /** The offset in the page's text of a point in the text layer. */
  offsetAt(node: Node, offset: number): number | null {
    const divs = this.#layer?.textDivs;
    if (!divs || !this.text) return null;
    const index = divs.findIndex((div) => div.contains(node));
    if (index === -1) return null;
    return this.text.starts[index]! + (node.nodeType === Node.TEXT_NODE ? offset : 0);
  }

  /** The part of a selection on this page, as offsets into its text. */
  selected(range: Range): [number, number] | null {
    const divs = this.#layer?.textDivs;
    if (!divs || !this.text) return null;
    const inside = divs.flatMap((div, index) =>
      div.textContent && range.intersectsNode(div) ? [index] : [],
    );
    if (inside.length === 0) return null;
    const last = inside.at(-1)!;
    const start =
      this.offsetAt(range.startContainer, range.startOffset) ??
      this.text.starts[inside[0]!]!;
    const end =
      range.endContainer.nodeType === Node.TEXT_NODE
        ? this.offsetAt(range.endContainer, range.endOffset)
        : null;
    return [start, end ?? this.text.starts[last]! + this.text.lengths[last]!];
  }

  /** Boxes around a stretch of text, as fractions of the page. */
  boxes(start: number, end: number): Rect[] {
    const divs = this.#layer?.textDivs;
    if (!divs || !this.text) return [];
    const page = this.element.getBoundingClientRect();
    const boxes: Rect[] = [];
    for (const [index, div] of divs.entries()) {
      const from = this.text.starts[index]!;
      const to = from + this.text.lengths[index]!;
      const node = div.firstChild;
      if (to <= start || from >= end || !node) continue;
      const range = document.createRange();
      range.setStart(node, Math.max(start - from, 0));
      range.setEnd(node, Math.min(end, to) - from);
      const rect = range.getBoundingClientRect();
      boxes.push({
        left: (rect.left - page.left) / page.width,
        right: (rect.right - page.left) / page.width,
        top: (rect.top - page.top) / page.height,
        bottom: (rect.bottom - page.top) / page.height,
      });
    }
    return boxes;
  }

  showMarks(marks: { id: number; color: string; start: number; end: number }[]) {
    this.#marks.replaceChildren(
      ...marks.flatMap(({ id, color, start, end }) =>
        this.boxes(start, end).map((box) => {
          const element = document.createElement('div');
          element.dataset.mark = String(id);
          element.style.cssText = [
            `left:${box.left * 100}%`,
            `top:${box.top * 100}%`,
            `width:${(box.right - box.left) * 100}%`,
            `height:${(box.bottom - box.top) * 100}%`,
            `background:${color}`,
          ].join(';');
          return element;
        }),
      ),
    );
  }

  markAt(x: number, y: number): { id: number; rect: Rect } | null {
    for (const element of this.#marks.children) {
      const rect = element.getBoundingClientRect();
      if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) {
        return { id: Number((element as HTMLElement).dataset.mark), rect };
      }
    }
    return null;
  }

  destroy() {
    this.#gone = true;
    this.#cancel?.();
    this.#layer?.cancel();
    // Shrinking a canvas frees its memory at once instead of at the next collection.
    this.#canvas.width = 0;
    this.#canvas.height = 0;
    this.#page?.cleanup();
    this.element.remove();
  }
}

export async function openPdfEngine(
  book: Book,
  container: HTMLElement,
  events: EngineEvents,
  askPassword: (wrong: boolean) => Promise<string | null>,
): Promise<Engine> {
  const task = openPdf(book);
  task.onPassword = (answer: (password: string) => void, reason: number) => {
    void askPassword(reason === pdfjs.PasswordResponses.INCORRECT_PASSWORD).then(
      (password) => (password === null ? task.destroy() : answer(password)),
    );
  };
  const pdf = await task.promise;
  const first = (await pdf.getPage(1)).getViewport({ scale: 1 });
  const engine = new PdfEngine(pdf, first, container, events);
  await engine.loadToc();
  return engine;
}

interface Held {
  x: number;
  y: number;
  page: number;
  across: number;
  down: number;
}

export class PdfEngine implements Engine {
  toc: TocEntry[] = [];
  readonly sections: Section[];
  readonly #scroller = document.createElement('div');
  readonly #canvas = document.createElement('div');
  readonly #views = new Map<number, PageView>();
  readonly #texts = new Map<number, Promise<PageText>>();
  readonly #resize: ResizeObserver;
  readonly #stop = new AbortController();
  #sizes: Size[];
  #tops: number[] = [];
  #scale = 1;
  #zoom: Zoom = 'width';
  /** A point of the window that the next zoom must not move. */
  #still: { x: number; y: number } | null = null;
  /** A point that is still on its way back to where it was. */
  #returning: { held: Held; both: boolean; frame: number } | null = null;
  #marks: Mark[] = [];
  #found: PdfRange | null = null;
  /** A passage to bring into view once its page has been drawn. */
  #reveal: PdfRange | null = null;
  #spoken: {
    page: number;
    start: number;
    end: number;
    word?: readonly [number, number];
  } | null = null;
  #current = 1;
  #chapters: { page: number; label: string }[] = [];
  #history: string[] = [];
  #frame = 0;
  #hadSelection = false;

  constructor(
    readonly pdf: PDFDocumentProxy,
    first: Size,
    container: HTMLElement,
    private readonly events: EngineEvents,
  ) {
    this.#sizes = Array.from({ length: pdf.numPages }, () => first);
    const chapterOf = (page: number) => this.#chapterOf(page);
    this.sections = this.#sizes.map((_, index) => ({
      // Learned a moment after opening.
      get title() {
        return chapterOf(index + 1);
      },
      target: placeLocation(index + 1, 0),
      text: async () => (await this.#text(index + 1)).text,
    }));
    this.#scroller.className = 'pdf-scroller';
    this.#scroller.tabIndex = -1;
    this.#canvas.className = 'pdf-canvas';
    this.#scroller.append(this.#canvas);
    container.append(this.#scroller);
    this.#resize = new ResizeObserver(() => this.#layout());
    this.#listen();
  }

  #listen() {
    const { signal } = this.#stop;
    const on = this.#scroller.addEventListener.bind(this.#scroller);
    on('scroll', () => this.#schedule(), { signal, passive: true });
    on('pointermove', (event) => this.events.onActivity(event.clientY), {
      signal,
      passive: true,
    });
    on(
      'wheel',
      () => {
        // The reader's own scrolling comes first.
        this.#settled();
        this.events.onActivity();
      },
      { signal, passive: true },
    );
    watchPinch(
      this.#scroller,
      (pinch) => {
        this.events.onActivity();
        this.events.onPinch(pinch);
      },
      signal,
    );
    let selecting = false;
    on('pointerdown', () => (selecting = true), { signal });
    document.addEventListener(
      'pointerup',
      () => {
        selecting = false;
        setTimeout(() => !signal.aborted && this.#reportSelection());
      },
      { signal },
    );
    document.addEventListener(
      'selectionchange',
      () => !selecting && this.#reportSelection(),
      { signal },
    );
    on(
      'click',
      ({ clientX, clientY }) => {
        if (this.#hadSelection) return;
        for (const view of this.#views.values()) {
          const hit = view.markAt(clientX, clientY);
          if (hit) return this.events.onMark(hit.id, hit.rect);
        }
        this.events.onTap();
      },
      { signal },
    );
  }

  #reportSelection() {
    const selection = document.getSelection();
    const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
    if (
      !range ||
      range.collapsed ||
      !this.#scroller.contains(range.commonAncestorContainer)
    ) {
      if (this.#hadSelection) this.events.onSelection(null);
      this.#hadSelection = false;
      return;
    }
    const parts = [...this.#views.values()]
      .sort((a, b) => a.number - b.number)
      .flatMap((view) => {
        const part = view.selected(range);
        return part && part[1] > part[0] ? [{ view, start: part[0], end: part[1] }] : [];
      });
    const [first, last] = [parts[0], parts.at(-1)];
    if (!first || !last) return;
    const text = parts
      .map(({ view, start, end }) => view.text!.text.slice(start, end))
      .join(' ');
    if (text.trim() === '') return;
    this.#hadSelection = true;
    this.events.onSelection({
      anchor: {
        location: rangeLocation({
          startPage: first.view.number,
          start: first.start,
          endPage: last.view.number,
          end: last.end,
        }),
        text,
        before: first.view.text!.text.slice(
          Math.max(0, first.start - CONTEXT),
          first.start,
        ),
        after: last.view.text!.text.slice(last.end, last.end + CONTEXT),
      },
      rect: range.getBoundingClientRect(),
    });
  }

  async loadToc() {
    type Outline = Awaited<ReturnType<PDFDocumentProxy['getOutline']>>;
    const convert = (items: Outline | undefined): TocEntry[] =>
      (items ?? []).map(({ title, dest, items }) => ({
        label: title.trim(),
        target: dest ? `dest:${JSON.stringify(dest)}` : '',
        children: convert(items),
      }));
    this.toc = convert(await this.pdf.getOutline().catch(() => undefined));
    void this.#findChapterPages();
  }

  /** Learns which page each top-level chapter starts on, without holding up opening. */
  async #findChapterPages() {
    const chapters: { page: number; label: string }[] = [];
    for (const { label, target } of this.toc.slice(0, 400)) {
      if (this.#stop.signal.aborted) return;
      const place = await this.#destination(target).catch(() => null);
      if (place) chapters.push({ page: place.page, label });
    }
    this.#chapters = chapters.sort((a, b) => a.page - b.page);
    this.#report();
  }

  #chapterOf(page: number): string {
    return this.#chapters.findLast((chapter) => chapter.page <= page)?.label ?? '';
  }

  #text(page: number): Promise<PageText> {
    let text = this.#texts.get(page);
    if (!text) {
      text = this.pdf
        .getPage(page)
        .then((proxy) => proxy.getTextContent())
        .then(joinItems);
      this.#texts.set(page, text);
      const [oldest] = this.#texts.keys();
      if (this.#texts.size > TEXT_CACHE && oldest !== undefined)
        this.#texts.delete(oldest);
    }
    return text;
  }

  // Layout

  /** The first page is a guess for all of them. Correct it as pages load. */
  learnSize(page: number, { width, height }: Size) {
    const known = this.#sizes[page - 1]!;
    if (Math.abs(known.width - width) < 0.5 && Math.abs(known.height - height) < 0.5)
      return;
    this.#sizes[page - 1] = { width, height };
    this.#layout();
  }

  #layout() {
    const { clientWidth, clientHeight } = this.#scroller;
    if (clientWidth === 0) return;
    const place = this.#tops.length > 0 ? this.#place() : null;
    const both = this.#still !== null || (this.#returning?.both ?? false);
    const held =
      (!this.#still && this.#returning?.held) ||
      (place && this.#held(this.#still?.x ?? clientWidth / 2, this.#still?.y ?? 0));
    const { width, height } = this.#sizes[this.#current - 1]!;
    const fitWidth = (clientWidth - PADDING * 2) / width;
    const fitPage = Math.min(fitWidth, (clientHeight - GAP * 2) / height);
    const scale =
      this.#zoom === 'width' ? fitWidth : this.#zoom === 'page' ? fitPage : this.#zoom;
    this.#scale = Math.max(0.1, scale);

    let top = GAP;
    this.#tops = this.#sizes.map((size) => {
      const at = top;
      top += size.height * this.#scale + GAP;
      return at;
    });
    this.#canvas.style.height = `${top}px`;
    const widest = Math.max(...this.#sizes.map((size) => size.width)) * this.#scale;
    this.#canvas.style.width = `${Math.max(widest + PADDING * 2, clientWidth)}px`;
    for (const view of this.#views.values()) this.#position(view);
    if (place && !this.#still) this.#scrollTo(place.page, place.offset);
    if (held) this.#putBack(held, both);
    this.#update();
  }

  /** What is at a point of the window, in a way that survives a change of size. */
  #held(x: number, y: number): Held {
    const down = this.#scroller.scrollTop + y;
    const page = this.#pageAt(down);
    const middle = this.#canvas.clientWidth / 2;
    return {
      x,
      y,
      page,
      across: (this.#scroller.scrollLeft + x - middle) / this.#scale,
      down: (down - this.#tops[page - 1]!) / this.#scale,
    };
  }

  #putBack(held: Held, both: boolean, tries = 20) {
    this.#settled();
    const { x, y, page, across, down } = held;
    const { clientWidth } = this.#canvas;
    const left = clientWidth / 2 + across * this.#scale - x;
    this.#scroller.scrollLeft = left;
    if (both) this.#scroller.scrollTop = this.#tops[page - 1]! + down * this.#scale - y;

    // With scroll bars that take up room, a browser can need a frame or two before it lets a
    // page that has just grown scroll sideways, and until then it stays at the edge.
    const room = Math.max(0, clientWidth - this.#scroller.clientWidth);
    const reachable = Math.min(Math.max(left, 0), room);
    if (tries === 0 || Math.abs(this.#scroller.scrollLeft - reachable) <= 1) return;
    const frame = requestAnimationFrame(() => this.#putBack(held, both, tries - 1));
    this.#returning = { held, both, frame };
  }

  #settled() {
    if (this.#returning) cancelAnimationFrame(this.#returning.frame);
    this.#returning = null;
  }

  #position(view: PageView) {
    const { width, height } = this.#sizes[view.number - 1]!;
    view.element.style.top = `${this.#tops[view.number - 1]}px`;
    view.element.style.width = `${width * this.#scale}px`;
    view.element.style.height = `${height * this.#scale}px`;
  }

  #pageAt(y: number): number {
    let low = 0;
    let high = this.#tops.length - 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (this.#tops[middle]! <= y) low = middle;
      else high = middle - 1;
    }
    return low + 1;
  }

  /** The page at the top of the window, and how far down it the window starts. */
  #place() {
    const y = this.#scroller.scrollTop + GAP;
    const page = this.#pageAt(y);
    const height = this.#sizes[page - 1]!.height * this.#scale;
    return {
      page,
      offset: Math.min(Math.max((y - this.#tops[page - 1]!) / height, 0), 1),
    };
  }

  #scrollTo(page: number, offset: number) {
    const number = Math.min(Math.max(page, 1), this.pdf.numPages);
    const height = this.#sizes[number - 1]!.height * this.#scale;
    this.#scroller.scrollTop = this.#tops[number - 1]! + height * offset - GAP;
  }

  #schedule() {
    this.#frame ||= requestAnimationFrame(() => {
      this.#frame = 0;
      this.#update();
    });
  }

  #update() {
    if (this.#tops.length === 0) return;
    const { scrollTop, clientHeight } = this.#scroller;
    const first = this.#pageAt(scrollTop);
    const last = this.#pageAt(scrollTop + clientHeight);
    const from = Math.max(1, first - NEARBY);
    const to = Math.min(this.pdf.numPages, last + NEARBY);
    for (const [number, view] of this.#views) {
      if (number >= from && number <= to) continue;
      view.destroy();
      this.#views.delete(number);
    }
    // Draw what is on screen before what is next to it.
    const order = Array.from({ length: to - from + 1 }, (_, i) => from + i).sort(
      (a, b) => Number(a < first || a > last) - Number(b < first || b > last) || a - b,
    );
    for (const number of order) {
      let view = this.#views.get(number);
      if (!view) {
        view = new PageView(number, this);
        this.#views.set(number, view);
        this.#position(view);
        this.#canvas.append(view.element);
      }
      void view.draw(this.#scale);
    }
    // The page that fills the middle of the window is the one being read.
    this.#current = this.#pageAt(scrollTop + clientHeight / 2);
    this.#report();
  }

  #report() {
    if (this.#tops.length === 0 || this.#stop.signal.aborted) return;
    const { scrollTop, scrollHeight, clientHeight } = this.#scroller;
    const place = this.#place();
    const room = scrollHeight - clientHeight;
    this.events.onPlace({
      location: placeLocation(place.page, place.offset),
      progress: room > 0 ? Math.min(Math.max(scrollTop / room, 0), 1) : 1,
      chapter: this.#chapterOf(this.#current),
      page: { current: this.#current, total: this.pdf.numPages },
    });
  }

  // Navigation

  currentSection = () => this.#current - 1;

  async start(location: string | null) {
    this.#resize.observe(this.#scroller);
    this.#layout();
    if (location) await this.#go(location);
  }

  async #destination(target: string) {
    const dest: unknown = JSON.parse(target.slice('dest:'.length));
    const explicit =
      typeof dest === 'string' ? await this.pdf.getDestination(dest) : dest;
    if (!Array.isArray(explicit)) return null;
    const [ref, kind, , top] = explicit as [
      unknown,
      { name?: string }?,
      unknown?,
      unknown?,
    ];
    const index =
      typeof ref === 'number'
        ? ref
        : await this.pdf.getPageIndex(ref as { num: number; gen: number });
    const { height } = this.#sizes[index]!;
    const offset =
      kind?.name === 'XYZ' && typeof top === 'number' ? Math.max(0, 1 - top / height) : 0;
    return { page: index + 1, offset };
  }

  async #go(location: string) {
    const place = location.startsWith('dest:')
      ? await this.#destination(location)
      : parsePlace(location);
    if (!place) return;
    this.#reveal = parseRange(location);
    this.#scrollTo(place.page, place.offset);
    this.#update();
    const view = this.#views.get(place.page);
    if (view) this.onDrawn(view);
  }

  async goTo(location: string) {
    const from = this.#place();
    this.#history.push(placeLocation(from.page, from.offset));
    await this.#go(location);
  }

  async goToFraction(fraction: number) {
    const { scrollHeight, clientHeight } = this.#scroller;
    this.#scroller.scrollTop = fraction * (scrollHeight - clientHeight);
    this.#update();
  }

  #turn(direction: 1 | -1) {
    if (this.#zoom === 'page') {
      this.#scrollTo(this.#current + direction, 0);
    } else {
      this.#scroller.scrollTop += direction * (this.#scroller.clientHeight - 60);
    }
    this.#update();
  }

  next = () => this.#turn(1);
  previous = () => this.#turn(-1);

  back = () => {
    const location = this.#history.pop();
    if (location) void this.#go(location);
  };

  follow(url: string | undefined, dest: unknown) {
    if (url) this.events.onExternalLink(url);
    else if (dest) void this.goTo(`dest:${JSON.stringify(dest)}`);
  }

  applyStyle(_style: ReaderStyle, colors: PageColors, zoom: Zoom) {
    this.#scroller.dataset.tone = colors.dark ? 'dark' : 'light';
    this.#scroller.style.setProperty('--page-color', colors.background);
    if (zoom !== this.#zoom) {
      this.#zoom = zoom;
      this.#layout();
    }
    this.#still = null;
  }

  get scale() {
    return this.#scale;
  }

  holdStill(x: number, y: number) {
    const { left, top } = this.#scroller.getBoundingClientRect();
    this.#still = { x: x - left, y: y - top };
  }

  // Text

  async *search(query: string, signal: AbortSignal) {
    for (let page = 1; page <= this.pdf.numPages; page++) {
      if (signal.aborted) return;
      const { text } = await this.#text(page);
      for (const [start, end] of findAll(text, query)) {
        yield {
          location: rangeLocation({ startPage: page, start, endPage: page, end }),
          before: text.slice(Math.max(0, start - CONTEXT), start),
          match: text.slice(start, end),
          after: text.slice(end, end + CONTEXT),
          chapter: this.#chapterOf(page) || String(page),
        };
      }
      if (page % 20 === 0) yield { progress: page / this.pdf.numPages };
    }
  }

  async showFound(location: string) {
    this.#found = parseRange(location);
    await this.goTo(location);
    for (const view of this.#views.values()) this.onDrawn(view);
  }

  clearSearch = () => {
    this.#found = null;
    for (const view of this.#views.values()) this.onDrawn(view);
  };

  clearSelection = () => document.getSelection()?.removeAllRanges();

  async resolve(anchor: Anchor) {
    const range = parseRange(anchor.location);
    if (!range) {
      const place = parsePlace(anchor.location);
      return place && place.page <= this.pdf.numPages ? anchor.location : null;
    }
    const { startPage, start, endPage, end } = range;
    const last = this.pdf.numPages;
    if (endPage <= last) {
      const parts: string[] = [];
      for (let page = startPage; page <= endPage; page++) {
        const { text } = await this.#text(page);
        parts.push(
          text.slice(page === startPage ? start : 0, page === endPage ? end : undefined),
        );
      }
      if (sameText(parts.join(' '), anchor.text)) return anchor.location;
    }
    // Only a passage within one page is searched for; try the closest pages first.
    const found: string[] = [];
    const pages = Array.from({ length: last }, (_, index) => index + 1).sort(
      (a, b) => Math.abs(a - startPage) - Math.abs(b - startPage),
    );
    for (const page of pages) {
      const match = findAnchor((await this.#text(page)).text, anchor);
      if (match) {
        found.push(rangeLocation({ ...match, startPage: page, endPage: page }));
        if (found.length > 1) return null;
      }
    }
    return found[0] ?? null;
  }

  async anchorHere() {
    const { page, offset } = this.#place();
    const { text } = await this.#text(page);
    // A scanned page has no words to check, so only the page itself is kept.
    if (text.trim() === '') {
      return { location: placeLocation(page, offset), text: '', before: '', after: '' };
    }
    const end = Math.min(BOOKMARK_TEXT, text.length);
    return {
      location: rangeLocation({ startPage: page, start: 0, endPage: page, end }),
      text: text.slice(0, end),
      before: '',
      after: text.slice(end, end + CONTEXT),
    };
  }

  shows = (location: string) => parsePlace(location)?.page === this.#current;

  showMarks(marks: Mark[]) {
    this.#marks = marks;
    for (const view of this.#views.values()) this.onDrawn(view);
  }

  onDrawn(view: PageView) {
    if (!view.text) return;
    const { number } = view;
    const length = view.text.text.length;
    const onPage = ({ startPage, start, endPage, end }: PdfRange) =>
      number >= startPage && number <= endPage
        ? {
            start: number === startPage ? start : 0,
            end: number === endPage ? end : length,
          }
        : null;
    const marks = this.#marks.flatMap(({ id, location, color }) => {
      const range = parseRange(location);
      const part = range && onPage(range);
      return part ? [{ id, color, ...part }] : [];
    });
    const found = this.#found && onPage(this.#found);
    if (found) marks.push({ id: 0, color: 'rgb(224 162 60 / 0.6)', ...found });
    if (this.#spoken?.page === number) {
      const { start, end, word } = this.#spoken;
      marks.push({ id: 0, color: 'rgb(224 162 60 / 0.35)', start, end });
      if (word)
        marks.push({
          id: 0,
          color: 'rgb(224 162 60 / 0.6)',
          start: word[0],
          end: word[1],
        });
    }
    view.showMarks(marks);

    if (this.#reveal?.startPage === number) {
      const box = view.boxes(this.#reveal.start, this.#reveal.start + 1)[0];
      this.#reveal = null;
      // A third of the way down leaves room to see what comes before.
      const lead = this.#scroller.clientHeight / 3 / view.element.offsetHeight;
      if (box) this.#scrollTo(number, box.top - lead);
    }
  }

  async sentences(section: number) {
    const { text } = await this.#text(section + 1);
    return sentencesIn(text).map(([start, end]) => ({
      text: text.slice(start, end),
      lang: '',
      paragraph: 0,
    }));
  }

  async speakFrom(location?: string) {
    const range = location ? parseRange(location) : null;
    const page = range?.startPage ?? this.#current;
    const { text } = await this.#text(page);
    const view = this.#views.get(page);
    const top = this.#scroller.getBoundingClientRect().top;
    const sheet = view?.element.getBoundingClientRect();
    const index = sentencesIn(text).findIndex(([start, end]) => {
      if (range) return end > range.start;
      const [box] = view?.boxes(start, start + 1) ?? [];
      return !box || !sheet || sheet.top + box.top * sheet.height >= top - 1;
    });
    return { section: page - 1, index: Math.max(0, index) };
  }

  async showSpoken(
    place: { section: number; index: number; word?: [number, number] } | null,
  ) {
    const before = this.#spoken?.page;
    this.#spoken = null;
    if (place) {
      const page = place.section + 1;
      const { text } = await this.#text(page);
      const [start, end] = sentencesIn(text)[place.index] ?? [0, 0];
      const word =
        place.word && ([start + place.word[0], start + place.word[1]] as const);
      this.#spoken = { page, start, end, word };
      const view = this.#views.get(page);
      const [box] = view?.boxes(word?.[0] ?? start, (word?.[0] ?? start) + 1) ?? [];
      const sheet = view?.element.getBoundingClientRect();
      const frame = this.#scroller.getBoundingClientRect();
      const visible =
        box &&
        sheet &&
        sheet.top + box.top * sheet.height >= frame.top &&
        sheet.top + box.bottom * sheet.height <= frame.bottom;
      // A page that is still being drawn has no boxes yet, but may be on its way.
      if (!visible && (box || page !== before))
        await this.#go(rangeLocation({ startPage: page, start, endPage: page, end }));
    }
    for (const page of new Set([before, this.#spoken?.page])) {
      const view = page && this.#views.get(page);
      if (view) this.onDrawn(view);
    }
  }

  async thumbnail(number: number, width: number) {
    const page = await this.pdf.getPage(number);
    const natural = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({
      scale: (width * devicePixelRatio) / natural.width,
    });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await page.render({ canvas, viewport }).promise;
    return canvas;
  }

  destroy() {
    this.#stop.abort();
    this.#resize.disconnect();
    this.#settled();
    cancelAnimationFrame(this.#frame);
    for (const view of this.#views.values()) view.destroy();
    this.#views.clear();
    this.#scroller.remove();
    void this.pdf.loadingTask.destroy();
  }
}
