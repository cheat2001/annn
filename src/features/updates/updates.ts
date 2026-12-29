import { create } from 'zustand';
import {
  platform,
  toPlatformError,
  type NewVersion,
  type PlatformError,
} from '@/services/platform';
import { useSettings } from '@/stores/settings';

interface UpdatesState {
  doing: 'nothing' | 'checking' | 'installing';
  /** What the last check found. `undefined` until there has been one. */
  found: NewVersion | null | undefined;
  /** How much of the update has arrived, from 0 to 1. */
  arrived: number;
  error: PlatformError | null;
  /** The reader is looking at what is new. */
  open: boolean;
  /** The library says nothing more about it until ANNN opens again. */
  later: boolean;
  check(): Promise<void>;
  /** Looks once, when ANNN opens, if the reader agreed. Being offline is not worth a word. */
  checkQuietly(): Promise<void>;
  install(): Promise<void>;
  show(open: boolean): void;
  postpone(): void;
}

let looked = false;

export const useUpdates = create<UpdatesState>()((set, get) => ({
  doing: 'nothing',
  found: undefined,
  arrived: 0,
  error: null,
  open: false,
  later: false,

  async check() {
    if (get().doing !== 'nothing') return;
    set({ doing: 'checking', error: null });
    try {
      set({ found: await platform.findUpdate() });
    } catch (error) {
      set({ found: undefined, error: toPlatformError(error) });
    }
    set({ doing: 'nothing' });
  },

  async checkQuietly() {
    if (looked || !useSettings.getState().updates.auto) return;
    looked = true;
    await get().check();
    set({ error: null });
  },

  async install() {
    if (get().doing !== 'nothing') return;
    set({ doing: 'installing', arrived: 0, error: null });
    try {
      await platform.installUpdate((arrived) => set({ arrived }));
    } catch (error) {
      set({ doing: 'nothing', error: toPlatformError(error) });
    }
  },

  show: (open) => set({ open, error: null }),
  postpone: () => set({ open: false, later: true, error: null }),
}));
