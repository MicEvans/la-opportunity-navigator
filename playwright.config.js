// Browser tests for the main flows. Run from the mockup folder:
//   npm run test:browser
// Public and mobile-menu tests run with no setup. Signed-in tests run only when the
// TEST_*_EMAIL and TEST_*_PASSWORD variables are set (see tests/browser/signed-in.spec.js).
const { defineConfig, devices } = require('@playwright/test');

module.exports = defineConfig({
  testDir: 'tests/browser',
  timeout: 45000,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:8080',
    trace: 'retain-on-failure'
  },
  webServer: {
    command: 'node tests/browser/serve.js 8080',
    url: 'http://localhost:8080/index.html',
    reuseExistingServer: true,
    timeout: 20000
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    // Chromium phone emulation (Safari/WebKit cannot run on Windows). Real iPhone checks stay manual.
    { name: 'phone', use: { ...devices['Pixel 7'] } }
  ]
});
