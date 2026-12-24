import { randomUUID } from 'node:crypto';
import { SignJWT } from 'jose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ISSUER, startPlatform, type Platform } from './harness.ts';

let p: Platform;
beforeAll(async () => void (p = await startPlatform()));
afterAll(() => p.stop());

describe('authentication', () => {
  it('denies every protected route without a token', async () => {
    const id = randomUUID();
    const routes = p.app.routes.filter((r) => r.method !== 'ALL' && !/health|webhooks/.test(r.path));
    expect(routes.length).toBeGreaterThan(40);
    for (const r of routes) {
      const path = r.path.replace('/api/v1', '').replace(/:\w+/g, id);
      const res = await p.raw(path, { method: r.method });
      expect([r.method, r.path, res.status]).toEqual([r.method, r.path, 401]);
    }
  });
  it('rejects forged, expired, foreign and unsigned tokens', async () => {
    const u = { id: randomUUID(), email: 'x@example.test', aal: 'aal1' as const };
    const make = (o: { iss?: string; aud?: string; exp?: number; secret?: string }) =>
      new SignJWT({ email: u.email })
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject(u.id)
        .setIssuer(o.iss ?? ISSUER)
        .setAudience(o.aud ?? 'authenticated')
        .setExpirationTime(o.exp ?? Math.floor(Date.now() / 1000) + 60)
        .sign(new TextEncoder().encode(o.secret ?? 'test-jwt-secret-test-jwt-secret-test'));
    const status = async (t: string) =>
      (await p.raw('/me', { headers: { authorization: `Bearer ${t}` } })).status;
    expect(await status(await make({}))).toBe(200); // the helper itself makes good tokens
    expect(await status(await make({ secret: 'another-secret-another-secret-another' }))).toBe(401);
    expect(await status(await make({ exp: 1_000_000_000 }))).toBe(401);
    expect(await status(await make({ iss: 'http://evil.test' }))).toBe(401);
    expect(await status(await make({ aud: 'anon' }))).toBe(401);
    const part = (v: object) => Buffer.from(JSON.stringify(v)).toString('base64url');
    expect(
      await status(
        `${part({ alg: 'none' })}.${part({ sub: u.id, email: u.email, aud: 'authenticated', iss: ISSUER, exp: 9_999_999_999 })}.`,
      ),
    ).toBe(401);
    expect(await status('junk')).toBe(401);
  });
  it('returns the stable error envelope with a request id', async () => {
    const res = await p.raw('/me', { headers: { 'x-request-id': 'client-request-1' } });
    expect(res.body).toEqual({
      error: {
        code: 'UNAUTHENTICATED',
        message: expect.any(String),
        requestId: 'client-request-1',
        details: null,
      },
    });
    expect(res.headers.get('x-request-id')).toBe('client-request-1');
    expect(res.headers.get('cache-control')).toBe('no-store');
  });
  it('limits how fast one user can call the API', async () => {
    const q = await startPlatform({ rateLimit: 5 });
    const u = await q.user('fast');
    const codes = [];
    for (let i = 0; i < 6; i++) codes.push((await q.call(u, 'GET', '/me')).status);
    expect(codes).toEqual([200, 200, 200, 200, 429, 429]);
    await q.stop();
  });
  it('never logs tokens or email addresses', async () => {
    const u = await p.user('quiet');
    expect(p.logs.length).toBeGreaterThan(0);
    expect(p.logs.join('\n')).not.toContain(u.email);
    expect(p.logs.join('\n')).not.toMatch(/Bearer|eyJ/);
  });
});
