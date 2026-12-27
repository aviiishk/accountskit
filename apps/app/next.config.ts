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
const TOOL = '../../statement-to-tally';
const config: NextConfig = {
  agentRules: false, // no AGENTS.md files written into the project by `next dev`
  experimental: { agentUpgrade: false }, // the same
  transpilePackages: [
    '@accountskit/accounting',
    '@accountskit/ui',
    '@accountskit/auth',
    '@accountskit/config',
    '@accountskit/contracts',
    '@accountskit/design-tokens',
  ],
  devIndicators: { position: 'bottom-right' }, // at the bottom left it covers the name of the person
  poweredByHeader: false,
  turbopack: { root },
  outputFileTracingRoot: root,
  outputFileTracingIncludes: {
    '/tool-files/**': [
      `${TOOL}/index.html`,
      `${TOOL}/css/**`,
      `${TOOL}/js/**`,
      `${TOOL}/data/**`,
      `${TOOL}/lib/**`,
      '../../tools/document-reader/**',
      '../../tools/sheet-reader/**',
      '../../packages/design-tokens/fonts/**',
    ],
  },
  headers: async () => [{ source: '/:path*', headers: securityHeaders }],
};
export default config;
