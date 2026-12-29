import { X } from 'lucide-react';
import { t } from '@/i18n';
import { useNotices } from '@/stores/notices';
import { IconButton } from './Button';
import { ErrorDetails } from './ErrorDetails';

export function Notices() {
  const { notices, dismiss } = useNotices();
  return (
    <div className="pointer-events-none fixed right-5 bottom-5 z-50 flex w-80 flex-col gap-3">
      {notices.map(({ id, text, error }) => (
        <div
          key={id}
          role={error ? 'alert' : 'status'}
          className="pointer-events-auto flex items-start gap-2 rounded-panel border border-line bg-surface p-4 shadow-panel"
        >
          <div className="min-w-0 flex-1 text-sm">
            {text}
            {error && (
              <>
                <p className="mb-1 font-medium">{t('error.title')}</p>
                <ErrorDetails error={error} />
              </>
            )}
          </div>
          <IconButton
            label={t('action.dismiss')}
            className="-mt-1.5 -mr-1.5"
            onClick={() => dismiss(id)}
          >
            <X size={16} aria-hidden="true" />
          </IconButton>
        </div>
      ))}
    </div>
  );
}
