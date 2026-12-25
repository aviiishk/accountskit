'use client';
import type { ReactNode } from 'react';
interface RequestError {
  status: number;
  message: string;
  requestId: string;
}
import { Alert, Button, Loading } from './basics.tsx';

const DATE = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
export const when = (iso: string) => DATE.format(new Date(iso));
export const size = (b: number) =>
  b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(0)} KB` : `${(b / 1048576).toFixed(1)} MB`;

/** The loading, error and loaded states of one request. */
export function Loaded<T>({
  data,
  error,
  retry,
  children,
}: {
  data: T | undefined;
  error: RequestError | undefined;
  retry: () => unknown;
  children: (data: T) => ReactNode;
}) {
  if (data !== undefined) return children(data);
  if (error)
    return (
      <div className="space-y-3">
        <Alert tone="danger" title={error.status === 403 ? 'You do not have access' : 'This did not load'}>
          {error.message}
          {error.requestId && <span className="mt-1 block text-caption">Request ID: {error.requestId}</span>}
        </Alert>
        {error.status !== 403 && (
          <Button size="sm" variant="secondary" onClick={() => void retry()}>
            Try again
          </Button>
        )}
      </div>
    );
  return <Loading />;
}
export function More({ more, busy }: { more: (() => unknown) | null; busy: boolean }) {
  return (
    more && (
      <div className="mt-4 text-center">
        <Button size="sm" variant="secondary" busy={busy} onClick={() => void more()}>
          Load more
        </Button>
      </div>
    )
  );
}
