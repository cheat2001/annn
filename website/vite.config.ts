import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const from = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/** The icon is the app's own file, so there is only one of it. */
const icon: Plugin = {
  name: 'app-icon',
  generateBundle() {
    this.emitFile({
      type: 'asset',
      fileName: 'icon.svg',
      source: readFileSync(from('../public/icon.svg')),
    });
  },
};

export default defineConfig({
  root: from('.'),
  plugins: [icon],
  // Served under a policy that allows no scripts, and no inline styles or fonts.
  build: {
    outDir: from('./dist'),
    emptyOutDir: true,
    assetsInlineLimit: 0,
    rollupOptions: { external: ['/icon.svg'] },
  },
});
