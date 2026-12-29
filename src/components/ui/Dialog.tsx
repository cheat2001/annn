import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { t } from '@/i18n';
import { IconButton } from './Button';

interface Props {
  title: string;
  onClose(): void;
  children: ReactNode;
  className?: string;
}

/** A modal built on the native dialog, which traps focus and closes on Escape. */
export function Dialog({ title, onClose, children, className = 'max-w-lg' }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onMouseDown={(event) => event.target === ref.current && onClose()}
      className={`max-h-[88vh] w-[calc(100%-3rem)] overflow-hidden rounded-panel bg-paper text-ink shadow-panel ${className}`}
    >
      <div className="flex max-h-[88vh] flex-col">
        <header className="flex items-center justify-between gap-4 py-4 pr-4 pl-6">
          <h2 id={titleId} className="font-book text-xl">
            {title}
          </h2>
          <IconButton label={t('action.close')} onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </IconButton>
        </header>
        {/* WebKit cannot scroll this by keyboard unless it can be focused. */}
        <div tabIndex={0} className="overflow-y-auto px-6 pt-1 pb-6">
          {children}
        </div>
      </div>
    </dialog>
  );
}
