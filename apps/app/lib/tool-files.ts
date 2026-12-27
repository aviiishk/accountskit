import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { jwtVerify } from 'jose';

const folder = (path: string) => resolve(/* turbopackIgnore: true */ process.cwd(), '../..', path);
const TOOL_01 = folder('statement-to-tally');
/** Where each hosted tool's files are, and which of them may be served. A new static tool is one more entry. */
export const hostedTools = new Map([
  [
    'statement-to-tally',
    [
      { root: TOOL_01, allow: /^(index\.html|(css|js|data|lib)\/[\w./-]+)$/ },
      // The typeface of the page around it, which tool-bridge.js asks for.
      { root: folder('packages/design-tokens/fonts'), allow: /^anek-latin\.woff2$/ },
    ],
  ],
  [
    // The page of this tool belongs to the app. The frame only reads and shows the documents.
    'invoice-to-accounting',
    [
      { root: folder('tools/document-reader'), allow: /^(index\.html|reader\.js)$/ },
      { root: TOOL_01, allow: /^lib\/(pdf(\.worker)?\.min\.js|tesseract\/[\w.-]+)$/ },
    ],
  ],
]);

/** Assistant tools have pages in the app, and read spreadsheets in a frame. */
for (const slug of [
  'gst-reconciliation',
  'bank-reconciliation',
  'tds-assistant',
  'ledger-cleanup',
  'party-reconciliation',
  'duplicate-invoices',
  'trial-balance',
  'register-analyzer',
])
  hostedTools.set(slug, [
    { root: folder('tools/sheet-reader'), allow: /^(index\.html|reader\.js)$/ },
    { root: TOOL_01, allow: /^lib\/xlsx\.full\.min\.js$/ },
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
const origin = (name: 'APP_ORIGIN' | 'TOOL_ORIGIN') => {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set`);
  return new URL(v);
};
/**
 * Hosted tools read files that strangers made, so they run on an origin of their own: the browser then keeps the tool
 * page away from the app's page, its storage and its session. This server answers on both hosts and offers only the
 * tools' files on the second one.
 */
export const toolOrigin = () => origin('TOOL_ORIGIN').origin;
export const onToolHost = (req: Request) =>
  (req.headers.get('x-forwarded-host') ?? req.headers.get('host')) === origin('TOOL_ORIGIN').host;
export const notHere = () => new Response('Not found.', { status: 404 });

/**
 * connect-src is the important line. The page that reads bank statements can fetch only the tools' own files: it
 * cannot contact another site, and it cannot call the AccountsKit API either.
 * WebAssembly and blob workers are for the bundled OCR engine.
 */
const toolPolicy = () =>
  `default-src 'none'; script-src 'self' 'wasm-unsafe-eval' blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src ${toolOrigin()}/tool-files/ data: blob:; frame-ancestors ${origin('APP_ORIGIN').origin}; base-uri 'none'; form-action 'none'; object-src 'none'`;

/**
 * Returns null for anything that is not an allowed file with a valid ticket. The ticket is part of the address, not a
 * cookie, so the tool's origin holds no credentials at all. It opens only the tool's program files.
 */
export async function serveToolFile(req: Request, ticket: string, path: string[]): Promise<Response | null> {
  const secret = process.env.TOOL_TICKET_SECRET;
  if (!secret || !onToolHost(req)) return null;
  const rel = path.join('/');
  let user: string, scope: unknown, slug: string;
  try {
    const { payload } = await jwtVerify(ticket, new TextEncoder().encode(secret), {
      algorithms: ['HS256'],
      requiredClaims: ['sub', 'exp', 'aud'],
    });
    user = payload.sub!;
    scope = payload.co ?? payload.ws;
    slug = String(payload.aud).replace(/^tool:/, '');
  } catch {
    return null;
  }
  const tool = hostedTools.get(slug)?.find((t) => t.allow.test(rel));
  if (!tool || rel.includes('..')) return null;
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
    'content-security-policy': toolPolicy(),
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
