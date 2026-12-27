'use client';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { cx, lasting } from '@accountskit/ui';

export interface Ops {
  queued: number;
  running: number;
  dead: number;
  oldestSeconds: number | null;
  integrations: number;
  integrationsFailing: number;
  launches24h: number;
  lastFinishedAt: string | null;
}
export interface Signal {
  key: string;
  name: string;
  ok: boolean;
  /** What was measured. */
  found: string;
  /** What counts as a problem. */
  rule: string;
  /** What to do when it is one. */
  help: ReactNode;
}
const HOURS = 3600;
/** Every signal is read from the database. The worker adds a job each hour, so a longer silence means it is not running. */
export function useSignals(ops: Ops): Signal[] {
  const [now] = useState(() => Date.now());
  const silent = ops.lastFinishedAt ? (now - Date.parse(ops.lastFinishedAt)) / 1000 : null;
  return [
    {
      key: 'worker',
      name: 'Worker',
      ok: silent !== null && silent < 2 * HOURS,
      found: silent === null ? 'No job has finished yet' : `Last finished a job ${lasting(silent)} ago`,
      rule: 'A job runs every hour. Two hours without one means that the worker has stopped.',
      help: 'Check that the worker process is running, then read its log.',
    },
    {
      key: 'queue',
      name: 'Queue',
      ok: (ops.oldestSeconds ?? 0) < 300,
      found: `${ops.queued} waiting, ${ops.running} running${ops.oldestSeconds === null ? '' : `, oldest due for ${lasting(ops.oldestSeconds)}`}`,
      rule: 'A job that is due should start within five minutes.',
      help: 'If the worker is running, it cannot keep up. Look at what is waiting in Jobs.',
    },
    {
      key: 'failed',
      name: 'Failed jobs',
      ok: !ops.dead,
      found: ops.dead ? `${ops.dead} gave up after every attempt` : 'None',
      rule: 'A job is tried several times. One that still fails waits here for a person.',
      help: (
        <Link href="/jobs?status=dead" className="font-semibold text-primary underline">
          Look at the failed jobs
        </Link>
      ),
    },
    {
      key: 'integrations',
      name: 'Integrations',
      ok: !ops.integrationsFailing,
      found: ops.integrations
        ? `${ops.integrationsFailing} of ${ops.integrations} failing`
        : 'None connected',
      rule: 'Connections to other services that failed on their last sync.',
      help: 'The workspace sees the reason on its Integrations page and can connect again.',
    },
  ];
}
/** The answer first, then what it is based on. */
export function Verdict({ signals }: { signals: Signal[] }) {
  const bad = signals.filter((s) => !s.ok);
  const Icon = bad.length ? AlertTriangle : CheckCircle2;
  return (
    <div className="flex items-start gap-3">
      <Icon
        size={26}
        strokeWidth={2}
        className={cx('mt-0.5 shrink-0', bad.length ? 'text-warning-deep' : 'text-success-deep')}
        aria-hidden
      />
      <div>
        <p className="text-lg leading-7 font-bold text-ink">
          {bad.length
            ? `${bad.map((s) => s.name).join(' and ')} ${bad.length > 1 || bad[0]!.key === 'failed' || bad[0]!.key === 'integrations' ? 'need' : 'needs'} attention`
            : 'Everything is running'}
        </p>
        <p className="text-sm text-muted">
          {bad.length ? 'The other signals are fine.' : `All ${signals.length} signals are fine.`}
        </p>
      </div>
    </div>
  );
}
export function SignalMark({ ok }: { ok: boolean }) {
  return ok ? (
    <span className="inline-flex items-center gap-1.5 text-sm text-success-deep">
      <CheckCircle2 size={16} aria-hidden /> Fine
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-warning-deep">
      <AlertTriangle size={16} aria-hidden /> Look at it
    </span>
  );
}
