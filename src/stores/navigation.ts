import { create } from 'zustand';

export type View = 'library' | 'notes' | 'words' | 'history' | 'settings';

interface NavigationState {
  view: View;
  /** The book being read, which covers everything else. */
  reading: number | null;
  /** Where to open it, when not where the reader left off. */
  location: string | null;
  go(view: View): void;
  read(bookId: number, location?: string): void;
  closeBook(): void;
}

export const useNavigation = create<NavigationState>()((set) => ({
  view: 'library',
  reading: null,
  location: null,
  go: (view) => set({ view, reading: null }),
  read: (reading, location) => set({ reading, location: location ?? null }),
  closeBook: () => set({ reading: null, location: null }),
}));
