import { createHmac, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';

export interface FileStorage {
  put(key: string, data: Uint8Array, mimeType: string): Promise<void>;
  get(key: string): Promise<Uint8Array>;
  remove(key: string): Promise<void>;
}

/** Private files on local disk: development and single-server hosting. */
export function localStorage(root: string): FileStorage {
  const base = resolve(root);
  const path = (key: string) => {
    const p = resolve(base, key);
    if (!p.startsWith(base + sep)) throw new Error('bad object key');
    return p;
  };
  return {
    async put(key, data) {
      await mkdir(dirname(path(key)), { recursive: true });
      await writeFile(path(key), data, { flag: 'wx' });
    },
    get: (key) => readFile(path(key)),
    remove: (key) => rm(path(key), { force: true }),
  };
}

/** Supabase's newer keys (sb_...) are not tokens and go in `apikey` only. The older service_role key goes in both. */
export const storageKeyHeaders = (key: string): Record<string, string> => ({
  apikey: key,
  ...(key.startsWith('sb_') ? {} : { authorization: `Bearer ${key}` }),
});

/** Supabase Storage answers 400 for a missing object, and puts the 404 in the body. */
async function isGone(res: Response): Promise<boolean> {
  if (res.status === 404) return true;
  const body = (await res.json().catch(() => null)) as { statusCode?: unknown } | null;
  return String(body?.statusCode) === '404';
}

/** A private Supabase Storage bucket, through its REST API with a server-only key. */
export function supabaseStorage(
  url: string,
  key: string,
  bucket: string,
  fetcher: typeof fetch = fetch,
): FileStorage {
  const call = async (method: string, objectKey: string, init: RequestInit = {}) => {
    const res = await fetcher(`${url.replace(/\/$/, '')}/object/${bucket}/${objectKey}`, {
      ...init,
      method,
      headers: { ...init.headers, ...storageKeyHeaders(key) },
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok && !(method === 'DELETE' && (await isGone(res))))
      throw new Error(`storage ${method} failed with ${res.status}`);
    return res;
  };
  return {
    put: async (k, data, mimeType) =>
      void (await call('POST', k, {
        body: data as Uint8Array<ArrayBuffer>,
        headers: { 'content-type': mimeType, 'x-upsert': 'false' },
      })),
    get: async (k) => new Uint8Array(await (await call('GET', k)).arrayBuffer()),
    remove: async (k) => void (await call('DELETE', k)),
  };
}

export function storageFromConfig(c: {
  FILE_STORAGE_DIR: string;
  SUPABASE_STORAGE_URL?: string | undefined;
  SUPABASE_STORAGE_KEY?: string | undefined;
  SUPABASE_STORAGE_BUCKET: string;
}): FileStorage {
  return c.SUPABASE_STORAGE_URL && c.SUPABASE_STORAGE_KEY
    ? supabaseStorage(c.SUPABASE_STORAGE_URL, c.SUPABASE_STORAGE_KEY, c.SUPABASE_STORAGE_BUCKET)
    : localStorage(c.FILE_STORAGE_DIR);
}

export const MAX_FILE_BYTES = 10 * 1024 * 1024;

/** The type comes from the content, not from the name or the browser. Null means "not accepted". */
export function detectType(data: Uint8Array, name: string): string | null {
  const ext = name.toLowerCase().split('.').pop() ?? '';
  const starts = (...b: number[]) => b.every((v, i) => data[i] === v);
  if (starts(0x25, 0x50, 0x44, 0x46, 0x2d)) return ext === 'pdf' ? 'application/pdf' : null;
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return ext === 'png' ? 'image/png' : null;
  if (starts(0xff, 0xd8, 0xff)) return ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : null;
  if (starts(0x50, 0x4b, 0x03, 0x04))
    return ext === 'xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : null;
  if (ext === 'csv' || ext === 'txt' || ext === 'xml') {
    if (data.includes(0)) return null;
    try {
      new TextDecoder('utf-8', { fatal: true }).decode(data);
    } catch {
      return null;
    }
    return { csv: 'text/csv', txt: 'text/plain', xml: 'application/xml' }[ext];
  }
  return null;
}

const mac = (secret: string, text: string) =>
  createHmac('sha256', secret)
    .update('file-download:' + text)
    .digest('base64url');

/** A link that opens one file for one person, for a short time. */
export function signDownload(
  secret: string,
  fileId: string,
  userId: string,
  seconds = 60,
  now = Date.now(),
): string {
  const body = `${fileId}.${Math.floor(now / 1000) + seconds}`;
  return `${body}.${mac(secret, `${userId}.${body}`)}`;
}
export function verifyDownload(
  secret: string,
  token: string,
  userId: string,
  now = Date.now(),
): string | null {
  const [fileId, exp, sig] = token.split('.');
  if (!fileId || !exp || !sig) return null;
  const want = Buffer.from(mac(secret, `${userId}.${fileId}.${exp}`));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  return Number(exp) * 1000 > now ? fileId : null;
}
