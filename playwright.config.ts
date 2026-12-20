import { defineConfig } from '@playwright/test';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '.env.test') });

const HEADLESS_CANDIDATES = [
  '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell',
  '/root/.cache/ms-playwright/chromium_headless_shell-1217/chrome-headless-shell-linux64/chrome-headless-shell',
];
const resolvedExecutablePath = HEADLESS_CANDIDATES.find((p) => fs.existsSync(p));
const chromiumLaunchOptions = resolvedExecutablePath
  ? { executablePath: resolvedExecutablePath, args: ['--no-sandbox', '--disable-dev-shm-usage'] }
  : { args: ['--no-sandbox', '--disable-dev-shm-usage'] };

export default defineConfig({
  testDir: './tests',
  timeout: 45000,
  retries: 0,
  reporter: 'list',
  workers: 4,

  expect: {
    toHaveScreenshot: {
      maxDiffPixelRatio: 0.02,
      animations: 'disabled',
    },
  },

  use: {
    baseURL: 'http://127.0.0.1:3000',
    headless: true,
    screenshot: 'only-on-failure',
    launchOptions: chromiumLaunchOptions,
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
      name: 'a11y',
      testMatch: ['**/tests/a11y/**/*.spec.ts'],
      use: { browserName: 'chromium' },
      timeout: 90000,
    },
    {
      name: 'sync',
      testMatch: ['**/tests/e2e/yt-multi-viewer-sync.spec.ts'],
      use: { browserName: 'chromium' },
      timeout: 90000,
    },
    {
      name: 'routes29',
      testMatch: ['**/tests/e2e/all-29-pages.spec.ts'],
      use: { browserName: 'chromium' },
      timeout: 120000,
    },
    {
      name: 'lowend',
      testMatch: ['**/tests/e2e/lowend-perf.spec.ts'],
      use: { browserName: 'chromium' },
      timeout: 90000,
    },
    {
      name: 'security',
      testMatch: ['**/tests/security/audit.spec.ts'],
      use: { browserName: 'chromium' },
      timeout: 90000,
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
    command: 'npm run dev',
    url: 'http://127.0.0.1:3000/health',
    reuseExistingServer: !process.env.CI,
    timeout: 90000,
  },
});
