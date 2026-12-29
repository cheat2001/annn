import type { FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Field, inputStyle, Select } from '@/components/ui/Field';
import { t } from '@/i18n';
import type { Word, WordPatch } from '@/services/platform';

interface Props {
  word: Word;
  onSave(patch: WordPatch): void;
  onRemove(): void;
  /** Absent when the book is no longer in the library. */
  onOpen?: () => void;
  onClose(): void;
}

export function WordDetails({ word, onSave, onRemove, onOpen, onClose }: Props) {
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    onSave({
      definition: String(form.get('definition')).trim(),
      note: String(form.get('note')).trim(),
      status: form.get('status') as Word['status'],
    });
  };
  return (
    <Dialog title={word.word} onClose={onClose}>
      <form onSubmit={save} className="space-y-4">
        {word.example && (
          <blockquote className="border-l-3 border-lamp pl-3 font-book leading-relaxed">
            {word.example}
          </blockquote>
        )}
        {word.bookTitle && (
          <p className="text-sm text-ink-soft">
            {[word.bookTitle, word.chapter].filter(Boolean).join('  ·  ')}
            {onOpen && (
              <button
                type="button"
                className="ml-3 text-ink underline underline-offset-4"
                onClick={onOpen}
              >
                {t('words.open')}
              </button>
            )}
          </p>
        )}
        <Field label={t('words.definition')}>
          <textarea
            name="definition"
            rows={4}
            className={inputStyle}
            defaultValue={word.definition}
          />
        </Field>
        <Field label={t('words.note')}>
          <textarea
            name="note"
            rows={2}
            className={inputStyle}
            defaultValue={word.note}
          />
        </Field>
        <Field label={t('words.status')}>
          <Select name="status" defaultValue={word.status}>
            {(['new', 'learning', 'known'] as const).map((status) => (
              <option key={status} value={status}>
                {t(`words.status.${status}`)}
              </option>
            ))}
          </Select>
        </Field>
        <p className="text-sm text-ink-soft">{t('words.status.help')}</p>
        <div className="flex justify-between gap-3 pt-2">
          <Button variant="danger" onClick={onRemove}>
            {t('words.remove')}
          </Button>
          <Button type="submit">{t('action.save')}</Button>
        </div>
      </form>
    </Dialog>
  );
}
