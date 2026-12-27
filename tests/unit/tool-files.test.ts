import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SignJWT } from 'jose';
import { afterAll, beforeAll, expect, it } from 'vitest';

const ROOT = join(process.cwd(), 'statement-to-tally');
const SECRET = 's'.repeat(40);
const SCOPE = '11111111-1111-4111-8111-111111111111';
const start = process.cwd();
let files: typeof import('../../apps/app/lib/tool-files.ts');
beforeAll(async () => {
  process.env['TOOL_TICKET_SECRET'] = SECRET;
  process.env['APP_ORIGIN'] = 'http://app.test';
  process.env['TOOL_ORIGIN'] = 'http://tools.test';
  process.chdir('apps/app'); // the customer app runs from its own folder
  files = await import('../../apps/app/lib/tool-files.ts');
});
afterAll(() => process.chdir(start));

const ticket = (claims: object = {}, exp = '1h', audience = 'tool:statement-to-tally', secret = SECRET) =>
  new SignJWT({ ws: 'w', co: SCOPE, ...claims })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject('user-1')
    .setAudience(audience)
    .setExpirationTime(exp)
    .sign(new TextEncoder().encode(secret));
const get = async (path: string, token = 'none', host = 'tools.test') =>
  files.serveToolFile(new Request(`http://${host}/`, { headers: { host } }), token, path.split('/'));

it('serves every file of Tool 01 unchanged, and adds one script to its page', async () => {
  const token = await ticket();
  const names = ['css', 'js', 'data', 'lib'].flatMap((d) =>
    readdirSync(join(ROOT, d), { recursive: true, withFileTypes: true })
      .filter((e) => e.isFile())
      .map((e) =>
        join(e.parentPath, e.name)
          .slice(ROOT.length + 1)
          .replaceAll('\\', '/'),
      ),
  );
  expect(names.length).toBeGreaterThan(20);
  for (const name of names) {
    const res = await get(name, token);
    expect(res?.status, name).toBe(200);
    expect(Buffer.from(await res!.arrayBuffer()).equals(readFileSync(join(ROOT, name))), name).toBe(true);
  }
  const page = await (await get('index.html', token))!.text();
  const added = page.match(/\n<script src="\/tool-bridge\.js" data-space="[0-9a-f]{24}"><\/script>/g);
  expect(added).toHaveLength(1);
  expect(page.replace(added![0]!, '')).toBe(readFileSync(join(ROOT, 'index.html'), 'utf8'));
});

it('needs a valid, current ticket for a known tool', async () => {
  expect(await get('index.html')).toBeNull();
  expect(await get('index.html', await ticket({}, '-1s'))).toBeNull();
  expect(await get('index.html', await ticket({}, '1h', 'tool:other'))).toBeNull();
  expect(await get('index.html', await ticket({}, '1h', undefined, 'x'.repeat(40)))).toBeNull();
});

it('separates storage by user and company', async () => {
  const space = async (token: string) =>
    /data-space="(\w+)"/.exec(await (await get('index.html', token))!.text())![1];
  const mine = await space(await ticket());
  expect(await space(await ticket({}, '2h'))).toBe(mine); // a later launch finds the same data
  expect(await space(await ticket({ co: '22222222-2222-4222-8222-222222222222' }))).not.toBe(mine);
});

it('serves tools only on their own origin, which offers nothing else', async () => {
  expect(await get('index.html', await ticket(), 'app.test')).toBeNull();
  const at = (host: string) => files.onToolHost(new Request('http://x/', { headers: { host } }));
  expect([at('tools.test'), at('app.test')]).toEqual([true, false]);
});

it('never serves tests, real statements or anything outside the tool', async () => {
  const token = await ticket();
  for (const p of [
    'tests/run-all.js',
    'tests/real/files.json',
    'package.json',
    'README.md',
    '../package.json',
    'js/../package.json',
    'lib/../../.env',
    'js/%2e%2e/package.json',
  ])
    expect(await get(p, token), p).toBeNull();
});

it('stops the page from contacting other sites and the platform API', async () => {
  const policy = (await get('index.html', await ticket()))!.headers.get('content-security-policy')!;
  expect(policy).toContain("default-src 'none'");
  expect(policy).toMatch(/connect-src http:\/\/tools\.test\/tool-files\/ data: blob:;/);
  expect(policy).toContain("form-action 'none'");
  expect(policy).toContain('frame-ancestors http://app.test;');
});

it('gives the invoice tool its reader and the shared libraries, and nothing else of Tool 01', async () => {
  const token = await ticket({}, '1h', 'tool:invoice-to-accounting');
  for (const name of ['reader.js', 'lib/pdf.min.js', 'lib/pdf.worker.min.js', 'lib/tesseract/worker.min.js'])
    expect((await get(name, token))?.status, name).toBe(200);
  expect(await (await get('index.html', token))!.text()).toContain('Pages of the document');
  for (const name of [
    'js/app/app.js',
    'lib/../js/app/app.js',
    'lib/xlsx.full.min.js',
    'reader.js/../../package.json',
  ])
    expect(await get(name, token), name).toBeNull();
});

it.each([
  'gst-reconciliation',
  'bank-reconciliation',
  'tds-assistant',
  'ledger-cleanup',
  'party-reconciliation',
  'duplicate-invoices',
  'trial-balance',
  'register-analyzer',
])('gives %s the spreadsheet reader and nothing of the others', async (slug) => {
  const token = await ticket({}, '1h', `tool:${slug}`);
  for (const name of ['reader.js', 'lib/xlsx.full.min.js'])
    expect((await get(name, token))?.status, name).toBe(200);
  expect((await get('index.html', token))?.status).toBe(200);
  for (const name of ['lib/pdf.min.js', 'js/app/app.js', 'lib/../js/app/app.js'])
    expect(await get(name, token), name).toBeNull();
});
