import { useEffect, useState } from 'react';
import { TextInput } from '@/components/ui/Field';
import { t } from '@/i18n';
import type { Engine, SearchHit } from '@/services/document/types';
import { notify } from '@/stores/notices';
import { Panel } from './Panel';

const MAX_HITS = 300;

interface Props {
  engine: Engine;
  initial?: string;
  onClose(): void;
}

export function SearchPanel({ engine, initial = '', onClose }: Props) {
  const [query, setQuery] = useState(initial);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [progress, setProgress] = useState<number | null>(null);
  const [selected, setSelected] = useState(-1);

  useEffect(() => () => engine.clearSearch(), [engine]);

  useEffect(() => {
    setHits([]);
    setSelected(-1);
    setProgress(null);
    engine.clearSearch();
    if (query.trim().length < 2) return;

    const stop = new AbortController();
    const timer = setTimeout(async () => {
      let found: SearchHit[] = [];
      setProgress(0);
      try {
        for await (const result of engine.search(query, stop.signal)) {
          if (stop.signal.aborted) return;
          if ('progress' in result) {
            setProgress(result.progress);
            setHits(found);
          } else {
            found = [...found, result];
            if (found.length >= MAX_HITS) break;
          }
        }
      } catch (error) {
        notify.error(error);
      }
      if (stop.signal.aborted) return;
      setHits(found);
      setProgress(null);
    }, 300);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [engine, query]);

  const status = () => {
    if (progress !== null) return t('search.running');
    if (query.trim().length < 2) return '';
    if (hits.length === 0) return t('search.none', { query: query.trim() });
    if (hits.length === 1) return t('search.one');
    return t(hits.length >= MAX_HITS ? 'search.many' : 'search.count', {
      count: hits.length,
    });
  };

  return (
    <Panel title={t('search.title')} onClose={onClose}>
      <TextInput
        type="search"
        autoFocus
        aria-label={t('search.label')}
        placeholder={t('search.label')}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <p role="status" className="py-3 text-sm text-ink-soft">
        {status()}
      </p>
      {progress !== null && (
        <progress
          className="mb-3 h-1 w-full accent-lamp"
          value={progress}
          aria-label={t('search.running')}
        />
      )}
      <ul className="-mx-2">
        {hits.map((hit, index) => (
          <li key={index}>
            <button
              type="button"
              aria-current={selected === index ? 'true' : undefined}
              onClick={() => {
                setSelected(index);
                void engine.showFound(hit.location);
              }}
              className="w-full rounded-control px-2 py-2 text-left text-sm leading-relaxed hover:bg-line/40 aria-[current]:bg-line/60"
            >
              <span className="block truncate text-xs text-ink-soft">{hit.chapter}</span>
              <span className="line-clamp-3">
                {hit.before}
                <mark className="rounded-[2px] bg-lamp/40 text-ink">{hit.match}</mark>
                {hit.after}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
