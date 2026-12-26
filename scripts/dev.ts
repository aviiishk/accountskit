/** Checks the environment, then runs the API, the worker and the three sites together. Ctrl C stops them all. */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createInterface } from 'node:readline';
import { isLocal } from '../packages/config/src/index.ts';

if (spawnSync(process.execPath, ['scripts/env-check.ts'], { stdio: 'inherit' }).status) process.exit(1);

// Invitations go to the local mailbox too, unless .env names another server. An .env from before this setting still works.
if (isLocal(process.env['AUTH_URL'] ?? '')) {
  process.env['SMTP_URL'] ||= 'smtp://127.0.0.1:11025';
  process.env['EMAIL_FROM'] ||= 'AccountsKit (local) <no-reply@accountskit.localhost>';
}

const npm = process.env['npm_execpath'];
if (!npm) throw new Error('Start this with: npm run dev');
const running = new Set<ChildProcess>();
let stopping = false;
const stop = () => {
  stopping = true;
  for (const c of running) c.kill();
};
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, stop);

for (const name of ['api', 'worker', 'app', 'admin', 'website']) {
  const child = spawn(process.execPath, [npm, 'run', '--silent', `dev:${name}`], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  running.add(child);
  for (const stream of [child.stdout, child.stderr])
    createInterface({ input: stream }).on('line', (l) => console.log(`${name.padEnd(7)} | ${l}`));
  child.on('exit', (code) => {
    running.delete(child);
    if (stopping) return;
    // Most often the port is taken because the program already runs somewhere else.
    console.error(`${name.padEnd(7)} | stopped with code ${code}. The others are stopped too.`);
    process.exitCode = 1;
    stop();
  });
}
console.log(`
  Website       http://localhost:3000
  Customer app  http://localhost:3001
  Admin app     http://localhost:3002
  Mailbox       http://localhost:18025
`);
