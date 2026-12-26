import { describe, expect, it } from 'vitest';
import { loadApiConfig, loadWorkerConfig } from '../../packages/config/src/index.ts';
import { alertTo, createLogger, heartbeat } from '../../packages/observability/src/index.ts';

function channel() {
  const sent: string[] = [];
  const fetcher = (async (_url: unknown, init?: RequestInit) => {
    sent.push((JSON.parse(String(init?.body)) as { text: string }).text);
    return new Response();
  }) as typeof fetch;
  return { sent, fetcher };
}

describe('alerts', () => {
  it('are sent for errors only, without personal or financial values', () => {
    const { sent, fetcher } = channel();
    const log = createLogger('api', {
      write: () => {},
      onError: alertTo('https://a.test', 'API', { fetcher }),
    });
    log.info('request', { route: '/me' });
    log.warn('job will retry', { jobId: 'j1' });
    log.error('unhandled error', { route: '/me', userEmail: 'person@example.com', amount: 1234 });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain('route: /me');
    expect(sent[0]).not.toMatch(/person@example|1234/);
  });
  it('do not repeat the same error for ten minutes, and then say how often it happened', () => {
    const { sent, fetcher } = channel();
    let t = 0;
    const alert = alertTo('https://a.test', 'worker', { fetcher, now: () => t })!;
    for (let i = 0; i < 50; i++) alert('worker loop error', { errorCode: 'ECONNREFUSED' });
    alert('job dead', { type: 'files.purge' });
    expect(sent).toHaveLength(2);
    t = 10 * 60_000;
    alert('worker loop error', { errorCode: 'ECONNREFUSED' });
    expect(sent[2]).toContain('and 49 more');
  });
  it('are off without an address, and a dead channel breaks nothing', async () => {
    expect(alertTo(undefined, 'API')).toBeUndefined();
    const dead = (async () => {
      throw new Error('no network');
    }) as typeof fetch;
    alertTo('https://a.test', 'API', { fetcher: dead })!('x', {});
    await expect(heartbeat('https://a.test', dead)).resolves.toBeUndefined();
  });
  it('are refused over an open connection', () => {
    const env = {
      WORKER_DATABASE_URL: 'postgres://x/y',
      ALERT_WEBHOOK_URL: 'http://hooks.example.com/secret-part',
    };
    expect(() => loadWorkerConfig(env)).toThrow(/ALERT_WEBHOOK_URL: must start with https/);
    expect(() => loadWorkerConfig(env)).not.toThrow(/secret-part/);
    expect(() => loadApiConfig(env)).toThrow(/ALERT_WEBHOOK_URL/);
  });
});
