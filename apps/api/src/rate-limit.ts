/**
 * Fixed-window limit per key, in this process's memory. Several API instances each count on their own,
 * so put a shared limit in the gateway before scaling out (docs/runbooks/deployment.md).
 */
export function rateLimiter(max: number, windowMs: number, now = Date.now) {
  const windows = new Map<string, { start: number; count: number }>();
  /** Seconds to wait, or 0 when the request may go on. */
  return (key: string): number => {
    const t = now();
    if (windows.size > 10_000) for (const [k, w] of windows) if (t - w.start >= windowMs) windows.delete(k);
    const w = windows.get(key);
    if (!w || t - w.start >= windowMs) {
      windows.set(key, { start: t, count: 1 });
      return 0;
    }
    return ++w.count > max ? Math.ceil((w.start + windowMs - t) / 1000) : 0;
  };
}
