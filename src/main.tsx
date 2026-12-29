import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '@/app/App';
import { usePreferences } from '@/stores/preferences';
import { useSettings } from '@/stores/settings';
import '@/styles/app.css';

await usePreferences.getState().load();
// If this fails the database is unavailable, which the start screen already explains.
await useSettings
  .getState()
  .loadSettings()
  .catch(() => {});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
