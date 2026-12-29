import { create } from 'zustand';

export type View = 'library' | 'settings';

interface NavigationState {
  view: View;
  go(view: View): void;
}

export const useNavigation = create<NavigationState>()((set) => ({
  view: 'library',
  go: (view) => set({ view }),
}));
