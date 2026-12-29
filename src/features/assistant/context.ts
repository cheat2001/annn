import type { Anchor, Engine } from '@/services/document/types';

/** How much of the book goes along with a question, from least to most. */
export const SCOPES = ['passage', 'nearby', 'chapter', 'sofar', 'book'] as const;
export type Scope = (typeof SCOPES)[number];

export interface Shared {
  scope: Scope;
  /** Marked up for the AI. Empty when nothing but the question is sent. */
  text: string;
  words: number;
  /** Below 1 when the model cannot read all of it at once. */
  fraction: number;
  /** Indexes into the engine's sections, which an answer may point to. */
  sections: number[];
}

interface Part {
  section: number;
  text: string;
}

const NEARBY = 2000;
const PIECE = 1500;
/** Pages to each side, in a PDF whose chapters are not known. */
const PAGES = 3;

/** A careful guess: a token is about four Latin letters, but often a single Khmer one. */
export function countTokens(text: string): number {
  // eslint-disable-next-line no-control-regex
  const plain = text.match(/[\x00-\x7f]/g)?.length ?? 0;
  return Math.ceil(plain / 4 + (text.length - plain));
}

const segmenter = new Intl.Segmenter(undefined, { granularity: 'word' });

/** The words of a text, also for languages that do not put spaces between them. */
export function wordsOf(text: string): string[] {
  return [...segmenter.segment(text.toLowerCase())]
    .filter(({ isWordLike }) => isWordLike)
    .map(({ segment }) => segment);
}

/** Words so common that they say nothing about what a question is about. */
const COMMON = new Set(
  'a an and are as at be but by did do does for from had has have he her his how i in is it its me of on or she so that the their them they this to was we were what when where which who why will with you your'.split(
    ' ',
  ),
);

/** The first and last section of the chapter that is open. */
export function chapterRange(engine: Engine): [number, number] {
  const { sections } = engine;
  const here = engine.currentSection();
  const title = sections[here]?.title;
  if (!title)
    return [Math.max(0, here - PAGES), Math.min(sections.length - 1, here + PAGES)];
  let from = here;
  let to = here;
  while (from > 0 && sections[from - 1]!.title === title) from--;
  while (to < sections.length - 1 && sections[to + 1]!.title === title) to++;
  return [from, to];
}

/** The text around a passage, or the start of the section if it is not found there. */
function around(text: string, anchor: Anchor): string {
  const squash = (value: string) => value.replace(/\s+/g, ' ').trim();
  const whole = squash(text);
  const passage = squash(anchor.text);
  const lead = squash(anchor.before).slice(-30);
  const withLead = whole.indexOf(lead + passage);
  const spaced = whole.indexOf(`${lead} ${passage}`);
  const found = Math.max(withLead, spaced);
  const at = found >= 0 ? found + lead.length : whole.indexOf(passage);
  if (at < 0) return squash(`${anchor.before}${anchor.text}${anchor.after}`);
  return whole.slice(Math.max(0, at - NEARBY), at + passage.length + NEARBY);
}

function pieces({ section, text }: Part): Part[] {
  const parts: Part[] = [];
  let piece = '';
  for (const paragraph of text.split('\n')) {
    if (piece && piece.length + paragraph.length > PIECE) {
      parts.push({ section, text: piece });
      piece = '';
    }
    // A paragraph longer than a piece is cut, so that one page cannot use up everything.
    for (let at = 0; at < paragraph.length; at += PIECE)
      piece += `${piece ? '\n' : ''}${paragraph.slice(at, at + PIECE)}`;
  }
  if (piece) parts.push({ section, text: piece });
  return parts;
}

/**
 * Keeps what fits. With a question, that is the pieces that share its rarer words;
 * without one, pieces spread evenly over the whole.
 */
export function choose(parts: Part[], budget: number, question: string): Part[] {
  const all = parts.flatMap(pieces);
  const wanted = new Set(wordsOf(question).filter((word) => !COMMON.has(word)));
  const found = all.map(({ text }) => {
    const words = new Set(wordsOf(text));
    return [...wanted].filter((word) => words.has(word));
  });
  const spread = new Map<string, number>();
  for (const words of found)
    for (const word of words) spread.set(word, (spread.get(word) ?? 0) + 1);

  // Every nth piece first, then the ones between them.
  const step = Math.max(
    1,
    Math.ceil(all.reduce((sum, { text }) => sum + countTokens(text), 0) / budget),
  );
  const order = all
    .map((_, index) => ({
      index,
      score: found[index]!.reduce(
        (sum, word) => sum + Math.log(1 + all.length / spread.get(word)!),
        0,
      ),
      turn: index % step,
    }))
    .sort((a, b) => b.score - a.score || a.turn - b.turn || a.index - b.index);

  let left = budget;
  const kept: number[] = [];
  for (const { index } of order) {
    const cost = countTokens(all[index]!.text);
    if (cost > left) continue;
    left -= cost;
    kept.push(index);
  }
  kept.sort((a, b) => a - b);
  return kept.map((index, i) => {
    const gap = index > 0 && kept[i - 1] !== index - 1;
    const part = all[index]!;
    return gap ? { ...part, text: `[…]\n${part.text}` } : part;
  });
}

/** Text from a book must not look like the marks ANNN puts around it. */
export const plain = (text: string) =>
  text.replace(/<(?=\/?(book|part|selection)\b)/gi, '‹');

interface Options {
  scope: Scope;
  anchor: Anchor | null;
  /** Tokens the model can take besides the conversation. */
  budget: number;
  /** What the reader typed, used to choose when the text is too long. */
  question: string;
}

/** Collects the part of the book that a scope names. Reads nothing outside it. */
export async function gather(engine: Engine, options: Options): Promise<Shared> {
  const { scope, budget, question } = options;
  const none = { scope, text: '', words: 0, fraction: 1, sections: [] };
  if (scope === 'passage') return none;

  const { sections } = engine;
  const here = engine.currentSection();
  let parts: Part[];
  if (scope === 'nearby') {
    const anchor = options.anchor ?? (await engine.anchorHere());
    const text = await sections[here]?.text();
    if (!anchor || !text) return none;
    parts = [{ section: here, text: around(text, anchor) }];
  } else {
    const [start, end] = chapterRange(engine);
    const from = scope === 'chapter' ? start : 0;
    const to = scope === 'chapter' ? end : scope === 'sofar' ? here : sections.length - 1;
    parts = [];
    for (let section = from; section <= to; section++) {
      const text = await sections[section]!.text();
      if (text.trim()) parts.push({ section, text });
    }
    if (scope === 'sofar') await cutAtReader(engine, parts, here);
  }

  const total = parts.reduce((sum, { text }) => sum + countTokens(text), 0);
  const kept = total > budget ? choose(parts, budget, question) : parts;
  const used = kept.reduce((sum, { text }) => sum + countTokens(text), 0);

  let text = '';
  let open = -1;
  for (const part of kept) {
    if (part.section !== open) {
      if (open >= 0) text += '\n</part>\n';
      const title = plain(sections[part.section]!.title).replace(/["\n]/g, ' ');
      text += `<part number="${part.section + 1}"${title ? ` title="${title}"` : ''}>\n`;
      open = part.section;
    } else text += '\n';
    text += plain(part.text);
  }
  if (!text) return none;
  return {
    scope,
    text: `<book>\n${text}\n</part>\n</book>`,
    words: kept.reduce((sum, part) => sum + wordsOf(part.text).length, 0),
    fraction: Math.min(1, used / Math.max(1, total)),
    sections: [...new Set(kept.map(({ section }) => section))],
  };
}

/** Leaves out what comes after the page on screen, so nothing is given away. */
async function cutAtReader(engine: Engine, parts: Part[], here: number) {
  const last = parts.at(-1);
  if (last?.section !== here) return;
  const anchor = await engine.anchorHere();
  if (!anchor) return;
  const start = anchor.text.trim().split('\n')[0]!.slice(0, 60);
  const at = last.text.indexOf(start);
  // A page or so past the top of the screen.
  if (at >= 0) last.text = last.text.slice(0, at + NEARBY);
}
