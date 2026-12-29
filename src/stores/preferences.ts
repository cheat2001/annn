import { create } from 'zustand';
import {
  platform,
  toPlatformError,
  type PlatformError,
  type Preferences,
} from '@/services/platform';

interface PreferencesState {
  /** Null until loaded. */
  preferences: Preferences | null;
  loadError: PlatformError | null;
  saveError: PlatformError | null;
  load(): Promise<void>;
  update(patch: Partial<Preferences>): Promise<void>;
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
      set({ loadError: toPlatformError(error) });
    }
  },

  update(patch) {
    lastSave = lastSave.then(async () => {
      try {
        set({ preferences: await platform.updatePreferences(patch), saveError: null });
      } catch (error) {
        set({ saveError: toPlatformError(error) });
      }
    });
    return lastSave;
  },
}));
