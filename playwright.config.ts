import { defineConfig, devices } from '@playwright/test';
import process from 'node:process';

// Phone browser tests run against the production build and server, so the
// service worker, font proxy and built bundle are the real ones.
const PORT = 3110;
const baseURL = `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: './e2e/phone',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  outputDir: 'test-results/phone',
  use: {
    baseURL,
    trace: 'retain-on-failure'
  },
  projects: [
    {
      name: 'iphone-webkit',
      use: { ...devices['iPhone 13'] }
    }
  ],
  webServer: {
    command: 'npm run build && npm start',
    url: `${baseURL}/api/health`,
    reuseExistingServer: false,
    timeout: 240_000,
    env: {
      ...(process.env as Record<string, string>),
      PORT: String(PORT),
      NODE_ENV: 'production'
    }
  }
});
