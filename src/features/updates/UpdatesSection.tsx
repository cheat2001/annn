import { Button } from '@/components/ui/Button';
import { ErrorDetails } from '@/components/ui/ErrorDetails';
import { t } from '@/i18n';
import { useSettings } from '@/stores/settings';
import { UpdateDialog } from './UpdateDialog';
import { useUpdates } from './updates';

export function UpdatesSection() {
  const auto = useSettings((state) => state.updates.auto);
  const change = useSettings((state) => state.change);
  const { doing, found, error, open, check, show } = useUpdates();

  return (
    <section className="mt-10 border-t border-line pt-8">
      <h2 className="font-medium">{t('updates.title')}</h2>
      <label className="mt-4 flex items-start gap-3">
        <input
          type="checkbox"
          className="mt-1 size-4 accent-leaf"
          checked={auto ?? false}
          onChange={(event) => change('updates', { auto: event.target.checked })}
        />
        <span>
          {t('updates.auto')}
          <span className="mt-1 block text-sm text-ink-soft">
            {t('updates.auto.help')}
          </span>
        </span>
      </label>
      <div className="mt-6 flex flex-wrap items-center gap-4">
        {found ? (
          <Button onClick={() => show(true)}>{t('updates.see')}</Button>
        ) : (
          <Button
            variant="quiet"
            disabled={doing === 'checking'}
            onClick={() => void check()}
          >
            {t('updates.check')}
          </Button>
        )}
        <p role="status" className="text-sm text-ink-soft">
          {doing === 'checking' && t('updates.checking')}
          {doing === 'nothing' && found && t('updates.ready', { version: found.version })}
          {doing === 'nothing' && found === null && t('updates.current')}
        </p>
      </div>
      {error && !open && (
        <div role="alert" className="mt-4">
          <ErrorDetails error={error} />
        </div>
      )}
      <UpdateDialog />
    </section>
  );
}
