import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { jwtVerify } from 'jose';

/** Where each hosted tool's files are, and which of them may be served. A new static tool is one more line. */
export const hostedTools = new Map([
  [
    'statement-to-tally',
    {
      root: resolve(/* turbopackIgnore: true */ process.cwd(), '../../statement-to-tally'),
      allow: /^(index\.html|(css|js|data|lib)\/[\w./-]+)$/,
    },
  ],
]);

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.gz': 'application/gzip',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
};
const secure = process.env.NODE_ENV === 'production';
const cookieName = (slug: string) => `${secure ? '__Secure-' : ''}ak_tool_${slug}`;
export const ticketCookie = (slug: string, path: string, ticket: string) =>
  `${cookieName(slug)}=${ticket}; Path=${path}; HttpOnly; SameSite=Strict; Max-Age=28800${secure ? '; Secure' : ''}`;

/**
 * connect-src is the important line. The page that reads bank statements can fetch only the tools' own files: it
 * cannot contact another site, and it cannot call the AccountsKit API either.
 * WebAssembly and blob workers are for the bundled OCR engine.
 */
const toolPolicy = (host: string) =>
  `default-src 'none'; script-src 'self' 'wasm-unsafe-eval' blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src ${host}/tool-files/ data: blob:; frame-ancestors 'self'; base-uri 'none'; form-action 'none'; object-src 'none'`;

/** Returns null for anything that is not an allowed file with a valid ticket. */
export async function serveToolFile(
  req: Request,
  slug: string,
  scope: string,
  path: string[],
): Promise<Response | null> {
  const tool = hostedTools.get(slug);
  const rel = path.join('/');
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? '';
  if (!/^[\w.-]+(:\d+)?$/.test(host) || !tool || !tool.allow.test(rel) || rel.includes('..')) return null;
  const token = (req.headers.get('cookie') ?? '')
    .split(/; */)
    .find((c) => c.startsWith(cookieName(slug) + '='))
    ?.split('=')[1];
  const secret = process.env.TOOL_TICKET_SECRET;
  if (!token || !secret) return null;
  let user: string;
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), {
      algorithms: ['HS256'],
      audience: `tool:${slug}`,
      requiredClaims: ['sub', 'exp'],
    });
    if ((payload.co ?? payload.ws) !== scope) return null;
    user = payload.sub!;
  } catch {
    return null;
  }
  const file = join(/* turbopackIgnore: true */ tool.root, rel);
  if (!file.startsWith(tool.root + sep)) return null;
  let data: Uint8Array;
  try {
    data = await readFile(/* turbopackIgnore: true */ file);
  } catch {
    return null;
  }
  const headers = new Headers({
    'content-type': TYPES[extname(rel)] ?? 'application/octet-stream',
    'content-security-policy': toolPolicy(host),
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'cache-control': 'private, max-age=0, must-revalidate',
  });
  if (rel === 'index.html') {
    // The only change to the tool: one script before its own, which separates storage by user and company.
    const space = createHash('sha256').update(`${user}:${scope}`).digest('hex').slice(0, 24);
    data = Buffer.from(
      Buffer.from(data)
        .toString('utf8')
        .replace('<head>', `<head>\n<script src="/tool-bridge.js" data-space="${space}"></script>`),
      'utf8',
    );
  }
  const etag = `"${createHash('sha256').update(data).digest('hex').slice(0, 32)}"`;
  headers.set('etag', etag);
  if (req.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers });
  return new Response(data as Uint8Array<ArrayBuffer>, { headers });
}
