import { useSyncExternalStore } from 'react';
import { usePreferences } from '@/stores/preferences';

const query = () => matchMedia('(prefers-color-scheme: dark)');

function subscribe(onChange: () => void) {
  const media = query();
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

/** Whether the app is dark right now, by choice or by following the system. */
export function useDarkTheme(): boolean {
  const theme = usePreferences((state) => state.preferences?.theme ?? 'system');
  const system = useSyncExternalStore(subscribe, () => query().matches);
  return theme === 'dark' || (theme === 'system' && system);
}
