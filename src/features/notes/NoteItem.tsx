import { Bookmark, Trash2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { IconButton } from '@/components/ui/Button';
import { t } from '@/i18n';
import type { Annotation } from '@/services/platform';
import { HIGHLIGHTS } from './colors';

interface Props {
  annotation: Annotation;
  onGo(): void;
  onRemove(): void;
  /** Shown when the passage could not be found. */
  lostAction?: ReactNode;
}

export function NoteItem({ annotation, onGo, onRemove, lostAction }: Props) {
  const { kind, color, text, note, state, progress } = annotation;
  const lost = state === 'lost';
  return (
    <li className="group flex gap-2 py-3">
      <button
        type="button"
        disabled={lost}
        onClick={onGo}
        className="min-w-0 flex-1 rounded-control text-left enabled:hover:opacity-80"
      >
        {kind === 'bookmark' ? (
          <span className="flex items-start gap-2">
            <Bookmark
              size={16}
              aria-label={t('notes.bookmark')}
              className="mt-1 shrink-0 fill-lamp text-lamp"
            />
            <span className="line-clamp-2 font-book leading-relaxed text-ink-soft">
              {[
                annotation.chapter,
                t('reader.percent', { percent: Math.round(progress * 100) }),
              ]
                .filter(Boolean)
                .join('  ·  ')}
            </span>
          </span>
        ) : (
          <span
            className="line-clamp-5 border-l-3 pl-3 font-book leading-relaxed"
            style={{ borderColor: HIGHLIGHTS[color] }}
          >
            {text}
          </span>
        )}
        {note && (
          <span className="mt-2 block pl-3.75 text-sm leading-relaxed whitespace-pre-line">
            {note}
          </span>
        )}
        {lost && (
          <span className="mt-2 block text-sm leading-relaxed text-danger">
            {t('notes.lost')}
          </span>
        )}
      </button>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <IconButton
          label={t(kind === 'bookmark' ? 'mark.remove.bookmark' : 'mark.remove')}
          className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
          onClick={onRemove}
        >
          <Trash2 size={16} aria-hidden="true" />
        </IconButton>
        {lost && lostAction}
      </div>
    </li>
  );
}
