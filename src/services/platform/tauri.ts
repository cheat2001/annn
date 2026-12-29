import { invoke } from '@tauri-apps/api/core';
import {
  PlatformError,
  type AppInfo,
  type Platform,
  type PlatformErrorKind,
  type Preferences,
} from './types';

const KINDS: readonly string[] = [
  'io',
  'database',
  'databaseTooNew',
  'window',
] satisfies PlatformErrorKind[];

export function toPlatformError(error: unknown): PlatformError {
  if (typeof error === 'object' && error !== null && 'kind' in error) {
    const { kind, message } = error as { kind: unknown; message?: unknown };
    if (typeof kind === 'string' && KINDS.includes(kind)) {
      return new PlatformError(kind as PlatformErrorKind, String(message));
    }
  }
  return new PlatformError('unknown', String(error));
}

async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(command, args);
  } catch (error) {
    throw toPlatformError(error);
  }
}

export const tauriPlatform: Platform = {
  overlaysWindowControls: navigator.userAgent.includes('Mac'),
  getPreferences: () => call<Preferences>('get_preferences'),
  updatePreferences: (patch) => call<Preferences>('update_preferences', { patch }),
  getAppInfo: () => call<AppInfo>('get_app_info'),
};
