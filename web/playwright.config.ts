import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/globalSetup.ts',
  timeout: 60_000,
  workers: 1,
  use: { baseURL: 'http://localhost:5173' },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } }, testMatch: /(happy-path|engagement|trust|features2)\.spec\.ts/ },
    { name: 'phone', use: { ...devices['Pixel 7'] }, testMatch: /(happy-path|engagement|trust|features2)\.spec\.ts/ },
    { name: 'smoke', testMatch: /visual-smoke\.spec\.ts/ },
  ],
  webServer: [
    {
      command: 'cd ../server && npm run migrate && npm run start',
      url: 'http://localhost:3000/api/health',
      reuseExistingServer: true,
      env: { NODE_ENV: 'development', SMS_DRIVER: 'console', DATABASE_URL: 'postgres://spark:spark@localhost:5433/spark', REDIS_URL: 'redis://localhost:6380/2' },
    },
    { command: 'npm run dev', url: 'http://localhost:5173', reuseExistingServer: true },
  ],
});
