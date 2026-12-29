import { defineConfig, devices } from '@playwright/test';

/** Interface tests in a plain browser. WebKit is the closest match to the macOS and Linux webviews. */
export default defineConfig({
  testDir: 'tests/ui',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  use: { baseURL: 'http://localhost:1421' },
  projects: [
    { name: 'webkit', use: devices['Desktop Safari'] },
    { name: 'chromium', use: devices['Desktop Chrome'] },
  ],
  webServer: {
    command: 'pnpm exec vite build && pnpm exec vite preview --port 1421 --strictPort',
    port: 1421,
    reuseExistingServer: false,
  },
});
