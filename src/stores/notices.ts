import { create } from 'zustand';
import { toPlatformError, type PlatformError } from '@/services/platform';

export interface Notice {
  id: number;
  text?: string;
  error?: PlatformError;
}

interface NoticesState {
  notices: Notice[];
  dismiss(id: number): void;
}

export const useNotices = create<NoticesState>()((set) => ({
  notices: [],
  dismiss: (id) =>
    set((state) => ({ notices: state.notices.filter((notice) => notice.id !== id) })),
}));

let nextId = 1;

function add(notice: Omit<Notice, 'id'>) {
  const id = nextId++;
  useNotices.setState((state) => ({
    notices: [...state.notices.slice(-3), { ...notice, id }],
  }));
  // Errors stay until dismissed; good news does not need an answer.
  if (!notice.error) setTimeout(() => useNotices.getState().dismiss(id), 4000);
}

export const notify = {
  say: (text: string) => add({ text }),
  error: (error: unknown) => add({ error: toPlatformError(error) }),
};
