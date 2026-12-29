import { Trash2 } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { IconButton } from '@/components/ui/Button';
import { inputStyle } from '@/components/ui/Field';
import { Popover } from '@/components/ui/Popover';
import { t } from '@/i18n';
import type { Rect } from '@/services/document/types';
import type { Annotation, HighlightColor } from '@/services/platform';
import { ColorButtons } from './ColorButtons';

interface Props {
  annotation: Annotation;
  near: Rect;
  onChange(patch: { color?: HighlightColor; note?: string }): void;
  onRemove(): void;
}

/** Changes a highlight's colour and note. The note is saved as it is written. */
export function MarkEditor({ annotation, near, onChange, onRemove }: Props) {
  const pending = useRef<{ timer: ReturnType<typeof setTimeout>; save(): void }>(null);

  const write = (note: string) => {
    if (pending.current) clearTimeout(pending.current.timer);
    const save = () => {
      pending.current = null;
      onChange({ note });
    };
    pending.current = { save, timer: setTimeout(save, 500) };
  };
  useEffect(
    () => () => {
      if (!pending.current) return;
      clearTimeout(pending.current.timer);
      pending.current.save();
    },
    [],
  );

  return (
    <Popover label={t('mark.edit')} near={near} className="w-80 p-2">
      <div className="flex items-center gap-0.5">
        <ColorButtons
          current={annotation.color}
          onPick={(color) => onChange({ color })}
        />
        <IconButton label={t('mark.remove')} className="ml-auto" onClick={onRemove}>
          <Trash2 size={18} aria-hidden="true" />
        </IconButton>
      </div>
      <textarea
        autoFocus
        rows={4}
        aria-label={t('mark.note.label')}
        placeholder={t('mark.note.placeholder')}
        defaultValue={annotation.note}
        onChange={(event) => write(event.target.value)}
        className={`${inputStyle} mt-2 resize-none text-sm leading-relaxed`}
      />
    </Popover>
  );
}
