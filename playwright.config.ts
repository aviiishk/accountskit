import { loadEnvFile } from 'node:process';
import { defineConfig } from '@playwright/test';

try {
  loadEnvFile('.env');
} catch {
  /* CI sets real variables */
}
// Needs `npm run stack:up`, `npm run db:migrate` and `npm run build` first. Servers that already run are reused.
const server = (command: string, url: string, env: Record<string, string> = {}) => ({
  command,
  url,
  env,
  reuseExistingServer: !process.env['CI'],
  timeout: 60_000,
});
const node = 'node --env-file-if-exists=.env';
export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: '.local-files/e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  forbidOnly: !!process.env['CI'],
  fullyParallel: true,
  workers: 3, // each test drives a full browser; more than this starves an 8-core laptop
  reporter: process.env['CI'] ? [['list'], ['github']] : [['list']],
  use: {
    baseURL: 'http://localhost:3001',
    viewport: { width: 1360, height: 860 },
    actionTimeout: 15_000, // a step that cannot be done fails there, instead of using up the time of the whole test
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    ...(process.env['CI'] ? {} : { channel: 'chrome' }),
  },
  webServer: [
    server(`${node} apps/api/src/main.ts`, 'http://127.0.0.1:4000/api/v1/health/ready', {
      SUPPORT_ACCESS_ENABLED: 'true', // off by default; the integration tests check that it then refuses
      SMTP_URL: 'smtp://127.0.0.1:11025', // the local mailbox
      EMAIL_FROM: 'AccountsKit (local) <no-reply@accountskit.localhost>',
    }),
    server('npm start -w @accountskit/app', 'http://localhost:3001/sign-in'),
    server('npm start -w @accountskit/admin', 'http://localhost:3002/sign-in'),
    server('npm start -w @accountskit/website', 'http://localhost:3000'),
  ],
});
