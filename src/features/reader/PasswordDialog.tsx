import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Field, TextInput } from '@/components/ui/Field';
import { t } from '@/i18n';

interface Props {
  wrong: boolean;
  onAnswer(password: string | null): void;
}

export function PasswordDialog({ wrong, onAnswer }: Props) {
  const [password, setPassword] = useState('');
  return (
    <Dialog
      title={t('reader.password.title')}
      onClose={() => onAnswer(null)}
      className="max-w-md"
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onAnswer(password);
        }}
      >
        <p className="mb-5 text-ink-soft">{t('reader.password.body')}</p>
        <Field label={t('reader.password.label')}>
          <TextInput
            type="password"
            autoFocus
            autoComplete="off"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </Field>
        {wrong && (
          <p role="alert" className="mt-3 text-sm text-danger">
            {t('reader.password.wrong')}
          </p>
        )}
        <div className="mt-6 flex justify-end">
          <Button type="submit" disabled={password === ''}>
            {t('reader.password.open')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
