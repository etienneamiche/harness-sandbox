import { defineConfig, devices } from '@playwright/test';

/** The critical paths, against the app built and served by `vite preview`. */
export default defineConfig({
  testDir: './e2e',
  forbidOnly: !!process.env.CI,
  use: { baseURL: 'http://localhost:5290' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'pnpm build && pnpm preview',
    url: 'http://localhost:5290',
    // Always the build: a dev server left running on the same port must not be tested instead.
    reuseExistingServer: false,
  },
});
