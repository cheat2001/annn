import type { PageColors } from '@/services/document/types';
import type { ReaderStyle } from '@/stores/settings';

type Named = Exclude<ReaderStyle['page'], 'auto' | 'custom'>;

export const PAGE_COLORS: Record<Named, PageColors> = {
  paper: { background: '#f3f4ef', ink: '#18211e', dark: false },
  white: { background: '#ffffff', ink: '#1a1a1a', dark: false },
  sepia: { background: '#f1e6ce', ink: '#3a2d1c', dark: false },
  mist: { background: '#d8dedb', ink: '#1d2523', dark: false },
  dusk: { background: '#363c3a', ink: '#dcddd3', dark: true },
  night: { background: '#111614', ink: '#c6cdc4', dark: true },
};

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const value = parseInt(hex.slice(at, at + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The contrast ratio of two colours, from 1 to 21, as WCAG defines it. */
export function contrast(a: string, b: string): number {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y) as [
    number,
    number,
  ];
  return (high + 0.05) / (low + 0.05);
}

export function pageColors(
  { page, customPage }: Pick<ReaderStyle, 'page' | 'customPage'>,
  darkTheme: boolean,
): PageColors {
  if (page === 'auto') return PAGE_COLORS[darkTheme ? 'night' : 'paper'];
  if (page !== 'custom') return PAGE_COLORS[page];
  // Whatever the page colour, choose the ink that can be read on it.
  const dark = contrast(customPage, '#ffffff') > contrast(customPage, '#111111');
  return { background: customPage, ink: dark ? '#f4f4ee' : '#141414', dark };
}
