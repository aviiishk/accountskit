/**
 * Proves that the release image and compose.yml work, on this computer: it builds the image, starts the production stack
 * behind Caddy with throwaway stand-ins for Supabase, and uses it in a real browser over https. It removes everything it
 * started. It cannot prove the hosted project, DNS or real certificates: see docs/runbooks/production-release.md.
 *
 *   node deploy/smoke.ts              needs Docker and Chrome
 *   node deploy/smoke.ts --no-build   uses the image of the last run
 */
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:https';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium, type Page } from '@playwright/test';
import pg from 'pg';
import { migrate, prepareRoles } from '../packages/database/src/index.ts';

const PORT = 18443;
const at = (name: string) => `https://${name}accountskit.test:${PORT}`;
const [site, appUrl, tools, admin, api] = ['', 'app.', 'tools.', 'admin.', 'api.'].map(at) as [
  string,
  string,
  string,
  string,
  string,
];
const secret = () => randomBytes(32).toString('hex');
const passwords = { ak_api: secret(), ak_worker: secret() };
const owner = secret();
const settings: Record<string, string> = {
  RELEASE: 'smoke',
  SMOKE_SECRET: owner,
  NEXT_PUBLIC_SITE_URL: site,
  NEXT_PUBLIC_APP_URL: appUrl,
  APP_ORIGIN: appUrl,
  TOOL_ORIGIN: tools,
  ADMIN_ORIGIN: admin,
  API_ORIGIN: api,
  DATABASE_URL: `postgres://ak_api:${passwords.ak_api}@db:5432/accountskit`,
  WORKER_DATABASE_URL: `postgres://ak_worker:${passwords.ak_worker}@db:5432/accountskit`,
  AUTH_URL: 'http://auth:9999',
  AUTH_ISSUER: 'http://auth.accountskit.test',
  AUTH_JWKS_URL: '',
  AUTH_PUBLISHABLE_KEY: 'sb_publishable_smoke',
  SIGNING_SECRET: secret(),
  TOOL_TICKET_SECRET: secret(),
  SUPABASE_STORAGE_URL: 'https://unused.test',
  SUPABASE_STORAGE_KEY: 'unused',
};
const FILE = '.local-files/smoke.env';
mkdirSync('.local-files', { recursive: true });
writeFileSync(
  FILE,
  Object.entries(settings)
    .map(([k, v]) => `${k}=${v}\n`)
    .join(''),
  { mode: 0o600 },
);

const compose = (args: string[], show = false) =>
  execFileSync(
    'docker',
    ['compose', '-f', 'deploy/compose.yml', '-f', 'deploy/compose.smoke.yml', '--env-file', FILE, ...args],
    { encoding: 'utf8', stdio: ['ignore', show ? 'inherit' : 'pipe', show ? 'inherit' : 'pipe'] },
  );
const published = (service: string, port: number) =>
  `127.0.0.1:${compose(['port', service, String(port)])
    .trim()
    .split(':')
    .pop()}`;

let failed = 0;
function check(what: string, ok: boolean, found: unknown = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}${ok ? '' : `  (${String(found).slice(0, 300)})`}`);
}

/** Like fetch, but finds the made-up names on this computer and accepts Caddy's own certificate. Follows no redirect. */
const get = (url: string, method = 'GET') =>
  new Promise<{ status: number; headers: Record<string, string>; text: string }>((done, fail) => {
    const { hostname, host, pathname } = new URL(url);
    const options = {
      ...{ host: '127.0.0.1', port: PORT, path: pathname, method, servername: hostname },
      ...{ headers: { host }, rejectUnauthorized: false, agent: false as const },
    };
    request(options, (res) => {
      let text = '';
      res.setEncoding('utf8').on('data', (d: string) => (text += d));
      res.on('end', () =>
        done({ status: res.statusCode!, headers: res.headers as Record<string, string>, text }),
      );
    })
      .on('error', fail)
      .end();
  });

async function use(page: Page) {
  // ---- addresses and headers
  const home = await get(site);
  check('website answers', home.status === 200, home.status);
  check('website links to the app', home.text.includes(appUrl));
  for (const [name, url] of [
    ['website', site],
    ['app', `${appUrl}/sign-in`],
    ['admin', `${admin}/sign-in`],
  ] as const) {
    const { status, headers: h } = await get(url);
    const safe =
      !!h['content-security-policy'] &&
      h['x-content-type-options'] === 'nosniff' &&
      /max-age/.test(h['strict-transport-security'] ?? '') &&
      !h['x-powered-by'] &&
      !h['server'];
    check(`${name} answers with safe headers`, status === 200 && safe, JSON.stringify({ status, ...h }));
  }
  const away = await get(`${appUrl}/companies`);
  const to = new URL(away.headers['location'] ?? '', appUrl);
  check(
    'a signed-out person is sent to sign in, on the public address',
    to.origin === appUrl && to.pathname === '/sign-in',
    to,
  );
  check('the tools address offers no sign-in', (await get(`${tools}/sign-in`)).status === 404);
  check('API: health answers', (await get(`${api}/api/v1/health/ready`)).status === 200);
  check('API: nothing else is open to the internet', (await get(`${api}/api/v1/me`)).text === 'Not found.');
  const billing = await get(`${api}/api/v1/webhooks/billing`, 'POST');
  check('API: billing is off', billing.status === 404, billing.status);

  // ---- a new customer, through the real pages
  const email = 'smoke@example.test';
  await page.goto(`${appUrl}/sign-up`);
  await page.getByLabel('Work email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('correct-horse-battery-9');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByRole('heading', { name: 'Check your email' }).waitFor();
  const mail = `http://${published('mail', 8025)}/api/v1`;
  let link = '';
  for (let i = 0; i < 20 && !link; i++) {
    await sleep(500);
    const { messages } = (await (await fetch(`${mail}/messages`)).json()) as { messages: { ID: string }[] };
    if (!messages[0]) continue;
    const { HTML } = (await (await fetch(`${mail}/message/${messages[0].ID}`)).json()) as { HTML: string };
    link = (/href="([^"]+)"/.exec(HTML)?.[1] ?? '').replaceAll('&amp;', '&');
  }
  check(
    'the confirmation email leads to the app',
    link.startsWith(`${appUrl}/auth/confirm`),
    link.split('?')[0],
  );
  await page.goto(link);
  await page.getByRole('button', { name: 'Confirm email' }).click();
  await page.getByLabel('Your name').fill('Smoke Test');
  await page.getByLabel('Workspace name').fill('Smoke books');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Company name').fill('Smoke Traders');
  await page.getByRole('button', { name: 'Finish setup' }).click();
  await page.getByRole('navigation', { name: 'Main' }).first().waitFor({ state: 'attached' });
  check('sign-up, confirmation and setup work', true);
  const cookies = await page.context().cookies();
  const session = cookies.filter((c) => c.name.startsWith('__Host-'));
  check(
    'session cookies are __Host-, Secure, HttpOnly and SameSite',
    session.length === 2 && session.every((c) => c.secure && c.httpOnly && c.sameSite === 'Lax'),
    cookies.map((c) => c.name),
  );

  // ---- a tool, on its own address
  await page.goto(`${appUrl}/tools/statement-to-tally`);
  const frame = page.frameLocator('iframe');
  await frame.locator('#pick').waitFor();
  await page.getByText('Opening the tool').waitFor({ state: 'detached' });
  const src = await page.locator('iframe').getAttribute('src');
  check('Statement to Tally opens on the tools address', !!src?.startsWith(tools), src?.split('?')[0]);
  const csv =
    'Date,Narration,Debit,Credit,Balance\n01/04/2026,Opening,,1000.00,1000.00\n02/04/2026,UPI MADE UP SHOP,250.00,,750.00\n03/04/2026,NEFT MADE UP CLIENT,,500.00,1250.00\n';
  await frame
    .locator('#file')
    .setInputFiles({ name: 'made-up.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await frame.locator('#balBadge').getByText('Balanced').waitFor();
  check('Statement to Tally reads a statement in the browser', true);
  await page.goto(`${appUrl}/tools/ledger-cleanup`);
  await page.locator('h1').first().waitFor();
  check('Ledger Cleanup opens', (await page.locator('h1').first().textContent())!.includes('Ledger'));

  // ---- a forged address must not help against the sign-up limit
  const answers = await page.evaluate(async () => {
    const all: number[] = [];
    for (let i = 0; i < 24; i++) {
      const r = await fetch('/api/auth/sign-up', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': `203.0.113.${i}` },
        body: JSON.stringify({ email: `many-${i}@example.test`, password: 'correct-horse-battery-9' }),
      });
      all.push(r.status);
    }
    return all;
  });
  check('a forged x-forwarded-for does not get around the limit', answers.at(-1) === 429, answers);
}

function inspect() {
  const list = (service: string) =>
    JSON.parse(
      execFileSync('docker', ['inspect', compose(['ps', '-q', service]).trim()], { encoding: 'utf8' }),
    )[0] as {
      Config: { Env: string[]; User: string };
      HostConfig: { ReadonlyRootfs: boolean; CapDrop: string[]; PortBindings: object };
      State: { Status: string };
      RestartCount: number;
    };
  for (const service of ['website', 'app', 'admin', 'api', 'worker']) {
    const c = list(service);
    const locked =
      c.Config.User === 'node' &&
      c.HostConfig.ReadonlyRootfs &&
      c.HostConfig.CapDrop.includes('ALL') &&
      !Object.keys(c.HostConfig.PortBindings ?? {}).length;
    check(
      `${service} runs, without rights, open ports or write access`,
      c.State.Status === 'running' && locked && !c.RestartCount,
    );
  }
  const has = (service: string, value: string) => list(service).Config.Env.some((e) => e.includes(value));
  const known: [string, string[]][] = [
    [passwords.ak_api, ['api']],
    [passwords.ak_worker, ['worker']],
    [settings['SIGNING_SECRET']!, ['api']],
    [settings['TOOL_TICKET_SECRET']!, ['api', 'app']],
  ];
  const wrong = known.flatMap(([value, may]) =>
    ['caddy', 'website', 'app', 'admin', 'api', 'worker'].filter((s) => has(s, value) !== may.includes(s)),
  );
  check('each program knows only its own secrets', !wrong.length, wrong);
  const programs = ['caddy', 'website', 'app', 'admin', 'api', 'worker'];
  const logs = compose(['logs', '--no-color', ...programs]);
  const secrets = [
    ...Object.values(passwords),
    ...[owner, settings['SIGNING_SECRET']!, settings['TOOL_TICKET_SECRET']!],
  ];
  const leaks = logs
    .split('\n')
    .filter((l) => secrets.some((x) => l.includes(x)) || /smoke@example|eyJ[\w-]{20}|token_hash=/.test(l))
    .map((l) => l.split(' ')[0]);
  check('no secret, email address or token in the logs', !leaks.length, [...new Set(leaks)]);
  check('the worker started', /"service":"worker","msg":"started"/.test(logs));
  check('no program logged an error', !/"level":"error"/.test(logs), /.*"level":"error".*/.exec(logs)?.[0]);
}

async function main() {
  if (!process.argv.includes('--no-build')) compose(['build', '--quiet', 'website'], true);
  compose(['up', '-d', '--wait', 'db', 'auth', 'mail']);
  const address = `postgres://postgres:${owner}@${published('db', 5432)}/accountskit`;
  await migrate(address);
  const db = new pg.Client({ connectionString: address });
  await db.connect();
  await prepareRoles(db, passwords);
  await db.end();
  compose(['up', '-d', '--wait', '--no-build']);
  const browser = await chromium.launch({
    ...(process.env['CI'] ? {} : { channel: 'chrome' }),
    args: [`--host-resolver-rules=MAP *.accountskit.test 127.0.0.1, MAP accountskit.test 127.0.0.1`],
  });
  try {
    const page = await (await browser.newContext({ ignoreHTTPSErrors: true })).newPage();
    page.setDefaultTimeout(30_000);
    await use(page);
  } finally {
    await browser.close();
  }
  inspect();
}

try {
  await main();
} catch (e) {
  failed++;
  console.error(`STOPPED: ${(e as Error).message.split('\n').slice(0, 6).join('\n')}`);
  try {
    console.error(compose(['ps', '-a', '--format', '{{.Service}} {{.Status}}']));
    console.error(compose(['logs', '--no-color', '--tail', '15']));
  } catch {
    /* Docker itself does not answer */
  }
} finally {
  compose(['down', '-v', '--remove-orphans']);
  rmSync(FILE, { force: true });
}
console.log(failed ? `\n${failed} FAILED` : '\nThe release works on this computer.');
process.exitCode = failed ? 1 : 0;
