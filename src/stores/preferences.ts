import { create } from 'zustand';
import { platform, PlatformError, type Preferences } from '@/services/platform';

interface PreferencesState {
  /** Null until loaded. */
  preferences: Preferences | null;
  loadError: PlatformError | null;
  saveError: PlatformError | null;
  load(): Promise<void>;
  update(patch: Partial<Preferences>): Promise<void>;
}

function asPlatformError(error: unknown): PlatformError {
  return error instanceof PlatformError
    ? error
    : new PlatformError('unknown', String(error));
}

// Saves run one at a time, so quick changes land in the order they were made.
let lastSave: Promise<void> = Promise.resolve();

export const usePreferences = create<PreferencesState>()((set) => ({
  preferences: null,
  loadError: null,
  saveError: null,

  async load() {
    try {
      set({ preferences: await platform.getPreferences(), loadError: null });
    } catch (error) {
      set({ loadError: asPlatformError(error) });
    }
  },

  update(patch) {
    lastSave = lastSave.then(async () => {
      try {
        set({ preferences: await platform.updatePreferences(patch), saveError: null });
      } catch (error) {
        set({ saveError: asPlatformError(error) });
      }
    });
    return lastSave;
  },
}));
