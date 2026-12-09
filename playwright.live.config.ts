import { defineConfig } from '@playwright/test'

// Runs e2e/live.spec.ts against a real TA-agents API (see README). Mock mode is off.
export default defineConfig({
  testDir: 'e2e',
  testMatch: /live(-profiles)?\.spec\.ts/,
  timeout: 120_000,
  workers: 1,
  use: { baseURL: 'http://localhost:5173' },
  webServer: {
    command: 'npm run dev -- --port 5173 --strictPort',
    url: 'http://localhost:5173',
    env: { VITE_TA_MOCK: '0', VITE_TA_API_URL: process.env.VITE_TA_API_URL ?? 'http://127.0.0.1:8000', TA_LIVE: '1' },
    reuseExistingServer: false,
    timeout: 60_000,
  },
})
