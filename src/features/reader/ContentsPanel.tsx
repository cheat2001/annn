import { useEffect, useRef, useState } from 'react';
import { Choice } from '@/components/ui/Choice';
import { t } from '@/i18n';
import type { Engine, Place, TocEntry } from '@/services/document/types';
import { Panel } from './Panel';

const THUMBNAIL_WIDTH = 120;

interface EntriesProps {
  entries: TocEntry[];
  current: string;
  onGo(target: string): void;
}

function Entries({ entries, current, onGo }: EntriesProps) {
  return (
    <ul>
      {entries.map((entry, index) => {
        const isCurrent = entry.label === current;
        return (
          <li key={index}>
            <button
              type="button"
              disabled={!entry.target}
              aria-current={isCurrent ? 'location' : undefined}
              ref={(element) => {
                if (isCurrent) element?.scrollIntoView({ block: 'nearest' });
              }}
              onClick={() => onGo(entry.target)}
              className="w-full rounded-control px-2 py-1.5 text-left leading-snug hover:bg-line/40 aria-[current]:font-semibold"
            >
              {entry.label}
            </button>
            {entry.children.length > 0 && (
              <div className="ml-3 border-l border-line pl-1 text-sm">
                <Entries entries={entry.children} current={current} onGo={onGo} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

interface ThumbnailProps {
  engine: Engine;
  page: number;
  current: boolean;
  onGo(page: number): void;
}

/** Draws its page only while it is in view, and lets go of the picture afterwards. */
function Thumbnail({ engine, page, current, onGo }: ThumbnailProps) {
  const ref = useRef<HTMLButtonElement>(null);
  const picture = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (current) ref.current?.scrollIntoView({ block: 'center' });
    // Only when the panel opens; following every page turn would be distracting.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const element = ref.current!;
    let visible = false;
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry!.isIntersecting;
      if (!visible) return picture.current?.replaceChildren();
      engine
        .thumbnail?.(page, THUMBNAIL_WIDTH)
        .then((canvas) => {
          canvas.style.width = '100%';
          if (visible) picture.current?.replaceChildren(canvas);
        })
        .catch(() => {});
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [engine, page]);

  return (
    <button
      ref={ref}
      type="button"
      aria-label={t('reader.page', { page })}
      aria-current={current ? 'page' : undefined}
      onClick={() => onGo(page)}
      className="group text-center text-xs text-ink-soft tabular-nums"
    >
      <span
        ref={picture}
        className="pdf-thumbnail mb-1 block aspect-[0.77] overflow-hidden rounded-[2px] outline-offset-2 group-aria-[current]:outline-2 group-aria-[current]:outline-lamp"
      />
      {page}
    </button>
  );
}

interface Props {
  engine: Engine;
  place: Place | null;
  onClose(): void;
}

export function ContentsPanel({ engine, place, onClose }: Props) {
  const hasPages = Boolean(engine.thumbnail);
  const [tab, setTab] = useState<'contents' | 'pages'>(
    hasPages && engine.toc.length === 0 ? 'pages' : 'contents',
  );
  return (
    <Panel title={t('reader.contents')} onClose={onClose}>
      {hasPages && (
        <div className="mb-4">
          <Choice
            legend={t('reader.goToPage')}
            value={tab}
            options={[
              { value: 'contents', label: t('reader.contents') },
              { value: 'pages', label: t('reader.pages') },
            ]}
            onChange={setTab}
          />
        </div>
      )}
      {tab === 'contents' ? (
        engine.toc.length > 0 ? (
          <Entries
            entries={engine.toc}
            current={place?.chapter ?? ''}
            onGo={(target) => void engine.goTo(target)}
          />
        ) : (
          <p className="text-sm text-ink-soft">{t('reader.contents.none')}</p>
        )
      ) : (
        <div className="grid grid-cols-2 gap-4">
          {engine.sections.map((section, index) => (
            <Thumbnail
              key={index}
              engine={engine}
              page={index + 1}
              current={place?.page?.current === index + 1}
              onGo={() => void engine.goTo(section.target)}
            />
          ))}
        </div>
      )}
    </Panel>
  );
}
