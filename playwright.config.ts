import { defineConfig } from '@playwright/test';
import dotenv from 'dotenv';
import path from 'path';

// Test env vars load karo
dotenv.config({ path: path.resolve(__dirname, '.env.test') });

export default defineConfig({
  testDir: './tests',
  timeout: 30000,
  retries: 0,
  reporter: 'list',
  workers: 5,

  expect: {
    toHaveScreenshot: {
      maxDiffPixelRatio: 0.02,
      animations: 'disabled',
    },
  },

  use: {
    baseURL: 'http://localhost:3000',
    headless: true,
    screenshot: 'only-on-failure',
  },

  projects: [
    {
      // Visual regression tests — Chromium only, desktop (1440px) & mobile (390px)
      name: 'visual',
      testMatch: ['**/tests/visual/**/*.spec.ts'],
      use: {
        browserName: 'chromium',
        reducedMotion: 'reduce',
      },
      timeout: 60000,
    },
    {
      // Accessibility tests via @axe-core/playwright — Chromium only
      name: 'a11y',
      testMatch: ['**/tests/a11y/**/*.spec.ts'],
      use: {
        browserName: 'chromium',
      },
      timeout: 60000,
    },
    {
      // Auth + API tests �?" no browser, sirf HTTP requests
      name: 'api',
      testMatch: ['**/auth.spec.ts', '**/api.spec.ts', '**/stream.spec.ts', '**/load.spec.ts', '**/oauth.spec.ts', '**/webrtc.spec.ts', '**/scoring.spec.ts'],
      use: { browserName: 'chromium' },
    },
    {
      // Notification system tests �?" 5 workers, API + socket
      name: 'notifications',
      testMatch: ['**/notification.spec.ts'],
      use: { browserName: 'chromium' },
      timeout: 60000,
    },
    {
      // Frontend E2E tests �?" browser chahiye
      name: 'e2e',
      testMatch: ['**/app.spec.ts', '**/admin.spec.ts', '**/score.spec.ts', '**/score-flow.spec.ts', '**/oauth-e2e.spec.ts', '**/admin-flow.spec.ts', '**/ui-comprehensive.spec.ts'],
      use: { browserName: 'chromium' },
      timeout: 60000,
    },
    {
      // Full pre-live smoke (API + UI + stream/score alignment)
      name: 'full',
      testMatch: ['**/full-system.spec.ts'],
      use: { browserName: 'chromium' },
      timeout: 90000,
    },
    {
      // Desktop background notification test �?" headed browser, real FCM token
      name: 'desktop-notif',
      testMatch: ['**/desktop-notification.spec.ts'],
      use: { browserName: 'chromium', headless: false, permissions: ['notifications'] },
      timeout: 60000,
    },
  ],

  webServer: {
    command: 'npm run dev --workspace=packages/web',
    url: 'http://localhost:3000',
    reuseExistingServer: !process.env.CI,
    timeout: 90000,
  },
});
