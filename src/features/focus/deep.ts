import { create } from 'zustand';
import { BUILT_IN } from '@/features/light/lighting';
import { platform } from '@/services/platform';
import { notify } from '@/stores/notices';
import { useSettings, type Settings } from '@/stores/settings';

interface DeepState {
  /** When the candle was lit and when it burns out, or null outside Deep Focus. */
  candle: { litAt: number; endsAt: number; minutes: number } | null;
  /** The candle has burnt out. */
  out: boolean;
  /** The reader has been told, which waits for the page to be turned. */
  told: boolean;
  enter(): void;
  leave(): void;
  tell(): void;
}

let burning: ReturnType<typeof setTimeout> | undefined;
/** Whether the window filled the screen before, once that is known. */
let before: Promise<boolean> | null = null;

export const useDeep = create<DeepState>()((set, get) => ({
  candle: null,
  out: false,
  told: false,
  enter() {
    if (get().candle) return;
    const { minutes, fullscreen } = useSettings.getState().deep;
    const litAt = Date.now();
    const endsAt = litAt + minutes * 60_000;
    set({ candle: { litAt, endsAt, minutes }, out: false, told: false });
    const wait = () => {
      // A computer that slept wakes up with this timer still running, so the clock decides.
      const left = endsAt - Date.now();
      if (left <= 0) set({ out: true });
      else burning = setTimeout(wait, Math.min(left, 5000));
    };
    wait();
    before = fullscreen
      ? platform.setFullscreen(true).catch((error) => {
          notify.error(error);
          return true;
        })
      : null;
  },
  leave() {
    if (!get().candle) return;
    clearTimeout(burning);
    set({ candle: null, out: false, told: false });
    void before
      ?.then((full) => full || platform.setFullscreen(false))
      .catch(notify.error);
    before = null;
  },
  tell: () => set({ told: true }),
}));

/** How much of the candle is gone at a moment, from 0 to 1. */
export const burnt = (
  { litAt, endsAt }: { litAt: number; endsAt: number },
  now: number,
) => Math.min(1, Math.max(0, (now - litAt) / (endsAt - litAt)));

type Room = Pick<Settings, 'desk' | 'light'> & { sound: Settings['focus']['sound'] };

/**
 * What the reader sees and hears. Deep Focus only covers the settings and never writes to
 * them, so leaving it, or a crash, brings everything back.
 */
export function roomFor(
  { desk, light, focus, deep }: Settings,
  { candle, told }: Pick<DeepState, 'candle' | 'told'>,
): Room {
  if (!candle) return { desk, light, sound: focus.sound };
  return {
    desk: { ...desk, on: true, things: true },
    light: light.on ? light : { ...light, on: true, scene: BUILT_IN.candlelight },
    sound: told ? 'none' : deep.sound,
  };
}
