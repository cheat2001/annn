import { create } from 'zustand';

interface TimerState {
  /** When the timer ends, in milliseconds, or null when it is not running. */
  endsAt: number | null;
  minutes: number;
  start(minutes: number): void;
  stop(): void;
}

/** Outlives the panel, so closing it does not stop the timer. */
export const useTimer = create<TimerState>()((set) => ({
  endsAt: null,
  minutes: 0,
  start: (minutes) => set({ minutes, endsAt: Date.now() + minutes * 60_000 }),
  stop: () => set({ endsAt: null }),
}));

export function formatTime(milliseconds: number): string {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
