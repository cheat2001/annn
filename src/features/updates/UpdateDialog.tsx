import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { ErrorDetails } from '@/components/ui/ErrorDetails';
import { t } from '@/i18n';
import { platform } from '@/services/platform';
import { notify } from '@/stores/notices';
import { useUpdates } from './updates';

const DOWNLOADS = 'https://annn-app.web.app/#download';

/** What a new version brings, and the choice to install it. */
export function UpdateDialog() {
  const { open, found, doing, arrived, error, install, postpone, show } = useUpdates();
  if (!open || !found) return null;
  const installing = doing === 'installing';
  const percent = Math.floor(arrived * 100);
  const progress =
    arrived < 1 ? t('updates.downloading', { percent }) : t('updates.installing');

  return (
    <Dialog
      title={t('updates.dialog', { version: found.version })}
      // Closing it would not stop the update, so it stays until that ends.
      onClose={() => !installing && show(false)}
    >
      <p className="leading-relaxed whitespace-pre-line select-text">{found.notes}</p>
      <p className="mt-5 text-sm leading-relaxed text-ink-soft">{t('updates.keeps')}</p>

      {error && (
        <div role="alert" className="mt-5 border-t border-line pt-5">
          <ErrorDetails error={error} />
          <Button
            variant="quiet"
            className="mt-4"
            onClick={() => void platform.openLink(DOWNLOADS).catch(notify.error)}
          >
            {t('updates.website')}
          </Button>
        </div>
      )}

      {installing ? (
        <div className="mt-6">
          <p className="text-sm">{progress}</p>
          <progress
            className="mt-3 h-1 w-full accent-lamp"
            value={arrived}
            aria-label={progress}
          />
        </div>
      ) : (
        <div className="mt-6 flex gap-3">
          <Button onClick={() => void install()}>{t('updates.install')}</Button>
          <Button variant="quiet" onClick={postpone}>
            {t('updates.later')}
          </Button>
        </div>
      )}
    </Dialog>
  );
}
