import { Notices } from '@/components/ui/Notices';
import { ReaderView } from '@/features/reader/ReaderView';
import { WelcomeScreen } from '@/features/welcome/WelcomeScreen';
import { useNavigation } from '@/stores/navigation';
import { usePreferences } from '@/stores/preferences';
import { Shell } from './Shell';
import { StartupError } from './StartupError';
import { useTheme } from './useTheme';

/** Rendered once the first load has settled; until then index.html's loading screen shows. */
export function App() {
  const { preferences, loadError } = usePreferences();
  const reading = useNavigation((state) => state.reading);
  useTheme();

  if (!preferences) return loadError && <StartupError error={loadError} />;
  if (!preferences.welcomed) return <WelcomeScreen />;
  return (
    <>
      {reading === null ? <Shell /> : <ReaderView key={reading} bookId={reading} />}
      <Notices />
    </>
  );
}
