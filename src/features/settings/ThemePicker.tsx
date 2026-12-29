import { Monitor, Moon, Sun } from 'lucide-react';
import { t } from '@/i18n';
import type { Theme } from '@/services/platform';
import { usePreferences } from '@/stores/preferences';

const THEMES = [
  { value: 'system', icon: Monitor },
  { value: 'light', icon: Sun },
  { value: 'dark', icon: Moon },
] as const satisfies { value: Theme; icon: unknown }[];

export function ThemePicker({ legend }: { legend: string }) {
  const theme = usePreferences((state) => state.preferences?.theme);
  const saveError = usePreferences((state) => state.saveError);
  const update = usePreferences((state) => state.update);

  return (
    <fieldset>
      <legend className="mb-3 font-medium">{legend}</legend>
      <div className="inline-flex rounded-control border border-line bg-surface p-1">
        {THEMES.map(({ value, icon: Icon }) => (
          <label
            key={value}
            className="flex items-center gap-2 rounded-[0.3rem] px-4 py-2 text-sm text-ink-soft transition-colors duration-150 ease-calm hover:text-ink has-checked:bg-leaf has-checked:text-on-leaf has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-leaf"
          >
            <input
              type="radio"
              name="theme"
              className="sr-only"
              checked={theme === value}
              onChange={() => void update({ theme: value })}
            />
            <Icon size={16} aria-hidden="true" />
            {t(`theme.${value}`)}
          </label>
        ))}
      </div>
      {saveError && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {t('error.save')} {t(`error.kind.${saveError.kind}`)}
        </p>
      )}
    </fieldset>
  );
}
