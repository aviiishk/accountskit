import { describe, expect, it } from 'vitest';
import { scramVerifier } from '../../packages/database/src/index.ts';
import { rateLimiter } from '../../apps/api/src/rate-limit.ts';
import { loadApiConfig } from '../../packages/config/src/index.ts';
import {
  detectType,
  localStorage,
  signDownload,
  supabaseStorage,
  verifyDownload,
} from '../../packages/files/src/index.ts';
import { backoffSeconds } from '../../packages/jobs/src/index.ts';
import { redact } from '../../packages/observability/src/index.ts';
import { decodeCursor, like } from '../../packages/platform-core/src/paging.ts';

describe('configuration', () => {
  const good = {
    DATABASE_URL: 'postgres://x/y',
    AUTH_JWT_SECRET: 'a'.repeat(32),
    AUTH_ISSUER: 'http://a.test',
    SIGNING_SECRET: 'b'.repeat(32),
    TOOL_TICKET_SECRET: 'c'.repeat(32),
    APP_ORIGIN: 'http://b.test',
  };
  it('fails closed, and names the setting without showing its value', () => {
    expect(loadApiConfig(good).SUPPORT_ACCESS_ENABLED).toBe(false);
    expect(() => loadApiConfig({ ...good, SIGNING_SECRET: 'short-value' })).toThrow(/SIGNING_SECRET/);
    expect(() => loadApiConfig({ ...good, SIGNING_SECRET: 'short-value' })).not.toThrow(/short-value/);
    expect(() => loadApiConfig({ ...good, AUTH_JWT_SECRET: '' })).toThrow(/exactly one/);
    expect(() =>
      loadApiConfig({
        ...good,
        NODE_ENV: 'production',
        SIGNING_SECRET: 'local-dev-only-signing-secret-32-characters',
      }),
    ).toThrow(/SIGNING_SECRET/);
  });
});
describe('files', () => {
  it('signs links that expire and cannot be changed', () => {
    const now = 1_700_000_000_000,
      t = signDownload('k', 'file-1', 'user-1', 60, now);
    expect(verifyDownload('k', t, 'user-1', now + 59_000)).toBe('file-1');
    expect(verifyDownload('k', t, 'user-1', now + 61_000)).toBeNull();
    expect(verifyDownload('k', t, 'user-2', now)).toBeNull();
    expect(verifyDownload('other', t, 'user-1', now)).toBeNull();
    expect(verifyDownload('k', t.replace('file-1', 'file-2'), 'user-1', now)).toBeNull();
    expect(verifyDownload('k', t.replace(/\.(\d+)\./, '.9999999999.'), 'user-1', now)).toBeNull();
  });
  it('reads the type from the content', () => {
    const b = (s: string) => new TextEncoder().encode(s);
    expect(detectType(b('%PDF-1.7'), 'A.PDF')).toBe('application/pdf');
    expect(detectType(b('%PDF-1.7'), 'a.csv')).toBeNull();
    expect(detectType(b('MZ'), 'a.exe')).toBeNull();
  });
  it('keeps object keys inside the storage folder', async () => {
    await expect(async () => localStorage('.local-files').get('../package.json')).rejects.toThrow(
      'bad object key',
    );
  });
  it('speaks the Supabase Storage protocol (against a stand-in server)', async () => {
    const calls: [string, string, string | null][] = [];
    const s = supabaseStorage(
      'https://p.example.test/storage/v1/',
      'key',
      'docs',
      (async (url: string, init: RequestInit) => (
        calls.push([init.method!, url, new Headers(init.headers).get('authorization')]),
        new Response('data', { status: init.method === 'DELETE' ? 404 : 200 })
      )) as typeof fetch,
    );
    await s.put('w/f', new Uint8Array([1]), 'text/csv');
    expect(new TextDecoder().decode(await s.get('w/f'))).toBe('data');
    await s.remove('w/f');
    expect(calls).toEqual(
      ['POST', 'GET', 'DELETE'].map((m) => [
        m,
        'https://p.example.test/storage/v1/object/docs/w/f',
        'Bearer key',
      ]),
    );
  });
});
it('counts a document that is already gone as deleted, and nothing else', async () => {
  const remove = (status: number, body: object) =>
    supabaseStorage('https://p.example.test', 'k', 'docs', (async () =>
      Response.json(body, { status })) as typeof fetch).remove('w/f');
  // This is how Supabase Storage v1.112 answers.
  await expect(remove(400, { statusCode: '404', error: 'not_found' })).resolves.toBeUndefined();
  await expect(remove(400, { statusCode: '403', error: 'Unauthorized' })).rejects.toThrow('400');
  await expect(remove(500, {})).rejects.toThrow('500');
});
describe('database passwords', () => {
  it('are turned into what PostgreSQL stores (example of RFC 7677)', () => {
    const v = scramVerifier('pencil', Buffer.from('W22ZaJ0SNY7soEsUEjb6gQ==', 'base64'));
    expect(v).toBe(
      'SCRAM-SHA-256$4096:W22ZaJ0SNY7soEsUEjb6gQ==$WG5d8oPm3OtcPnkdi4Uo7BkeZkBFzpcXkuLmtbsT4qY=:wfPLwcE6nTWhTAmQ7tl2KeoiWGPlZqQxSrmfPwDl2dU=',
    );
    expect(() => scramVerifier('naïve')).toThrow();
  });
});
describe('helpers', () => {
  it('backs off, up to an hour', () => {
    expect([1, 2, 3, 20].map((n) => backoffSeconds(n, 0.5))).toEqual([10, 20, 40, 3600]);
  });
  it('redacts sensitive log fields', () =>
    expect(redact({ userEmail: 'a@b.c', accessToken: 'x', route: '/me' })).toEqual({
      userEmail: '[redacted]',
      accessToken: '[redacted]',
      route: '/me',
    }));
  it('escapes search wildcards', () => expect(like('50%_a\\')).toBe('%50\\%\\_a\\\\%'));
  it('refuses a cursor that was tampered with', () =>
    expect(() => decodeCursor(Buffer.from("x'; drop|1").toString('base64url'))).toThrow());
  it('resets the rate limit after its window', () => {
    let t = 0;
    const hit = rateLimiter(2, 1000, () => t);
    expect([hit('a'), hit('a'), hit('a'), hit('b')]).toEqual([0, 0, 1, 0]);
    t = 1000;
    expect(hit('a')).toBe(0);
  });
});
