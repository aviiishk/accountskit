'use client';
import { useDeferredValue, useState } from 'react';
import { MiniSelect, SearchBar } from '@accountskit/ui';

/** Search text and status, as the query string that the API filters by. */
export function useFilters(label: string) {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const query = useDeferredValue(
    new URLSearchParams({ ...(q.trim() && { q: q.trim() }), ...(status && { status }) }).toString(),
  );
  const bar = (
    <div className="mb-4 flex flex-wrap gap-2">
      <SearchBar label={label} value={q} onChange={setQ} />
      <MiniSelect label="Status" value={status} onChange={(e) => setStatus(e.target.value)} className="h-12!">
        <option value="">Any status</option>
        <option value="active">Active</option>
        <option value="suspended">Suspended</option>
      </MiniSelect>
    </div>
  );
  return { query, bar };
}
