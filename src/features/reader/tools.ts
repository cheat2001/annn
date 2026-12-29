import {
  Bookmark,
  BookOpen,
  NotebookPen,
  EyeOff,
  Flame,
  Headphones,
  Keyboard,
  LampDesk,
  Maximize,
  MessageCircleQuestionMark,
  Search,
  Target,
  TableOfContents,
  Type,
  type LucideIcon,
} from 'lucide-react';
import type { MessageKey } from '@/i18n';
import type { Action } from './shortcuts';

export type Tool =
  | 'contents'
  | 'notes'
  | 'assistant'
  | 'bookmark'
  | 'aloud'
  | 'search'
  | 'style'
  | 'lightPanel'
  | 'desk'
  | 'deep'
  | 'focus'
  | 'help'
  | 'hide'
  | 'fullscreen';

interface ToolButton {
  name: Tool & Action;
  label: MessageKey;
  icon: LucideIcon;
  /** Opens a panel, so the button shows whether it is open. */
  panel?: boolean;
}

export const TOOLS: ToolButton[] = [
  { name: 'contents', label: 'reader.contents', icon: TableOfContents, panel: true },
  { name: 'notes', label: 'notes.title', icon: NotebookPen, panel: true },
  { name: 'bookmark', label: 'bookmark.add', icon: Bookmark },
  {
    name: 'assistant',
    label: 'assistant.title',
    icon: MessageCircleQuestionMark,
    panel: true,
  },
  { name: 'aloud', label: 'aloud.title', icon: Headphones },
  { name: 'search', label: 'search.title', icon: Search, panel: true },
  { name: 'style', label: 'style.title', icon: Type, panel: true },
  { name: 'lightPanel', label: 'light.title', icon: LampDesk, panel: true },
  { name: 'desk', label: 'desk.title', icon: BookOpen },
  { name: 'focus', label: 'focus.title', icon: Target, panel: true },
  { name: 'deep', label: 'deep.title', icon: Flame },
  { name: 'help', label: 'shortcuts.title', icon: Keyboard },
  { name: 'hide', label: 'reader.hide', icon: EyeOff },
  { name: 'fullscreen', label: 'reader.fullscreen', icon: Maximize },
];
