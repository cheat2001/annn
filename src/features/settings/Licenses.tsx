import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { t } from '@/i18n';

/** The licenses of everything inside ANNN, gathered by `scripts/licenses.mjs`. */
export function Licenses() {
  const [text, setText] = useState<string | null>(null);
  const open = async () => {
    const response = await fetch('/licenses.txt').catch(() => null);
    setText(response?.ok ? await response.text() : t('credits.licenses.failed'));
  };
  return (
    <>
      <Button variant="quiet" className="mt-4" onClick={() => void open()}>
        {t('credits.licenses')}
      </Button>
      {text !== null && (
        <Dialog
          title={t('credits.licenses')}
          className="max-w-2xl"
          onClose={() => setText(null)}
        >
          <pre className="font-ui text-sm leading-relaxed break-words whitespace-pre-wrap text-ink-soft select-text">
            {text}
          </pre>
        </Dialog>
      )}
    </>
  );
}
