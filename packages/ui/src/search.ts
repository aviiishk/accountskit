'use client';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

const PAUSE = 250;
/** The value once it has stopped changing. A search that asks the server sends one request, not one for each letter. */
export function useSettled<T>(value: T, ms = PAUSE): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return settled;
}

function writeAddress(q: string) {
  const url = new URL(window.location.href);
  if ((url.searchParams.get('q') ?? '') === q) return;
  if (q) url.searchParams.set('q', q);
  else url.searchParams.delete('q');
  window.history.replaceState(null, '', url);
}

/**
 * Search text of a list that also stands in the address as `?q=`. So a search can be linked to, and is still there after
 * a look at one of its results. Gives the text, its setter, and the settled text to search by.
 */
export function useSearch(): [text: string, setText: (v: string) => void, settled: string] {
  const asked = useSearchParams().get('q') ?? '';
  const [text, setText] = useState(asked);
  const [seen, setSeen] = useState(asked);
  // An emptied field counts at once. There is nothing to wait for.
  const waited = useSettled(text.trim());
  const settled = text.trim() ? waited : '';
  if (asked !== seen) {
    setSeen(asked);
    // A new address that this list did not write itself: somebody searched from another place, or went back.
    if (asked !== settled) setText(asked);
  }
  useEffect(() => writeAddress(settled), [settled]);
  // Next.js drops a navigation that is under way when the address is written. So whoever types and opens a result at
  // once has the address written first, before the click, and not a moment after it.
  useEffect(() => {
    const now = (e: Event) => {
      if (e.type === 'pointerdown' || (e as KeyboardEvent).key === 'Tab') writeAddress(text.trim());
    };
    window.addEventListener('pointerdown', now, true);
    window.addEventListener('keydown', now, true);
    return () => {
      window.removeEventListener('pointerdown', now, true);
      window.removeEventListener('keydown', now, true);
    };
  }, [text]);
  return [text, setText, settled];
}
