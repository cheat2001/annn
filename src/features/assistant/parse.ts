import { BEYOND } from './prompts';

export type Inline =
  | { type: 'text' | 'strong' | 'em' | 'code'; text: string }
  | { type: 'reference'; numbers: number[] };

export type Block =
  | { type: 'paragraph'; content: Inline[] }
  | { type: 'beyond'; content: Inline[] }
  | { type: 'list'; ordered: boolean; items: Inline[][] };

const TOKENS =
  /\*\*(.+?)\*\*|(?<![\w*])\*(?!\s)([^*\n]+?)\*(?!\w)|`([^`\n]+)`|\[(\d+(?:\s*,\s*\d+)*)\]/g;

function inline(text: string): Inline[] {
  const out: Inline[] = [];
  let from = 0;
  for (const match of text.matchAll(TOKENS)) {
    if (match.index > from)
      out.push({ type: 'text', text: text.slice(from, match.index) });
    const [whole, strong, em, code, numbers] = match;
    if (strong) out.push({ type: 'strong', text: strong });
    else if (em) out.push({ type: 'em', text: em });
    else if (code) out.push({ type: 'code', text: code });
    else if (numbers)
      out.push({ type: 'reference', numbers: numbers.split(',').map(Number) });
    from = match.index + whole.length;
  }
  if (from < text.length) out.push({ type: 'text', text: text.slice(from) });
  return out;
}

const ITEM = /^\s*(?:[-*•]|(\d+)[.)])\s+(.*)$/;

/**
 * Reads the little Markdown that models use into data. Nothing in an answer can become
 * HTML, a link or a picture, whatever a book talked the model into writing.
 */
export function parseAnswer(answer: string): Block[] {
  const blocks: Block[] = [];
  for (const chunk of answer.trim().split(/\n\s*\n/)) {
    let lines: string[] = [];
    let list: Extract<Block, { type: 'list' }> | null = null;
    const endParagraph = () => {
      const text = lines.join('\n').trim();
      lines = [];
      if (!text) return;
      const start = text.replace(/^\**/, '');
      const beyond = start.toLowerCase().startsWith(BEYOND.toLowerCase());
      blocks.push(
        beyond
          ? {
              type: 'beyond',
              content: inline(start.slice(BEYOND.length).replace(/^\**\s*/, '')),
            }
          : { type: 'paragraph', content: inline(text) },
      );
    };
    for (const line of chunk.split('\n')) {
      const item = ITEM.exec(line);
      if (item) {
        endParagraph();
        const ordered = item[1] !== undefined;
        const last: Block | undefined = blocks.at(-1);
        // Items with blank lines between them are still one list.
        list ??= last?.type === 'list' && last.ordered === ordered ? last : null;
        if (list?.ordered !== ordered) {
          list = { type: 'list', ordered, items: [] };
          blocks.push(list);
        }
        list.items.push(inline(item[2]!));
      } else if (list && /^\s{2,}\S/.test(line)) {
        list.items.at(-1)!.push(...inline(`\n${line.trim()}`));
      } else {
        list = null;
        const heading = /^#{1,6}\s+(.*)$/.exec(line);
        lines.push(heading ? `**${heading[1]!.replace(/\*/g, '')}**` : line);
      }
    }
    endParagraph();
  }
  return blocks;
}
