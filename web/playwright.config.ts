import { defineConfig, devices } from '@playwright/test';

/**
 * Browser tests (Playwright). `npm run e2e` starts its own API on :5180 with a separate
 * `BookEase_E2E` database (migrated and seeded with the demo businesses) and a web dev server
 * on :4300, so your normal dev servers and data are left alone.
 *
 * Needs a built API (`dotnet build`) and LocalDB, or set E2E_SQL to another SQL Server.
 * Uses the installed Chrome by default (E2E_CHANNEL=msedge for Edge, or `npx playwright install chromium`
 * and E2E_CHANNEL=chromium). Set E2E_BASE_URL to test an already running site instead.
 */
const API_PORT = 5180;
const WEB_PORT = 4300;
const external = process.env['E2E_BASE_URL'];
const channel = process.env['E2E_CHANNEL'] ?? 'chrome';
const sql =
  process.env['E2E_SQL'] ??
  'Server=(localdb)\\MSSQLLocalDB;Database=BookEase_E2E;Trusted_Connection=True;TrustServerCertificate=True;MultipleActiveResultSets=False';

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env['CI'] ? 1 : 0,
  reporter: process.env['CI'] ? [['list'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: external ?? `http://localhost:${WEB_PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    locale: 'en-IN',
    timezoneId: 'Asia/Kolkata',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], channel: channel === 'chromium' ? undefined : channel } },
    {
      name: 'mobile',
      testMatch: '**/mobile.e2e.ts',
      use: { ...devices['Pixel 7'], channel: channel === 'chromium' ? undefined : channel },
    },
  ],
  webServer: external
    ? undefined
    : [
        {
          name: 'api',
          command: 'dotnet run --no-build --no-launch-profile',
          cwd: '../src/BookEase.Api',
          url: `http://localhost:${API_PORT}/health`,
          timeout: 180_000,
          reuseExistingServer: !process.env['CI'],
          stdout: 'ignore',
          stderr: 'pipe',
          env: {
            ASPNETCORE_ENVIRONMENT: 'Development',
            ASPNETCORE_URLS: `http://localhost:${API_PORT}`,
            ConnectionStrings__Default: sql,
            Hangfire__Enabled: 'false',
            Cors__AllowedOrigins__0: `http://localhost:${WEB_PORT}`,
            Notifications__PublicWebBaseUrl: `http://localhost:${WEB_PORT}`,
            Payments__PublicApiBaseUrl: `http://localhost:${API_PORT}`,
            Email__PickupDirectory: 'App_Data/mail-e2e',
            RateLimiting__AuthPermitPerMinute: '1000',
            RateLimiting__PublicPermitPerMinute: '5000',
            RateLimiting__BookingPermitPerMinute: '1000',
          },
        },
        {
          name: 'web',
          command: `npx ng serve --port ${WEB_PORT} --proxy-config e2e/proxy.e2e.json`,
          url: `http://localhost:${WEB_PORT}`,
          timeout: 240_000,
          reuseExistingServer: !process.env['CI'],
          stdout: 'ignore',
          stderr: 'pipe',
        },
      ],
});
