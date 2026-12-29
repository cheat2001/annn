import { create } from 'zustand';
import type { Scope } from '@/features/assistant/context';
import { platform } from '@/services/platform';
import { notify } from './notices';

export type LibrarySort = 'opened' | 'added' | 'title' | 'author';

export interface ReaderStyle {
  font: 'book' | 'original' | 'sans' | 'khmer' | 'system';
  /** Pixels. */
  fontSize: number;
  lineHeight: number;
  /** Space between paragraphs, in ems. */
  paragraphSpacing: number;
  align: 'original' | 'start' | 'justify';
  /** Percent of the window kept clear at the sides. */
  margin: number;
  /** Widest column of text, in pixels. */
  width: number;
  flow: 'paginated' | 'scrolled';
  /** Most columns side by side, in a wide window. */
  columns: 1 | 2;
  page: 'auto' | 'paper' | 'white' | 'sepia' | 'mist' | 'dusk' | 'night' | 'custom';
  customPage: string;
}

/** 1 is the size a page would be on paper. */
export type Zoom = 'width' | 'page' | number;

export type LightPosition =
  | 'top'
  | 'bottom'
  | 'left'
  | 'right'
  | 'topLeft'
  | 'topRight'
  | 'bottomLeft'
  | 'bottomRight';

/** Every amount runs from 0 to 1. */
export interface LightScene {
  positions: LightPosition[];
  /** How bright the light itself is. */
  brightness: number;
  /** From cool daylight to candle orange. */
  warmth: number;
  /** How strongly the light tints the page. */
  opacity: number;
  /** How far the light reaches. */
  spread: number;
  /** How gently it fades out. */
  softness: number;
  /** How dark the room is away from the light. */
  darkness: number;
  /** Falls through a window, so that its panes show on the page. */
  window?: boolean;
}

export interface LightPreset {
  id: string;
  name: string;
  scene: LightScene;
}

/** Settings the interface owns. Every value here is also the default. */
export const DEFAULTS = {
  library: { view: 'grid' as 'grid' | 'list', sort: 'opened' as LibrarySort },
  reader: {
    font: 'book',
    fontSize: 19,
    lineHeight: 1.65,
    paragraphSpacing: 0.6,
    align: 'original',
    margin: 6,
    width: 680,
    flow: 'paginated',
    columns: 1,
    page: 'auto',
    customPage: '#e9e2d0',
  } as ReaderStyle,
  pdf: {
    zoom: 'width' as Zoom,
    /** On the table, a whole sheet shows at first. */
    deskZoom: 'page' as Zoom,
  },
  desk: {
    on: false,
    surface: 'oak' as 'oak' | 'walnut' | 'linen',
    /** A lamp or candle, a cup and a pencil. */
    things: true,
    /** The flame and the steam move. The light on the page never does. */
    alive: true,
    /** The table turned the light on, so it goes off with it. */
    lit: false,
  },
  light: {
    on: false,
    /** The chosen preset, or null once it has been adjusted. */
    preset: 'warmLibrary' as string | null,
    scene: {
      positions: ['topRight'],
      brightness: 0.75,
      warmth: 0.6,
      opacity: 0.5,
      spread: 0.7,
      softness: 0.75,
      darkness: 0.3,
    } as LightScene,
    saved: [] as LightPreset[],
  },
  focus: {
    aid: 'none' as 'none' | 'ruler' | 'spotlight',
    /** Height of the ruler or spotlight, in lines of text. */
    lines: 3,
    /** How much the rest of the page fades, from 0 to 1. */
    dim: 0.55,
    /** Minutes. */
    timer: 25,
    sound: 'none' as 'none' | 'rain' | 'stream' | 'fire' | 'hush',
    volume: 0.4,
  },
  /** Deep Focus lays these over everything else while it lasts, and changes nothing. */
  deep: {
    /** How long the candle burns. */
    minutes: 25,
    sound: 'fire' as 'none' | 'rain' | 'stream' | 'fire' | 'hush',
    fullscreen: true,
  },
  assistant: {
    /** The chosen provider, or null for the first one. */
    provider: null as number | null,
    /** How much of the book goes along with a question. */
    scope: 'nearby' as Scope,
    /** What passages are translated into. */
    language: 'Khmer',
    /** Whether conversations are kept after the book is closed. */
    keep: false,
  },
  aloud: {
    /** 1 is the voice's own speed. */
    rate: 1,
    until: 'chapter' as 'paragraph' | 'chapter' | 'book',
    /** The chosen voice for each language. */
    voices: {} as Record<string, string>,
  },
  history: {
    /** Whether reading time is kept at all. */
    record: true,
    insights: true,
  },
  updates: {
    /** Whether to look for new versions when ANNN opens, or null until the reader says. */
    auto: null as boolean | null,
  },
  /** Tools with a button of their own. The others are in the More menu. */
  toolbar: { shown: ['contents', 'bookmark', 'style', 'lightPanel', 'deep'] as string[] },
};

export type Settings = typeof DEFAULTS;

interface SettingsState extends Settings {
  loadSettings(): Promise<void>;
  /** Applies at once and is saved a moment later, so sliders stay smooth. */
  change<K extends keyof Settings>(key: K, patch: Partial<Settings[K]>): void;
}

const pending = new Map<string, ReturnType<typeof setTimeout>>();

export const useSettings = create<SettingsState>()((set, get) => ({
  ...DEFAULTS,

  async loadSettings() {
    const saved = await platform.getSettings();
    const merged = Object.fromEntries(
      Object.entries(DEFAULTS).map(([key, value]) => [
        key,
        { ...value, ...(saved[key] as object | undefined) },
      ]),
    );
    set(merged as Partial<Settings>);
  },

  change(key, patch) {
    set({ [key]: { ...get()[key], ...patch } } as Partial<Settings>);
    clearTimeout(pending.get(key));
    pending.set(
      key,
      setTimeout(() => {
        pending.delete(key);
        platform.saveSetting(key, get()[key]).catch(notify.error);
      }, 250),
    );
  },
}));
