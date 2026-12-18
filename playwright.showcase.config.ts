import fs from 'fs';
import { defineConfig } from '@playwright/test';

const HEADLESS_SHELL = '/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell';

export default defineConfig({
  testDir: './tests',
  testMatch: ['**/*.spec.ts'],
  timeout: 45000,
  retries: 0,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: process.env.TEST_BASE_URL || 'http://127.0.0.1:3000',
    headless: true,
    screenshot: 'only-on-failure',
    launchOptions: fs.existsSync(HEADLESS_SHELL)
      ? { executablePath: HEADLESS_SHELL }
      : undefined,
  },
});
