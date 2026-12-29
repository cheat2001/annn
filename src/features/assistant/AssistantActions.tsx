import { t } from '@/i18n';
import type { ActionName } from './prompts';

const SHOWN = ['explain', 'simplify', 'translate'] as const;

interface Props {
  onAction(action: ActionName | null): void;
}

/** A few actions beside a selected passage. The rest are in the assistant's panel. */
export function AssistantActions({ onAction }: Props) {
  const style = 'flex-1 rounded-control px-2.5 py-1.5 text-sm hover:bg-line/50';
  return (
    <div className="mt-1.5 flex gap-0.5 border-t border-line pt-1.5">
      {SHOWN.map((action) => (
        <button
          key={action}
          type="button"
          className={style}
          onClick={() => onAction(action)}
        >
          {t(`assistant.action.${action}`)}
        </button>
      ))}
      <button type="button" className={style} onClick={() => onAction(null)}>
        {t('assistant.ask')}
      </button>
    </div>
  );
}
