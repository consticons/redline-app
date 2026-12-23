import { defineConfig } from '@playwright/test';

// Runs against the built app. WebGL runs in software here, so times are generous.
const port = 4179, connected = 4180;
// The same app a second time, connected to a Supabase that does not exist. The
// tests answer in its place (tests/fake-supabase.js). With TEST_SUPABASE_URL it is
// a real one, and accounts.spec.js runs against that.
const { TEST_SUPABASE_URL = 'http://supabase.test', TEST_SUPABASE_KEY = 'sb_publishable_test' } = process.env;
export default defineConfig({
  testDir: 'tests', timeout: 120_000, expect: { timeout: 40_000 }, workers: 2, fullyParallel: true, forbidOnly: true,
  use: { baseURL: `http://localhost:${port}` },
  projects: [
    { name: 'laptop', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, hasTouch: true } },
  ],
  // Two previews of one project side by side, hence --bypass-lock.
  webServer: [
    { command: `vite preview --port ${port} --strictPort --bypass-lock`, port, reuseExistingServer: false },
    { command: `vite build --outDir dist-connected && vite preview --outDir dist-connected --port ${connected} --strictPort --bypass-lock`, port: connected, reuseExistingServer: false,
      env: { VITE_SUPABASE_URL: TEST_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY: TEST_SUPABASE_KEY } },
  ],
});
