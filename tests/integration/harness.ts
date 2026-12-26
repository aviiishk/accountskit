import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SignJWT } from 'jose';
import pg from 'pg';
import { createApp } from '../../apps/api/src/app.ts';
import { loadApiConfig } from '../../packages/config/src/index.ts';
import type { CustomerRole, PlatformRole } from '../../packages/contracts/src/index.ts';
import { createPool } from '../../packages/database/src/index.ts';
import { localStorage } from '../../packages/files/src/index.ts';
import {
  adapters as noAdapters,
  signedJsonProvider,
  type IntegrationAdapter,
  type Mailer,
} from '../../packages/integrations/src/index.ts';
import { createHandlers } from '../../packages/jobs/src/index.ts';
import { createLogger } from '../../packages/observability/src/index.ts';

export const ADMIN_URL =
  process.env['TEST_ADMIN_DATABASE_URL'] ?? 'postgres://postgres:local-dev-only@127.0.0.1:55432/postgres';
export const TEMPLATE = 'ak_test_template';
export const PASSWORDS = { ak_api: 'local-dev-only-api', ak_worker: 'local-dev-only-worker' };
export function databaseUrl(role: 'postgres' | keyof typeof PASSWORDS, name: string): string {
  const u = new URL(ADMIN_URL);
  if (role !== 'postgres') [u.username, u.password] = [role, PASSWORDS[role]];
  u.pathname = '/' + name;
  return u.href;
}

const JWT_SECRET = 'test-jwt-secret-test-jwt-secret-test';
export const WEBHOOK_SECRET = 'test-webhook-secret-test-webhook-secret';
export const ISSUER = 'http://auth.test';

export interface TestUser {
  id: string;
  email: string;
  aal: 'aal1' | 'aal2';
}
export interface Reply {
  status: number;
  body: any;
  headers: Headers;
}

export async function startPlatform(
  options: {
    supportAccess?: boolean;
    adapters?: ReadonlyMap<string, IntegrationAdapter>;
    rateLimit?: number;
    storageMb?: number;
    mailer?: Mailer;
    /** Checks tokens as a hosted project does, with public keys from this address, instead of the shared secret. */
    jwksUrl?: string;
  } = {},
) {
  const name = `ak_test_${randomBytes(6).toString('hex')}`;
  const root = new pg.Client({ connectionString: ADMIN_URL });
  await root.connect();
  await root.query(`create database ${name} template ${TEMPLATE}`);
  const owner = createPool(databaseUrl('postgres', name), 3);
  const pool = createPool(databaseUrl('ak_api', name), 10);
  const workerPool = createPool(databaseUrl('ak_worker', name), 10);
  const dir = await mkdtemp(join(tmpdir(), 'ak-files-'));
  const storage = localStorage(dir);
  const logs: string[] = [];
  const logger = createLogger('test', { write: (l) => logs.push(l) });
  const config = loadApiConfig({
    DATABASE_URL: databaseUrl('ak_api', name),
    ...(options.jwksUrl ? { AUTH_JWKS_URL: options.jwksUrl } : { AUTH_JWT_SECRET: JWT_SECRET }),
    AUTH_ISSUER: ISSUER,
    SIGNING_SECRET: 's'.repeat(40),
    TOOL_TICKET_SECRET: 't'.repeat(40),
    APP_ORIGIN: 'http://app.test',
    SUPPORT_ACCESS_ENABLED: String(options.supportAccess ?? false),
    BILLING_WEBHOOK_SECRET: WEBHOOK_SECRET,
    WORKSPACE_STORAGE_MB: String(options.storageMb ?? 1024),
  });
  const app = createApp({
    config,
    pool,
    storage,
    logger,
    billing: signedJsonProvider(WEBHOOK_SECRET),
    mailer: options.mailer ?? null,
    rateLimit: options.rateLimit ?? 100_000,
  });

  const token = (u: TestUser, claims: Record<string, unknown> = {}, secret = JWT_SECRET) =>
    new SignJWT({
      email: u.email,
      aal: u.aal,
      role: 'authenticated',
      ...(u.aal === 'aal2' && { amr: [{ method: 'totp', timestamp: Math.floor(Date.now() / 1000) }] }),
      ...claims,
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(u.id)
      .setIssuer(ISSUER)
      .setAudience('authenticated')
      .setExpirationTime('5m')
      .sign(new TextEncoder().encode(secret));

  async function raw(path: string, init: RequestInit): Promise<Reply> {
    const res = await app.request('/api/v1' + path, init);
    const text = await res.text();
    let body: unknown = text;
    try {
      body = JSON.parse(text);
    } catch {
      /* not JSON */
    }
    return { status: res.status, body, headers: res.headers };
  }
  async function call(u: TestUser, method: string, path: string, json?: unknown): Promise<Reply> {
    return raw(path, {
      method,
      headers: {
        authorization: `Bearer ${await token(u)}`,
        ...(json === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(json === undefined ? {} : { body: JSON.stringify(json) }),
    });
  }
  async function user(label: string): Promise<TestUser> {
    const u: TestUser = {
      id: randomUUID(),
      email: `${label}-${randomBytes(3).toString('hex')}@example.test`,
      aal: 'aal1',
    };
    const r = await call(u, 'GET', '/me');
    if (r.status !== 200) throw new Error(JSON.stringify(r.body));
    return u;
  }
  async function operator(role: PlatformRole): Promise<TestUser> {
    const u = await user(role);
    await owner.query(
      "insert into ak.platform_assignments (user_id, role_key, reason) values ($1, $2, 'test setup')",
      [u.id, role],
    );
    return { ...u, aal: 'aal2' };
  }
  const COMPANY = { countryCode: 'IN', currency: 'INR', timezone: 'Asia/Kolkata', fyStartMonth: 4 };
  async function workspace(label: string) {
    const admin = await user(`${label}-owner`);
    const ws = (await call(admin, 'POST', '/workspaces', { name: `${label} workspace` })).body.id as string;
    const company = (
      await call(admin, 'POST', `/workspaces/${ws}/companies`, { ...COMPANY, name: `${label} Company` })
    ).body.id as string;
    return { id: ws, owner: admin, company };
  }
  async function join_(ws: { id: string; owner: TestUser }, role: CustomerRole): Promise<TestUser> {
    const u = await user(role);
    const inv = await call(ws.owner, 'POST', `/workspaces/${ws.id}/invitations`, { email: u.email, role });
    const accepted = await call(u, 'POST', '/invitations/accept', {
      token: String(inv.body.url).split('#')[1],
    });
    if (accepted.status !== 200) throw new Error(JSON.stringify(accepted.body));
    return u;
  }
  async function memberId(ws: { id: string; owner: TestUser }, u: TestUser): Promise<string> {
    return (await call(ws.owner, 'GET', `/workspaces/${ws.id}/members`)).body.find(
      (m: { userId: string }) => m.userId === u.id,
    ).id;
  }
  async function upload(
    u: TestUser,
    ws: string,
    companyId: string | null,
    fileName = 'notes.csv',
    content: string | Uint8Array = 'a,b\n1,2\n',
  ) {
    const form = new FormData();
    form.set('file', new File([content as Uint8Array<ArrayBuffer> | string], fileName));
    if (companyId) form.set('companyId', companyId);
    return raw(`/workspaces/${ws}/files`, {
      method: 'POST',
      headers: { authorization: `Bearer ${await token(u)}` },
      body: form,
    });
  }
  const handlers = createHandlers({
    pool: workerPool,
    storage,
    adapters: options.adapters ?? noAdapters,
    fileRetentionDays: 30,
  });
  async function stop() {
    await Promise.all([owner.end(), pool.end(), workerPool.end()]);
    await root.query(`drop database ${name} with (force)`);
    await root.end();
    await rm(dir, { recursive: true, force: true });
  }
  return {
    app,
    owner,
    pool,
    workerPool,
    storage,
    logs,
    logger,
    handlers,
    token,
    raw,
    call,
    user,
    operator,
    workspace,
    join: join_,
    memberId,
    upload,
    stop,
    COMPANY,
  };
}
export type Platform = Awaited<ReturnType<typeof startPlatform>>;
