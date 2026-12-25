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
const get = async (path: string, token?: string, scope = SCOPE) =>
  files.serveToolFile(
    new Request('http://app.test/', {
      headers: { host: 'app.test', ...(token ? { cookie: `ak_tool_statement-to-tally=${token}` } : {}) },
    }),
    'statement-to-tally',
    scope,
    path.split('/'),
  );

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

it('needs a valid, current ticket for this tool and this company', async () => {
  expect(await get('index.html')).toBeNull();
  expect(await get('index.html', await ticket({}, '-1s'))).toBeNull();
  expect(await get('index.html', await ticket({}, '1h', 'tool:other'))).toBeNull();
  expect(await get('index.html', await ticket({}, '1h', undefined, 'x'.repeat(40)))).toBeNull();
  expect(await get('index.html', await ticket(), '22222222-2222-4222-8222-222222222222')).toBeNull();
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
  expect(policy).toMatch(/connect-src app\.test\/tool-files\/ data: blob:;/);
  expect(policy).toContain("form-action 'none'");
});
