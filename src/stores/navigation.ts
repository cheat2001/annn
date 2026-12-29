import { create } from 'zustand';

export type View = 'library' | 'settings';

interface NavigationState {
  view: View;
  /** The book being read, which covers everything else. */
  reading: number | null;
  go(view: View): void;
  read(bookId: number): void;
  closeBook(): void;
}

export const useNavigation = create<NavigationState>()((set) => ({
  view: 'library',
  reading: null,
  go: (view) => set({ view, reading: null }),
  read: (reading) => set({ reading }),
  closeBook: () => set({ reading: null }),
}));
