import { Dialog } from '@/components/ui/Dialog';
import { t } from '@/i18n';
import { label, SHORTCUTS } from './shortcuts';

export function ShortcutsDialog({ onClose }: { onClose(): void }) {
  return (
    <Dialog title={t('shortcuts.title')} onClose={onClose} className="max-w-md">
      <dl className="divide-y divide-line">
        {SHORTCUTS.map(({ action, shown }) => (
          <div key={action} className="flex justify-between gap-4 py-2 text-sm">
            <dt>{t(label(action))}</dt>
            <dd className="font-medium whitespace-pre text-ink-soft">{shown}</dd>
          </div>
        ))}
      </dl>
    </Dialog>
  );
}
