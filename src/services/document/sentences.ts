/** After these, a full stop does not end a sentence. */
const SHORT =
  /(^|[\s(“"'])(Mr|Mrs|Ms|Dr|Prof|St|Jr|Sr|vs|No|Vol|Fig|cf|e\.g|i\.e|[A-Z])\.\s*$/;
const WORDS = /[\p{L}\p{N}]/u;

let segmenter: Intl.Segmenter | undefined;

/** Where each sentence starts and ends, without the space around it. */
export function sentencesIn(text: string): [number, number][] {
  segmenter ??= new Intl.Segmenter(undefined, { granularity: 'sentence' });
  const found: [number, number][] = [];
  let open: number | null = null;
  for (const { segment, index } of segmenter.segment(text)) {
    const start: number = open ?? index;
    const end = index + segment.length;
    // “Who?” she asked: a small letter goes on with the same sentence.
    const goesOn = SHORT.test(segment) || /^\p{Ll}/u.test(text.slice(end, end + 2));
    if (goesOn && end < text.length) {
      open = start;
      continue;
    }
    open = null;
    const whole = text.slice(start, end);
    if (!WORDS.test(whole)) continue;
    const lead = whole.length - whole.trimStart().length;
    found.push([start + lead, start + whole.trimEnd().length]);
  }
  return found;
}
