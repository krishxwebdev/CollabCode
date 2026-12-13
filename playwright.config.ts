import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests/browser', fullyParallel: false, workers: 1, timeout: 60000,
  use: { baseURL: 'http://localhost:3071', channel: process.env.PLAYWRIGHT_CHANNEL ?? 'chrome',
    headless: true, viewport: { width: 1440, height: 1000 }, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  webServer: { command: 'node scripts/test-server.js', url: 'http://localhost:3071/api/health', timeout: 120000,
    reuseExistingServer: false },
  reporter: 'list',
});
