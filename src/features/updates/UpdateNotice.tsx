import { useEffect } from 'react';
import { Button } from '@/components/ui/Button';
import { t } from '@/i18n';
import { useSettings } from '@/stores/settings';
import { UpdateDialog } from './UpdateDialog';
import { useUpdates } from './updates';

const LINE =
  'mb-8 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-panel border border-line bg-surface px-5 py-4';

/** One quiet line in the library, never in a book: a new version, or whether to look for one. */
export function UpdateNotice() {
  const auto = useSettings((state) => state.updates.auto);
  const change = useSettings((state) => state.change);
  const { found, later, checkQuietly, show } = useUpdates();

  useEffect(() => void checkQuietly(), [auto, checkQuietly]);

  if (found && !later)
    return (
      <div role="status" className={LINE}>
        <p className="font-medium">{t('updates.ready', { version: found.version })}</p>
        <Button variant="quiet" onClick={() => show(true)}>
          {t('updates.see')}
        </Button>
        <UpdateDialog />
      </div>
    );

  if (auto !== null) return null;
  return (
    <div className={LINE}>
      <div className="max-w-xl">
        <p className="font-medium">{t('updates.ask')}</p>
        <p className="mt-1 text-sm leading-relaxed text-ink-soft">
          {t('updates.auto.help')}
        </p>
      </div>
      <div className="flex gap-3">
        <Button variant="quiet" onClick={() => change('updates', { auto: true })}>
          {t('updates.ask.yes')}
        </Button>
        <Button variant="quiet" onClick={() => change('updates', { auto: false })}>
          {t('updates.ask.no')}
        </Button>
      </div>
    </div>
  );
}
