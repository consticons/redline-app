import { defineConfig } from '@playwright/test';

// Runs against the built app. WebGL runs in software here, so times are generous.
const port = 4179;
export default defineConfig({
  testDir: 'tests', timeout: 120_000, expect: { timeout: 40_000 }, workers: 2, fullyParallel: true, forbidOnly: true,
  use: { baseURL: `http://localhost:${port}` },
  projects: [
    { name: 'laptop', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, hasTouch: true } },
  ],
  webServer: { command: `vite preview --port ${port} --strictPort`, port, reuseExistingServer: false },
});
