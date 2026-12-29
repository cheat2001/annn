import type { HighlightColor } from '@/services/platform';

/** Drawn over the page at reduced strength, on light and dark pages alike. */
export const HIGHLIGHTS: Record<HighlightColor, string> = {
  amber: '#f0b429',
  green: '#6fbf73',
  blue: '#5aa9e6',
  rose: '#ec7f98',
};

export const COLOR_NAMES = Object.keys(HIGHLIGHTS) as HighlightColor[];
