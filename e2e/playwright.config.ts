import { defineConfig, devices } from '@playwright/test'
import { config } from './src/config'

export default defineConfig({
  testDir: './src/tests',
  outputDir: config.testResultsDir,
  globalSetup: './src/stack/global-setup.ts',
  globalTeardown: './src/stack/global-teardown.ts',
  // The database and fake GitHub state are shared by the stack, so specs run
  // sequentially. Concurrency scenarios are exercised inside individual tests
  // using multiple isolated browser contexts.
  fullyParallel: false,
  workers: 1,
  forbidOnly: config.isCI,
  retries: config.isCI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [
    ['list'],
    ['html', { outputFolder: config.playwrightReportDir, open: 'never' }],
  ],
  use: {
    baseURL: config.frontendUrl,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    actionTimeout: 10_000,
    navigationTimeout: 30_000,
    launchOptions: { args: ['--disable-dev-shm-usage'] },
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 1000 } },
    },
  ],
})
