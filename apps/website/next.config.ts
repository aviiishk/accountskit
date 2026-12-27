import { join } from 'node:path';
import { loadEnvFile } from 'node:process';
import type { NextConfig } from 'next';

const root = join(import.meta.dirname, '../..');
try {
  loadEnvFile(join(root, '.env')); // local development; hosted environments set real variables
} catch {
  /* no .env file */
}
const app = process.env.NEXT_PUBLIC_APP_URL ?? ''; // lib/content.ts stops a build without it

// The pages are static, so they cannot carry a nonce, and Next.js needs its inline start-up script. The website has
// no sign-in, no cookies and no user content; the two apps, which do, use a strict nonce policy.
const policy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

const config: NextConfig = {
  agentRules: false, // no AGENTS.md files written into the project by `next dev`
  experimental: { agentUpgrade: false }, // the same
  transpilePackages: ['@accountskit/accounting', '@accountskit/ui', '@accountskit/design-tokens'],
  poweredByHeader: false,
  turbopack: { root },
  outputFileTracingRoot: root,
  images: { formats: ['image/avif', 'image/webp'] },
  redirects: async () =>
    ['sign-in', 'sign-up'].map((p) => ({ source: `/${p}`, destination: `${app}/${p}`, permanent: false })),
  headers: async () => [
    {
      source: '/:path*',
      headers: [
        { key: 'Content-Security-Policy', value: policy },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
        { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
      ],
    },
  ],
};
export default config;
