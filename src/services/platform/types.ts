export type Theme = 'system' | 'light' | 'dark';

export interface Preferences {
  theme: Theme;
  welcomed: boolean;
}

export interface AppInfo {
  version: string;
  dataDir: string;
}

export type PlatformErrorKind =
  'io' | 'database' | 'databaseTooNew' | 'window' | 'unknown';

export class PlatformError extends Error {
  constructor(
    readonly kind: PlatformErrorKind,
    message: string,
  ) {
    super(message);
    this.name = 'PlatformError';
  }
}

/**
 * Everything the interface needs from the device it runs on. Features depend on
 * this, never on Tauri directly, so mobile can be added without touching them.
 */
export interface Platform {
  /** The window's own controls overlap the top-left corner of the page. */
  readonly overlaysWindowControls: boolean;
  getPreferences(): Promise<Preferences>;
  updatePreferences(patch: Partial<Preferences>): Promise<Preferences>;
  getAppInfo(): Promise<AppInfo>;
}
