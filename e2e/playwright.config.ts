import { defineConfig, devices } from '@playwright/test';

// Read by coverage.ts in the runner and every worker.
process.env.E2E_SUITE = 'static';

const PORT = Number(process.env.E2E_PORT) || 4281;
const isCI = !!process.env.CI;

// Static UI tests: frontend/src from a dependency-free server, /api mocked per page.
export default defineConfig({
  testDir: './tests',
  globalSetup: './global-setup.ts',
  globalTeardown: './global-teardown.ts',
  fullyParallel: true,
  workers: '75%', // the default, half the cores, takes longer than the CI job may
  forbidOnly: isCI,
  expect: { timeout: 10_000 }, // three pages at once leave each of them little of a CI runner
  retries: 0, // a flake is a defect: fixed or deleted, never retried
  reporter: isCI
    ? [
        ['github'],
        // JSON feeds the job summary (.github/actions/playwright-results); HTML is the failure artifact.
        ['json', { outputFile: 'reports/e2e-results.json' }],
        ['html', { open: 'never', outputFolder: 'playwright-report' }],
      ]
    : [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    // Without the film strip, which costs a fifth of the run; the page can still be looked at step by step.
    trace: { mode: 'retain-on-failure', screenshots: false, snapshots: true, sources: true },
    // page.route cannot see a service worker's fetches. Its rules are unit-tested (frontend/test/sw.test.js);
    // what opens without a network allows it and mocks the whole context (fixtures/road-test.ts).
    serviceWorkers: 'block',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'node serve.mjs',
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !isCI,
    env: { E2E_PORT: String(PORT) },
  },
});
