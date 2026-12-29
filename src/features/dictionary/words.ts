import type { Anchor } from '@/services/document/types';

const KHMER = /\p{Script=Khmer}/u;

/** Whether a selection is short enough to be looked up as a word or set phrase. */
export function isWord(text: string): boolean {
  const trimmed = text.trim();
  if (!/\p{L}/u.test(trimmed)) return false;
  if (KHMER.test(trimmed)) return trimmed.length <= 40 && !/[។៕]./.test(trimmed);
  return trimmed.length <= 40 && trimmed.split(/\s+/).length <= 3;
}

/** The sentence a passage is in, as far as the text kept around it reaches. */
export function sentenceOf({ before, text, after }: Anchor): string {
  // A sentence never reaches into the next paragraph.
  const lead = before.slice(before.lastIndexOf('\n') + 1);
  const rest = /^[^\n]*/.exec(after)![0];
  const whole = `${lead}${text}${rest}`.replace(/\s/g, ' ');
  const at = lead.length;
  let from = 0;
  for (const { index, segment } of new Intl.Segmenter(undefined, {
    granularity: 'sentence',
  }).segment(whole)) {
    if (index + segment.length <= at) continue;
    from = index;
    const end = Math.max(index + segment.length, at + text.length);
    const sentence = whole.slice(from, end);
    // Where the kept text starts or stops mid-sentence, it may be mid-word as well.
    const cutStart = from === 0 && lead.length >= 100;
    const cutEnd = end >= whole.length && rest.length >= 100;
    return [
      cutStart ? `… ${sentence.replace(/^\S*\s/, '')}` : sentence,
      cutEnd ? '…' : '',
    ]
      .join('')
      .replace(/\s+/g, ' ')
      .trim();
  }
  return text.trim();
}
