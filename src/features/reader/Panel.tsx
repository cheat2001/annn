import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { IconButton } from '@/components/ui/Button';
import { t } from '@/i18n';

interface Props {
  title: string;
  onClose(): void;
  children: ReactNode;
}

/** A sheet beside the page. The book stays readable next to it. */
export function Panel({ title, onClose, children }: Props) {
  return (
    <aside
      aria-label={title}
      className="absolute inset-y-0 right-0 z-30 flex w-[min(22rem,100%)] flex-col border-l border-line bg-surface shadow-panel"
    >
      <header className="flex items-center justify-between py-3 pr-3 pl-5">
        <h2 className="font-medium">{title}</h2>
        <IconButton label={t('action.close')} onClick={onClose}>
          <X size={18} aria-hidden="true" />
        </IconButton>
      </header>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-5 pb-6">
        {children}
      </div>
    </aside>
  );
}
