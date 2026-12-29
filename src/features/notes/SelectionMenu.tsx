import { Copy, Headphones, NotebookPen } from 'lucide-react';
import type { ReactNode } from 'react';
import { IconButton } from '@/components/ui/Button';
import { Popover } from '@/components/ui/Popover';
import { t } from '@/i18n';
import type { TextSelection } from '@/services/document/types';
import type { HighlightColor } from '@/services/platform';
import { notify } from '@/stores/notices';
import { ColorButtons } from './ColorButtons';

interface Props {
  selection: TextSelection;
  onHighlight(color: HighlightColor): void;
  onNote(): void;
  onSpeak(): void;
  onDone(): void;
  /** Further actions, on their own row. */
  children?: ReactNode;
}

export function SelectionMenu(props: Props) {
  const { selection, onHighlight, onNote, onSpeak, onDone, children } = props;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(selection.anchor.text);
      notify.say(t('mark.copied'));
      onDone();
    } catch (error) {
      notify.error(error);
    }
  };
  return (
    <Popover label={t('mark.menu')} near={selection.rect} className="p-1.5">
      {/* Pressing a button must not clear the selection it acts on. */}
      <div onPointerDown={(event) => event.preventDefault()}>
        <div className="flex items-center gap-0.5">
          <ColorButtons onPick={onHighlight} />
          <IconButton label={t('mark.note')} onClick={onNote}>
            <NotebookPen size={18} aria-hidden="true" />
          </IconButton>
          <IconButton label={t('mark.speak')} onClick={onSpeak}>
            <Headphones size={18} aria-hidden="true" />
          </IconButton>
          <IconButton label={t('mark.copy')} onClick={() => void copy()}>
            <Copy size={18} aria-hidden="true" />
          </IconButton>
        </div>
        {children}
      </div>
    </Popover>
  );
}
