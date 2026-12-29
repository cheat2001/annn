import { useLayoutEffect } from 'react';
import { useDarkTheme } from '@/hooks/useDarkTheme';

/** Keeps `data-theme` on the root element in step with the chosen theme. */
export function useTheme(): void {
  const dark = useDarkTheme();
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  }, [dark]);
}
