import type { Platform, Preferences } from './types';

const KEY = 'annn.preferences';
const DEFAULTS: Preferences = { theme: 'system', welcomed: false };

function read(): Preferences {
  return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
}

/**
 * Lets the interface run in an ordinary browser for development and UI tests.
 * The desktop app never uses it.
 */
export const browserPlatform: Platform = {
  overlaysWindowControls: false,
  getPreferences: async () => read(),
  updatePreferences: async (patch) => {
    const next = { ...read(), ...patch };
    localStorage.setItem(KEY, JSON.stringify(next));
    return next;
  },
  getAppInfo: async () => ({ version: 'browser preview', dataDir: 'localStorage' }),
};
