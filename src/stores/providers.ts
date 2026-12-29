import { create } from 'zustand';
import { platform, type Provider } from '@/services/platform';

interface ProvidersState {
  providers: Provider[];
  loadProviders(): Promise<void>;
}

/** The AI providers the reader has added. Empty until they add one. */
export const useProviders = create<ProvidersState>()((set) => ({
  providers: [],
  async loadProviders() {
    set({ providers: await platform.listProviders() });
  },
}));
