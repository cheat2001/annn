import { t } from '@/i18n';
import type { HighlightColor } from '@/services/platform';
import { COLOR_NAMES, HIGHLIGHTS } from './colors';

interface Props {
  current?: HighlightColor;
  onPick(color: HighlightColor): void;
}

export function ColorButtons({ current, onPick }: Props) {
  return COLOR_NAMES.map((color) => {
    const label = t('mark.highlight', { color: t(`mark.color.${color}`).toLowerCase() });
    return (
      <button
        key={color}
        type="button"
        aria-label={label}
        title={label}
        aria-pressed={current === undefined ? undefined : current === color}
        onClick={() => onPick(color)}
        className="grid size-9 place-items-center rounded-control hover:bg-line/50"
      >
        <span
          className="size-5 rounded-full outline-offset-2 outline-ink in-aria-pressed:outline-2"
          style={{ background: HIGHLIGHTS[color] }}
        />
      </button>
    );
  });
}
