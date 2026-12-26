/**
 * Encryption of backups: AES-256-GCM, with a key made from BACKUP_PASSPHRASE by scrypt. A changed byte, a wrong passphrase
 * or a file that belongs to another backup is noticed when it is opened.
 */
import { spawnSync } from 'node:child_process';
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { userInfo } from 'node:os';
import { join, resolve } from 'node:path';
import { checksum, FILES, readBackup, type Manifest } from './pg-tools.ts';

const MAGIC = Buffer.from('AKB1');
const [SALT, IV, TAG] = [16, 12, 16];
const START = MAGIC.length + SALT + IV + TAG;

/** Making a key is slow on purpose, so each one is made once. */
const keys = new Map<string, Buffer>();
function keyFor(passphrase: string, salt: Buffer): Buffer {
  const id = `${salt.toString('hex')}${passphrase}`;
  let key = keys.get(id);
  if (!key) keys.set(id, (key = scryptSync(passphrase, salt, 32, { N: 2 ** 15, r: 8, maxmem: 2 ** 26 })));
  return key;
}
const runSalt = randomBytes(SALT);

export const passphraseProblem = (passphrase: string | undefined): string | null =>
  passphrase !== undefined && passphrase !== '' && passphrase.length < 32
    ? 'BACKUP_PASSPHRASE must have at least 32 characters.'
    : null;

/** `label` says what the content is. It is not hidden, and it must be the same when opening. */
export function seal(data: Uint8Array, passphrase: string, label: string): Buffer {
  const iv = randomBytes(IV);
  const cipher = createCipheriv('aes-256-gcm', keyFor(passphrase, runSalt), iv).setAAD(Buffer.from(label));
  const body = [cipher.update(data), cipher.final()];
  return Buffer.concat([MAGIC, runSalt, iv, cipher.getAuthTag(), ...body]);
}
export function unseal(sealed: Buffer, passphrase: string, label: string): Buffer {
  if (sealed.length < START || !sealed.subarray(0, MAGIC.length).equals(MAGIC))
    throw new Error('This is not an encrypted file of db:backup.');
  let at = MAGIC.length;
  const take = (n: number) => sealed.subarray(at, (at += n));
  const [salt, iv, tag] = [take(SALT), take(IV), take(TAG)];
  const open = createDecipheriv('aes-256-gcm', keyFor(passphrase, salt), iv, { authTagLength: TAG })
    .setAAD(Buffer.from(label))
    .setAuthTag(tag);
  try {
    return Buffer.concat([open.update(sealed.subarray(at)), open.final()]);
  } catch {
    throw new Error('It cannot be opened: the passphrase is wrong, or the file is damaged.');
  }
}

/** A folder that only the current user can open. */
export function privateFolder(path: string) {
  mkdirSync(path, { recursive: true, mode: 0o700 });
  if (process.platform !== 'win32') return;
  const only = `${userInfo().username}:(OI)(CI)F`;
  if (spawnSync('icacls', [path, '/inheritance:r', '/grant:r', only]).status !== 0)
    throw new Error('The backup folder could not be closed to other users of this computer.');
}

const label = (m: Manifest, file: string) => `${m.source} ${m.takenAt} ${file}`;
const readManifest = (folder: string) =>
  JSON.parse(readFileSync(join(folder, 'manifest.json'), 'utf8')) as Manifest;

/** Replaces the files of a fresh backup by encrypted ones. The open file goes only after the other one was opened. */
export function sealFolder(folder: string, passphrase: string): void {
  const manifest = readManifest(folder);
  for (const file of FILES) {
    const open = join(folder, file);
    const data = readFileSync(open);
    writeFileSync(`${open}.enc`, seal(data, passphrase, label(manifest, file)), { flag: 'wx' });
    if (!unseal(readFileSync(`${open}.enc`), passphrase, label(manifest, file)).equals(data))
      throw new Error(`${file} could not be encrypted.`);
    rmSync(open);
  }
  writeFileSync(join(folder, 'manifest.json'), JSON.stringify({ ...manifest, sealed: true }, null, 2) + '\n');
}

/** A complete backup, ready to read. An encrypted one is opened in a private folder of its own, which `close` removes. */
export function openBackup(
  folder: string,
  passphrase: string | undefined,
): { folder: string; manifest: Manifest; close: () => void } {
  let sealed: boolean;
  try {
    sealed = !!readManifest(folder).sealed;
  } catch {
    sealed = false; // readBackup says what is wrong
  }
  if (!sealed) return { folder, manifest: readBackup(folder), close: () => {} };
  if (!passphrase) throw new Error('This backup is encrypted. Set BACKUP_PASSPHRASE.');
  const manifest = readManifest(folder);
  mkdirSync('.local-files', { recursive: true });
  const open = resolve(mkdtempSync('.local-files/open-backup-'));
  const close = () => rmSync(open, { recursive: true, force: true });
  try {
    privateFolder(open);
    for (const file of FILES) {
      let content: Buffer;
      try {
        content = readFileSync(join(folder, `${file}.enc`));
      } catch {
        throw new Error(`${file}.enc is missing.`);
      }
      try {
        writeFileSync(join(open, file), unseal(content, passphrase, label(manifest, file)));
      } catch (e) {
        throw new Error(`${file}.enc: ${(e as Error).message}`);
      }
      if (checksum(join(open, file)) !== manifest.files[file]) throw new Error(`${file} was changed.`);
    }
    copyFileSync(join(folder, 'manifest.json'), join(open, 'manifest.json'));
    return { folder: open, manifest: readBackup(open), close };
  } catch (e) {
    close();
    throw e;
  }
}
