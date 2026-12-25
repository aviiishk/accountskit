import { join } from 'node:path';
import { loadEnvFile } from 'node:process';
import type { NextConfig } from 'next';
import { securityHeaders } from '@accountskit/auth/server';

const root = join(import.meta.dirname, '../..');
try {
  loadEnvFile(join(root, '.env')); // local development; hosted environments set real variables
} catch {
  /* no .env file */
}
const config: NextConfig = {
  transpilePackages: [
    '@accountskit/ui',
    '@accountskit/auth',
    '@accountskit/contracts',
    '@accountskit/design-tokens',
  ],
  poweredByHeader: false,
  turbopack: { root },
  outputFileTracingRoot: root,
  headers: async () => [{ source: '/:path*', headers: securityHeaders }],
};
export default config;
