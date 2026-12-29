import { Button } from '@/components/ui/Button';
import { ErrorDetails } from '@/components/ui/ErrorDetails';
import { t } from '@/i18n';
import type { PlatformError } from '@/services/platform';
import { usePreferences } from '@/stores/preferences';

export function StartupError({ error }: { error: PlatformError }) {
  const load = usePreferences((state) => state.load);
  return (
    <main data-tauri-drag-region className="grid h-screen place-items-center px-8">
      <div role="alert" className="max-w-md">
        <h1 className="mb-3 font-book text-2xl">{t('error.start.title')}</h1>
        <ErrorDetails error={error} />
        <Button className="mt-6" onClick={() => void load()}>
          {t('error.retry')}
        </Button>
      </div>
    </main>
  );
}
