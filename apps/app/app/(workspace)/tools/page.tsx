'use client';
import { Blocks } from 'lucide-react';
import { useState } from 'react';
import type { Tool } from '@accountskit/contracts';
import { useApi } from '@accountskit/auth/client';
import { Empty, PageHeader, SearchBar, Loaded } from '@accountskit/ui';
import { ToolCard } from '@/components/tool-card';
import { useWorkspace } from '@/components/workspace';

export default function Tools() {
  const { ws } = useWorkspace();
  const [q, setQ] = useState('');
  const { data, error, mutate } = useApi<Tool[]>(`/workspaces/${ws.id}/tools`);
  return (
    <>
      <PageHeader title="My Tools" description="Everything available to this workspace." />
      <Loaded {...{ data, error }} retry={mutate}>
        {(tools) => {
          const found = tools.filter((t) =>
            `${t.name} ${t.category} ${t.description}`.toLowerCase().includes(q.trim().toLowerCase()),
          );
          return (
            <>
              {tools.length > 3 && (
                <div className="mb-6 flex">
                  <SearchBar label="Search tools" value={q} onChange={setQ} />
                </div>
              )}
              {found.length ? (
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {found.map((t) => (
                    <ToolCard key={t.slug} tool={t} manage />
                  ))}
                </div>
              ) : (
                <Empty icon={Blocks} title={q ? 'No tool matches' : 'No tools yet'}>
                  {q ? 'Try another word.' : 'New tools appear here when they are released.'}
                </Empty>
              )}
            </>
          );
        }}
      </Loaded>
    </>
  );
}
