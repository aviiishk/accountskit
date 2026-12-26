/**
 * Puts the document copies of `backup.ts` into the bucket of a restored project, after `restore.ts`. It never writes over a
 * document, and can be repeated.
 *
 *   node --env-file=<file of the new project> scripts/restore-documents.ts <...-documents folder> --project <ref>
 */
import { parseArgs } from 'node:util';
import { databaseProblem, hostedDatabase } from '../packages/config/src/index.ts';
import { supabaseStorage } from '../packages/files/src/index.ts';
import { restoreDocuments } from './backup-documents.ts';

async function main() {
  const { values, positionals } = parseArgs({
    options: { project: { type: 'string' } },
    allowPositionals: true,
  });
  const env = process.env;
  const address = env['MIGRATION_DATABASE_URL'];
  const url = env['SUPABASE_STORAGE_URL'];
  const key = env['SUPABASE_STORAGE_KEY'];
  const passphrase = env['BACKUP_PASSPHRASE'];
  const [folder] = positionals;
  if (!folder || !values.project || !address || !url || !key || !passphrase)
    throw new Error(
      'It needs a folder, --project, MIGRATION_DATABASE_URL, SUPABASE_STORAGE_URL, SUPABASE_STORAGE_KEY and BACKUP_PASSPHRASE.',
    );
  const problem = databaseProblem(address, 'postgres');
  if (problem) throw new Error(`MIGRATION_DATABASE_URL ${problem}.`);
  // Both must be the new project: documents of one database in the bucket of another would be a mix of customers.
  if (
    hostedDatabase(address)?.project !== values.project ||
    new URL(url).hostname !== `${values.project}.supabase.co`
  )
    throw new Error('Nothing was changed: the database and the storage must both belong to --project.');
  const storage = supabaseStorage(url, key, env['SUPABASE_STORAGE_BUCKET'] || 'documents');
  const { done, missing } = await restoreDocuments(address, storage, folder, passphrase);
  console.log(`${done} documents are in the bucket and equal to the database.`);
  if (missing.length)
    throw new Error(`NOT COMPLETE. ${missing.length} are missing: ${missing.slice(0, 20).join(', ')}`);
}
if (import.meta.main)
  await main().catch((e: Error) => {
    console.error(e.message);
    process.exitCode = 1;
  });
