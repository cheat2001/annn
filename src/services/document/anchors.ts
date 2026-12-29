import type { Anchor } from './types';

export const CONTEXT = 48;

const squash = (text: string) => text.replace(/\s+/g, ' ').trim();

/** Whether two passages are the same, ignoring how their lines were broken. */
export const sameText = (a: string, b: string) => squash(a) === squash(b);

/** Text with runs of white space removed, and where each character came from. */
function compact(text: string) {
  let out = '';
  const origin: number[] = [];
  for (let i = 0; i < text.length; i++) {
    if (/\s/.test(text[i]!)) continue;
    out += text[i];
    origin.push(i);
  }
  return { out, origin };
}

function sharedEnd(a: string, b: string): number {
  let n = 0;
  while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n++;
  return n;
}

function sharedStart(a: string, b: string): number {
  let n = 0;
  while (n < a.length && n < b.length && a[n] === b[n]) n++;
  return n;
}

/**
 * Finds an anchor's words in a text by comparing what surrounds each occurrence.
 * Returns null rather than guess: when the words are gone, when two places fit
 * equally well, or when the surroundings of a short passage do not match.
 */
export function findAnchor(
  text: string,
  anchor: Anchor,
): { start: number; end: number } | null {
  const { out, origin } = compact(text);
  const words = compact(anchor.text).out;
  if (words === '') return null;
  const before = compact(anchor.before).out;
  const after = compact(anchor.after).out;

  let best: { at: number; score: number } | null = null;
  let tied = false;
  for (let at = out.indexOf(words); at !== -1; at = out.indexOf(words, at + 1)) {
    const end = at + words.length;
    const score =
      sharedEnd(before, out.slice(Math.max(0, at - before.length), at)) +
      sharedStart(after, out.slice(end, end + after.length));
    if (!best || score > best.score) {
      best = { at, score };
      tied = false;
    } else if (score === best.score) {
      tied = true;
    }
  }
  if (!best || tied) return null;

  // A long passage identifies itself. A short one needs its neighbours to agree.
  const context = before.length + after.length;
  if (words.length < 40 && context > 0 && best.score < Math.min(12, context / 2))
    return null;
  return {
    start: origin[best.at]!,
    end: origin[best.at + words.length - 1]! + 1,
  };
}
