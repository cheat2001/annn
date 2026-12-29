import { WelcomeScreen } from '@/features/welcome/WelcomeScreen';
import { usePreferences } from '@/stores/preferences';
import { Shell } from './Shell';
import { StartupError } from './StartupError';
import { useTheme } from './useTheme';

/** Rendered once the first load has settled; until then index.html's loading screen shows. */
export function App() {
  const { preferences, loadError } = usePreferences();
  useTheme(preferences?.theme ?? 'system');

  if (!preferences) return loadError && <StartupError error={loadError} />;
  return preferences.welcomed ? <Shell /> : <WelcomeScreen />;
}
