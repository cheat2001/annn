import { useEffect } from 'react';
import type { Theme } from '@/services/platform';

/** Keeps `data-theme` on the root element in step with the chosen theme. */
export function useTheme(theme: Theme): void {
  useEffect(() => {
    const systemDark = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && systemDark.matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    };
    apply();
    systemDark.addEventListener('change', apply);
    return () => systemDark.removeEventListener('change', apply);
  }, [theme]);
}
