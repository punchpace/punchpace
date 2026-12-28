import { defineConfig, devices } from '@playwright/test';

// The end-to-end sync test (`npm run test:sync`): the built site on two devices against the Auth and database emulators,
// which scripts/sync-test.js starts. Its own config and port, so `npm run test:e2e` and CI skip it.
const PORT = 4175;

export default defineConfig({
  testDir: 'test/sync',
  fullyParallel: true, // each test has its own account
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: {
    ...devices['Pixel 7'],
    baseURL: `http://127.0.0.1:${PORT}/`,
    trace: 'retain-on-failure',
    launchOptions: { args: ['--mute-audio'] },
  },
  webServer: {
    command: `node scripts/serve.js --build --port ${PORT}`,
    url: `http://127.0.0.1:${PORT}/`,
    reuseExistingServer: false,
  },
});
