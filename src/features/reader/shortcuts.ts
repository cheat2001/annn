import type { MessageKey } from '@/i18n';

export type Action =
  | 'next'
  | 'previous'
  | 'back'
  | 'contents'
  | 'search'
  | 'style'
  | 'notes'
  | 'bookmark'
  | 'assistant'
  | 'aloud'
  | 'light'
  | 'lightPanel'
  | 'desk'
  | 'deep'
  | 'focus'
  | 'ruler'
  | 'guideUp'
  | 'guideDown'
  | 'larger'
  | 'smaller'
  | 'hide'
  | 'fullscreen'
  | 'help'
  | 'close';

interface Shortcut {
  action: Action;
  /** `event.key` values. A leading `mod+` means Command on a Mac, Control elsewhere. */
  keys: string[];
  shown: string;
}

const MOD = navigator.userAgent.includes('Mac') ? '⌘' : 'Ctrl+';

export const SHORTCUTS: Shortcut[] = [
  { action: 'next', keys: ['ArrowRight', 'PageDown', ' '], shown: '→  Space' },
  {
    action: 'previous',
    keys: ['ArrowLeft', 'PageUp', 'shift+ '],
    shown: '←  Shift+Space',
  },
  { action: 'back', keys: ['Backspace'], shown: 'Backspace' },
  { action: 'contents', keys: ['c'], shown: 'C' },
  { action: 'search', keys: ['/', 'mod+f'], shown: `/  ${MOD}F` },
  { action: 'style', keys: ['t'], shown: 'T' },
  { action: 'notes', keys: ['n'], shown: 'N' },
  { action: 'bookmark', keys: ['b'], shown: 'B' },
  { action: 'assistant', keys: ['a'], shown: 'A' },
  { action: 'aloud', keys: ['p'], shown: 'P' },
  { action: 'light', keys: ['l'], shown: 'L' },
  { action: 'lightPanel', keys: ['shift+l'], shown: 'Shift+L' },
  { action: 'desk', keys: ['d'], shown: 'D' },
  { action: 'deep', keys: ['z'], shown: 'Z' },
  { action: 'focus', keys: ['o'], shown: 'O' },
  { action: 'ruler', keys: ['r'], shown: 'R' },
  { action: 'guideUp', keys: ['ArrowUp'], shown: '↑' },
  { action: 'guideDown', keys: ['ArrowDown'], shown: '↓' },
  { action: 'larger', keys: ['+', '=', 'mod+=', 'mod++'], shown: '+' },
  { action: 'smaller', keys: ['-', 'mod+-'], shown: '−' },
  { action: 'hide', keys: ['h'], shown: 'H' },
  { action: 'fullscreen', keys: ['f'], shown: 'F' },
  { action: 'help', keys: ['?'], shown: '?' },
  { action: 'close', keys: ['Escape'], shown: 'Esc' },
];

export const label = (action: Action) => `shortcuts.${action}` as MessageKey;

type KeyLike = Pick<
  KeyboardEvent,
  'key' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'target'
>;

export function actionFor(event: KeyLike): Action | null {
  // `target` can come from a chapter's own document, where instanceof would fail.
  const field = (event.target as Element | null)?.closest?.(
    'input:not([type=range]), textarea, select, [contenteditable]',
  );
  if (field && event.key !== 'Escape') return null;
  // A focused button or slider needs these keys for itself.
  const control = (event.target as Element | null)?.closest?.('button, a, input');
  if (control && [' ', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return null;
  if (event.altKey) return null;
  const mod = event.metaKey || event.ctrlKey;
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  const find = (name: string) =>
    SHORTCUTS.find(({ keys }) => keys.includes(`${mod ? 'mod+' : ''}${name}`))?.action;
  // Shift matters only where a shortcut names it, so Caps Lock and "?" still work.
  return (event.shiftKey && find(`shift+${key}`)) || find(key) || null;
}
