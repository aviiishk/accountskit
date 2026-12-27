import type { MetadataRoute } from 'next';
import { SITE, TOOLS } from '@/lib/content';

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    '',
    '/tools',
    ...TOOLS.map((t) => `/tools/${t.slug}`),
    '/features',
    '/security',
    '/pricing',
    '/about',
    '/contact',
    '/help',
  ].map((p) => ({ url: SITE + p }));
}
