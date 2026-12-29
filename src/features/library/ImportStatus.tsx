import { X } from 'lucide-react';
import { IconButton } from '@/components/ui/Button';
import { t } from '@/i18n';
import { useLibrary } from '@/stores/library';

/** Progress while books are added, then a summary that names any that failed. */
export function ImportStatus() {
  const { importing, dismissImport } = useLibrary();
  if (!importing) return null;
  const { running, done, total, added, alreadyThere, current, failures } = importing;

  const summary = [
    total === 0 && t('import.nothing'),
    added > 0 && t('import.done', { added }),
    alreadyThere > 0 && t('import.already', { count: alreadyThere }),
    failures.length > 0 && t('import.failed', { count: failures.length }),
  ].filter(Boolean);

  return (
    <div
      role="status"
      className="mb-8 flex items-start gap-3 rounded-panel border border-line bg-surface p-4"
    >
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-medium">
          {running
            ? t('import.running', { done: Math.min(done + 1, total), total })
            : summary.join(', ')}
        </p>
        {running && (
          <>
            <p className="mt-1 truncate text-ink-soft">{current}</p>
            <progress
              className="mt-3 h-1 w-full accent-lamp"
              max={total}
              value={done}
              aria-label={t('import.running', { done, total })}
            />
          </>
        )}
        {!running && failures.length > 0 && (
          <ul className="mt-3 max-h-48 space-y-2 overflow-y-auto">
            {failures.map(({ name, error }) => (
              <li key={name}>
                <span className="break-all">{name}</span>
                <span className="block text-ink-soft">
                  {t(`error.kind.${error.kind}`)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {!running && (
        <IconButton
          label={t('action.dismiss')}
          className="-mt-1.5 -mr-1.5"
          onClick={dismissImport}
        >
          <X size={16} aria-hidden="true" />
        </IconButton>
      )}
    </div>
  );
}
