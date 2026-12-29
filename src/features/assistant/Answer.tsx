import { memo, type ReactNode } from 'react';
import { t } from '@/i18n';
import { parseAnswer, type Inline } from './parse';

interface Props {
  text: string;
  /** Names a part the AI was given, or null for a number it made up. */
  nameOf(part: number): string | null;
  onGo(part: number): void;
}

export const Answer = memo(function Answer({ text, nameOf, onGo }: Props) {
  const reference = (part: number, key: number): ReactNode => {
    const name = nameOf(part);
    // Only parts that were really shared can be opened.
    if (!name) return `[${part}]`;
    return (
      <button
        key={key}
        type="button"
        title={t('assistant.go', { place: name })}
        onClick={() => onGo(part)}
        className="mx-0.5 inline-block max-w-32 truncate rounded bg-line/60 px-1.5 align-bottom text-xs leading-5 text-ink-soft hover:text-ink"
      >
        {name}
      </button>
    );
  };
  const draw = (content: Inline[]) =>
    content.map((piece, index) => {
      switch (piece.type) {
        case 'strong':
          return <strong key={index}>{piece.text}</strong>;
        case 'em':
          return <em key={index}>{piece.text}</em>;
        case 'code':
          return <code key={index}>{piece.text}</code>;
        case 'reference':
          return <span key={index}>{piece.numbers.map(reference)}</span>;
        case 'text':
          return piece.text;
      }
    });

  return (
    <div className="space-y-3 text-[0.9375rem] leading-relaxed break-words whitespace-pre-line select-text">
      {parseAnswer(text).map((block, index) => {
        if (block.type === 'paragraph') return <p key={index}>{draw(block.content)}</p>;
        if (block.type === 'beyond')
          return (
            <div key={index} className="border-l-2 border-line pl-3 text-ink-soft">
              <p className="text-xs font-medium">{t('assistant.beyond')}</p>
              <p>{draw(block.content)}</p>
            </div>
          );
        const items = block.items.map((item, i) => <li key={i}>{draw(item)}</li>);
        return block.ordered ? (
          <ol key={index} className="list-decimal space-y-1.5 pl-5">
            {items}
          </ol>
        ) : (
          <ul key={index} className="list-disc space-y-1.5 pl-5">
            {items}
          </ul>
        );
      })}
    </div>
  );
});
