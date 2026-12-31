import { defineConfig } from '@playwright/test'

/**
 * Browser tests run against the production build. `npx playwright install chromium` is all that is needed. Where that
 * download isn't possible, LASTLOCK_CHROMIUM can point at another Chromium, with LASTLOCK_CHROMIUM_ARGS as JSON.
 */
const executablePath = process.env.LASTLOCK_CHROMIUM

export default defineConfig({
  testDir: 'tests/browser',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: [['list']],
  timeout: 60_000,
  use: {
    baseURL: 'http://localhost:4173',
    viewport: { width: 1280, height: 720 },
    actionTimeout: 15_000,
    trace: 'retain-on-failure',
    launchOptions: executablePath
      ? { executablePath, args: JSON.parse(process.env.LASTLOCK_CHROMIUM_ARGS ?? '[]') as string[] }
      : {},
  },
  webServer: { command: 'npm run preview', url: 'http://localhost:4173', reuseExistingServer: true },
})
