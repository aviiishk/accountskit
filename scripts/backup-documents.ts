/**
 * Copies of the stored documents, for the backup. Each document is one encrypted file, copied once: a document never
 * changes after its upload. The list of documents and their checksums is in the database, and so in its backup.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve, sep } from 'node:path';
import pg from 'pg';
import type { FileStorage } from '../packages/files/src/index.ts';
import { privateFolder, seal, unseal } from './backup-seal.ts';

interface Document {
  id: string;
  key: string;
  sha256: string;
  mimeType: string;
}
async function documents(address: string, where: string, params: unknown[] = []): Promise<Document[]> {
  const db = new pg.Client({ connectionString: address });
  await db.connect();
  try {
    return (
      await db.query<Document>(
        `select id, object_key as key, sha256, mime_type as "mimeType" from ak.files where ${where} order by created_at`,
        params,
      )
    ).rows;
  } finally {
    await db.end();
  }
}

const sha256 = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');
function place(folder: string, key: string): string {
  const path = resolve(folder, `${key}.enc`);
  if (!path.startsWith(resolve(folder) + sep)) throw new Error('bad object key');
  return path;
}
/** Four at a time. Returns the ids of those that failed. */
async function each(list: Document[], work: (d: Document) => Promise<void>): Promise<string[]> {
  const failed: string[] = [];
  const rest = list.values();
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (const d of rest) await work(d).catch(() => failed.push(d.id));
    }),
  );
  return failed;
}

/** Copies what is not in the folder yet. It never writes over a copy. */
export async function copyDocuments(
  address: string,
  storage: FileStorage,
  folder: string,
  passphrase: string,
): Promise<{ fresh: number; known: number; missing: string[] }> {
  privateFolder(folder);
  const list = await documents(address, "status <> 'purged'");
  const fresh = list.filter((d) => !existsSync(place(folder, d.key)));
  const missing = await each(fresh, async (d) => {
    const data = await storage.get(d.key);
    if (sha256(data) !== d.sha256) throw new Error('the stored document was changed');
    const path = place(folder, d.key);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(`${path}.part`, seal(data, passphrase, d.key)); // a copy with its final name is a whole one
    renameSync(`${path}.part`, path);
  });
  return { fresh: fresh.length - missing.length, known: list.length - fresh.length, missing };
}

/** Removes copies of documents that customers deleted more than so many days ago and that are gone from the storage. */
export async function forgetDocuments(address: string, folder: string, days: number): Promise<number> {
  const old = await documents(
    address,
    "status = 'purged' and deleted_at < now() - make_interval(days => $1)",
    [days],
  );
  const copies = old.map((d) => place(folder, d.key)).filter((p) => existsSync(p));
  for (const path of copies) rmSync(path);
  return copies.length;
}

/** Opens every copy. */
export function verifyDocuments(folder: string, passphrase: string): number {
  const root = resolve(folder);
  const copies = readdirSync(root, { recursive: true, withFileTypes: true }).filter(
    (f) => f.isFile() && f.name.endsWith('.enc'),
  );
  for (const f of copies) {
    const path = resolve(f.parentPath, f.name);
    const key = relative(root, path).slice(0, -'.enc'.length).replaceAll(sep, '/');
    try {
      unseal(readFileSync(path), passphrase, key);
    } catch (e) {
      throw new Error(`Document ${key}: ${(e as Error).message}`);
    }
  }
  return copies.length;
}

/** Puts the copies of all documents that the restored database names into the new storage. Safe to repeat. */
export async function restoreDocuments(
  address: string,
  storage: FileStorage,
  folder: string,
  passphrase: string,
): Promise<{ done: number; missing: string[] }> {
  const list = await documents(address, "status <> 'purged'");
  const missing = await each(list, async (d) => {
    const data = unseal(readFileSync(place(folder, d.key)), passphrase, d.key);
    if (sha256(data) !== d.sha256) throw new Error('not the document that the database names');
    try {
      await storage.put(d.key, data, d.mimeType);
    } catch (e) {
      const there = await storage.get(d.key).catch(() => null); // from an earlier run
      if (!there || sha256(there) !== d.sha256) throw e;
    }
  });
  return { done: list.length - missing.length, missing };
}
