import { BookmarkCheck, BookmarkPlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { t, type MessageKey } from '@/i18n';
import { en } from '@/i18n/en';
import type { Anchor } from '@/services/document/types';
import { platform, type DictionaryEntry } from '@/services/platform';
import { notify } from '@/stores/notices';
import { sentenceOf } from './words';

const FEW = 2;

/** The dictionary abbreviates some parts of speech, and has rare ones ANNN has no name for. */
function partName(part: string): string {
  const key = `part.${part}`;
  return key in en ? t(key as MessageKey) : part;
}

interface EntryProps {
  entry: DictionaryEntry;
  all: boolean;
  saved: boolean;
  onSave(): void;
}

function Entry({ entry, all, saved, onSave }: EntryProps) {
  const spoken = [entry.romanization, entry.ipa && `/${entry.ipa}/`].filter(Boolean);
  return (
    <article className="mt-3 first:mt-0">
      <button
        type="button"
        disabled={saved}
        aria-label={t(saved ? 'dictionary.saved.word' : 'dictionary.save.word', {
          word: entry.word,
        })}
        onClick={onSave}
        className="float-right -mt-0.5 flex items-center gap-1.5 rounded-control px-2 py-1.5 text-sm enabled:hover:bg-line/50"
      >
        {saved ? (
          <BookmarkCheck size={16} aria-hidden="true" className="text-lamp" />
        ) : (
          <BookmarkPlus size={16} aria-hidden="true" />
        )}
        {t(saved ? 'dictionary.saved' : 'dictionary.save')}
      </button>
      <h3 lang={entry.language} className="font-book text-lg">
        {entry.word}
        {spoken.length > 0 && (
          <span className="ml-2 font-ui text-sm text-ink-soft">{spoken.join('  ')}</span>
        )}
      </h3>
      {entry.translations.length > 0 && (
        <p lang="km" className="mt-1 font-khmer">
          {entry.translations
            .slice(0, all ? undefined : 4)
            .map(({ word }) => word)
            .join('  ·  ')}
        </p>
      )}
      {entry.groups.map(({ part, senses }, index) => (
        <section key={index} className="mt-2">
          <h4 className="text-xs text-ink-soft italic">{partName(part)}</h4>
          <ol className="mt-1 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed marker:text-ink-soft">
            {senses.slice(0, all ? undefined : FEW).map((sense, index) => (
              <li key={index}>
                {sense.definition}
                {sense.examples[0] && (
                  <span className="block text-ink-soft">“{sense.examples[0]}”</span>
                )}
                {all && sense.synonyms.length > 0 && (
                  <span className="block text-ink-soft">
                    {t('dictionary.synonyms', {
                      words: sense.synonyms.slice(0, 6).join(', '),
                    })}
                  </span>
                )}
              </li>
            ))}
          </ol>
        </section>
      ))}
    </article>
  );
}

interface Props {
  anchor: Anchor;
  /** Where the word is, saved along with it. */
  source: { bookId: number; bookTitle: string; chapter: string };
}

/** What the offline dictionary says about a selected word, and a way to keep it. */
export function Definition({ anchor, source }: Props) {
  const [entries, setEntries] = useState<DictionaryEntry[] | null>(null);
  const [saved, setSaved] = useState<string[]>([]);
  const [all, setAll] = useState(false);
  const { text } = anchor;

  useEffect(() => {
    let current = true;
    setEntries(null);
    setSaved([]);
    setAll(false);
    platform.lookUp(text).then(async (found) => {
      if (!current) return;
      setEntries(found);
      const known = await Promise.all(found.map(({ word }) => platform.findWord(word)));
      if (current) setSaved(found.map(({ word }) => word).filter((_, i) => known[i]));
    }, notify.error);
    return () => {
      current = false;
    };
  }, [text]);

  if (!entries) return null;
  if (entries.length === 0) {
    return (
      <p className="border-t border-line px-2 py-2.5 text-sm text-ink-soft">
        {t('dictionary.none')}
      </p>
    );
  }

  const more = entries.some(({ groups, translations }) =>
    [translations.length > 4, ...groups.map(({ senses }) => senses.length > FEW)].some(
      Boolean,
    ),
  );
  const save = async (entry: DictionaryEntry) => {
    const meanings = entry.groups
      .map(({ part, senses }) => `(${partName(part)}) ${senses[0]?.definition ?? ''}`)
      .slice(0, 3);
    const khmer = entry.translations.slice(0, 3).map(({ word }) => word);
    try {
      await platform.addWord(source.bookId, {
        word: entry.word,
        definition: [...meanings, khmer.join(', ')].filter(Boolean).join('\n'),
        example: sentenceOf(anchor),
        bookTitle: source.bookTitle,
        chapter: source.chapter,
        location: anchor.location,
      });
      setSaved((words) => [...words, entry.word]);
    } catch (error) {
      notify.error(error);
    }
  };

  return (
    <div className="mt-1.5 w-84 border-t border-line">
      <div className="max-h-64 overflow-y-auto px-2 py-3 select-text">
        {entries.map((entry, index) => (
          <Entry
            key={index}
            entry={entry}
            all={all}
            saved={saved.includes(entry.word)}
            onSave={() => void save(entry)}
          />
        ))}
      </div>
      {more && !all && (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="w-full rounded-control border-t border-line px-2 pt-2 pb-1 text-sm text-ink-soft hover:text-ink"
        >
          {t('dictionary.more')}
        </button>
      )}
    </div>
  );
}
