import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openBackup, passphraseProblem, seal, sealFolder, unseal } from '../../scripts/backup-seal.ts';
import { prune } from '../../scripts/backup.ts';
import { FILES } from '../../scripts/pg-tools.ts';

const passphrase = 'p'.repeat(40);
const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');
let dir: string;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'ak-backup-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('an encrypted file', () => {
  it('opens with the same passphrase and label only', () => {
    const data = Buffer.from('a made-up row');
    const sealed = seal(data, passphrase, 'one');
    expect(sealed.includes(data)).toBe(false);
    expect(unseal(sealed, passphrase, 'one').equals(data)).toBe(true);
    expect(() => unseal(sealed, 'q'.repeat(40), 'one')).toThrow(/passphrase is wrong/);
    expect(() => unseal(sealed, passphrase, 'two')).toThrow(/passphrase is wrong/);
  });
  it('is refused after any change', () => {
    const sealed = seal(Buffer.from('a made-up row'), passphrase, 'one');
    // Each part of the file: salt, initial value, tag and content.
    for (const at of [5, 22, 36, sealed.length - 1]) {
      const changed = Buffer.from(sealed);
      changed[at]! ^= 1;
      expect(() => unseal(changed, passphrase, 'one')).toThrow(/damaged/);
    }
    expect(() => unseal(sealed.subarray(0, 20), passphrase, 'one')).toThrow(/not an encrypted file/);
  });
  it('never looks the same twice', () => {
    const data = Buffer.from('a made-up row');
    expect(seal(data, passphrase, 'one').equals(seal(data, passphrase, 'one'))).toBe(false);
  });
  it('needs a long passphrase', () => {
    expect(passphraseProblem('short')).toMatch(/32/);
    expect(passphraseProblem(passphrase)).toBeNull();
  });
});

const make = (name: string, change: object = {}) => {
  const folder = join(dir, name);
  mkdirSync(folder);
  for (const f of FILES) writeFileSync(join(folder, f), `content of ${f}`);
  const files = Object.fromEntries(FILES.map((f) => [f, sha256(`content of ${f}`)]));
  const manifest = { version: 1, source: 'old', takenAt: '2026-01-01T00:00:00.000Z', rows: {}, files };
  writeFileSync(join(folder, 'manifest.json'), JSON.stringify({ ...manifest, ...change }));
  return folder;
};

describe('an encrypted backup', () => {
  it('leaves no open file, and opens again whole', () => {
    const folder = make('a');
    sealFolder(folder, passphrase);
    for (const f of FILES) expect(existsSync(join(folder, f))).toBe(false);
    const opened = openBackup(folder, passphrase);
    for (const f of FILES) expect(readFileSync(join(opened.folder, f), 'utf8')).toBe(`content of ${f}`);
    opened.close();
    expect(existsSync(opened.folder)).toBe(false);
  });
  it('says what is wrong with it', () => {
    const folder = make('a');
    sealFolder(folder, passphrase);
    expect(() => openBackup(folder, undefined)).toThrow('Set BACKUP_PASSPHRASE');
    expect(() => openBackup(folder, 'q'.repeat(40))).toThrow(/passphrase is wrong/);
    // A file of another backup, made with the same passphrase, does not fit in.
    const other = make('b', { takenAt: '2026-01-02T00:00:00.000Z' });
    sealFolder(other, passphrase);
    writeFileSync(join(folder, 'ak.dump.enc'), readFileSync(join(other, 'ak.dump.enc')));
    expect(() => openBackup(folder, passphrase)).toThrow(/ak\.dump\.enc: .*damaged/);
    rmSync(join(folder, 'ak.dump.enc'));
    expect(() => openBackup(folder, passphrase)).toThrow('ak.dump.enc is missing');
  });
});

describe('removing old backups', () => {
  const now = Date.parse('2026-06-01T00:00:00Z');
  const daysAgo = (n: number) => new Date(now - n * 86_400_000).toISOString();
  it('takes only encrypted ones of this source, and leaves the newest seven', () => {
    for (let i = 0; i < 10; i++) make(`old-${i}`, { takenAt: daysAgo(i * 10), sealed: true });
    make('old-open', { takenAt: daysAgo(400) }); // not encrypted: made by hand, before a migration
    make('older-1', { source: 'older', takenAt: daysAgo(400), sealed: true });
    mkdirSync(join(dir, 'old-documents'));
    expect(prune(dir, 'old', 35, now).sort()).toEqual(['old-7', 'old-8', 'old-9']);
    for (const name of ['old-6', 'old-open', 'older-1', 'old-documents'])
      expect(existsSync(join(dir, name))).toBe(true);
  });
  it('keeps old ones when a stopped schedule made no new ones', () => {
    for (let i = 0; i < 5; i++) make(`old-${i}`, { takenAt: daysAgo(300 + i), sealed: true });
    expect(prune(dir, 'old', 35, now)).toEqual([]);
  });
});
