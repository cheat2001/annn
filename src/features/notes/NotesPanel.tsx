import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { TextInput } from '@/components/ui/Field';
import { Panel } from '@/features/reader/Panel';
import { t } from '@/i18n';
import type { Annotation } from '@/services/platform';
import { filterNotes } from './filter';
import { NoteItem } from './NoteItem';

interface Props {
  annotations: Annotation[];
  onGo(annotation: Annotation): void;
  onRemove(id: number): void;
  onSearch(text: string): void;
  onClose(): void;
}

/** The open book's notes, in reading order. */
export function NotesPanel({ annotations, onGo, onRemove, onSearch, onClose }: Props) {
  const [query, setQuery] = useState('');
  const shown = filterNotes(annotations, 'all', query);
  return (
    <Panel title={t('notes.title')} onClose={onClose}>
      {annotations.length === 0 ? (
        <p className="text-sm leading-relaxed text-ink-soft">{t('notes.empty.book')}</p>
      ) : (
        <>
          <TextInput
            type="search"
            aria-label={t('notes.search')}
            placeholder={t('notes.search')}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          {shown.length === 0 && (
            <p className="py-3 text-sm text-ink-soft">{t('notes.none')}</p>
          )}
          <ul className="mt-2 divide-y divide-line">
            {shown.map((annotation) => (
              <NoteItem
                key={annotation.id}
                annotation={annotation}
                onGo={() => onGo(annotation)}
                onRemove={() => onRemove(annotation.id)}
                lostAction={
                  annotation.text && (
                    <Button
                      variant="quiet"
                      className="px-2! py-1! text-xs!"
                      onClick={() =>
                        onSearch(annotation.text.split(/\s+/).slice(0, 4).join(' '))
                      }
                    >
                      {t('notes.lost.search')}
                    </Button>
                  )
                }
              />
            ))}
          </ul>
        </>
      )}
    </Panel>
  );
}
