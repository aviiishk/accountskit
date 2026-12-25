import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { exportJWK, generateKeyPair, SignJWT, type CryptoKey } from 'jose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ISSUER, startPlatform, type Platform, type TestUser } from './harness.ts';

/** A hosted project signs with ES256 and publishes the public key. The key pairs here exist only for this test. */
let p: Platform;
let server: Server;
let current: CryptoKey;
let previous: CryptoKey;
let stranger: CryptoKey;
let u: TestUser;
const OLD_SECRET = 'an-old-shared-secret-an-old-shared-secret';
let publicKeyText: string;

beforeAll(async () => {
  const [a, b, c] = await Promise.all([1, 2, 3].map(() => generateKeyPair('ES256')));
  [current, previous, stranger] = [a!.privateKey, b!.privateKey, c!.privateKey];
  const publish = async (key: CryptoKey, kid: string) => ({
    ...(await exportJWK(key)),
    kid,
    alg: 'ES256',
    use: 'sig',
  });
  const keys = [await publish(a!.publicKey, 'current'), await publish(b!.publicKey, 'previous')];
  publicKeyText = JSON.stringify(keys[0]);
  server = createServer((_req, res) => {
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ keys }));
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  p = await startPlatform({
    jwksUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}/.well-known/jwks.json`,
  });
  u = { id: crypto.randomUUID(), email: 'es256@example.test', aal: 'aal1' };
});
afterAll(async () => {
  await p.stop();
  server.close();
});

const make = (
  o: {
    key?: CryptoKey | Uint8Array;
    alg?: string;
    kid?: string;
    iss?: string;
    aud?: string;
    exp?: number;
    claims?: object;
  } = {},
) =>
  new SignJWT({ email: u.email, aal: 'aal1', is_anonymous: false, ...o.claims })
    .setProtectedHeader({ alg: o.alg ?? 'ES256', kid: o.kid ?? 'current' })
    .setSubject(u.id)
    .setIssuer(o.iss ?? ISSUER)
    .setAudience(o.aud ?? 'authenticated')
    .setExpirationTime(o.exp ?? '5m')
    .sign(o.key ?? current);
const status = async (token: string, path = '/me') =>
  (await p.raw(path, { headers: { authorization: `Bearer ${token}` } })).status;

describe('tokens signed with a published key', () => {
  it('are accepted from the current key and, after a rotation, from the previous one', async () => {
    expect(await status(await make())).toBe(200);
    expect(await status(await make({ key: previous, kid: 'previous' }))).toBe(200);
  });
  it('are refused when anything about them is wrong', async () => {
    const wrong: Record<string, string> = {
      'an unknown key under a known name': await make({ key: stranger }),
      'an unknown key under its own name': await make({ key: stranger, kid: 'stranger' }),
      'the key of another name': await make({ kid: 'previous' }),
      'another issuer': await make({ iss: 'https://other.supabase.co/auth/v1' }),
      'another audience': await make({ aud: 'anon' }),
      expired: await make({ exp: Math.floor(Date.now() / 1000) - 60 }),
      anonymous: await make({ claims: { is_anonymous: true } }),
      'no email': await make({ claims: { email: '' } }),
    };
    for (const [what, token] of Object.entries(wrong))
      expect([what, await status(token)]).toEqual([what, 401]);
  });
  it('cannot be replaced by a shared-secret token, not even one made from the public key', async () => {
    const text = (s: string) => new TextEncoder().encode(s);
    for (const key of [text(OLD_SECRET), text(publicKeyText)])
      expect(await status(await make({ alg: 'HS256', key }))).toBe(401);
    const [head, body] = (await make()).split('.');
    const none = Buffer.from('{"alg":"none"}').toString('base64url');
    expect([await status(`${none}.${body}.`), await status(`${head}.${body}.`)]).toEqual([401, 401]);
  });
  it('carry the second factor that platform staff need', async () => {
    const staff = await make();
    await status(staff);
    await p.owner.query(
      "insert into ak.platform_assignments (user_id, role_key, reason) values ($1, 'super_admin', 'test setup')",
      [u.id],
    );
    const now = Math.floor(Date.now() / 1000);
    const withCode = (timestamp: number) =>
      make({ claims: { aal: 'aal2', amr: [{ method: 'totp', timestamp }] } });
    expect(await status(staff, '/admin/overview')).toBe(403);
    expect(await status(await withCode(now), '/admin/overview')).toBe(200);
    expect(await status(await withCode(now - 13 * 3600), '/admin/overview')).toBe(403);
  });
});
