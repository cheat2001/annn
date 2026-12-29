import { t } from '@/i18n';
import type { PlatformError } from '@/services/platform';

/** Says what went wrong in plain words, with the technical message one click away. */
export function ErrorDetails({ error }: { error: PlatformError }) {
  return (
    <>
      <p className="text-ink-soft">{t(`error.kind.${error.kind}`)}</p>
      <details className="mt-3 text-sm text-ink-soft">
        <summary>{t('error.details')}</summary>
        <p className="mt-1 break-words select-text">{error.message}</p>
      </details>
    </>
  );
}
