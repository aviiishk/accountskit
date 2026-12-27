'use client';
import { Blocks } from 'lucide-react';
import { useState } from 'react';
import type { Tool } from '@accountskit/contracts';
import { useApi } from '@accountskit/auth/client';
import { Button, Empty, PageHeader, SearchBar, Loaded, Segmented } from '@accountskit/ui';
import { ToolCard } from '@/components/tool-card';
import { useWorkspace } from '@/components/workspace';

export default function Tools() {
  const { ws, company } = useWorkspace();
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('');
  const { data, error, mutate } = useApi<Tool[]>(`/workspaces/${ws.id}/tools`);
  return (
    <>
      <PageHeader
        title="My Tools"
        description={`Tools for ${company?.name ?? ws.name}. Files go in, a checked result comes out.`}
      />
      <Loaded {...{ data, error }} retry={mutate}>
        {(tools) => {
          const kinds = [...new Set(tools.map((t) => t.category))].sort();
          const found = tools.filter(
            (t) =>
              (!kind || t.category === kind) &&
              `${t.name} ${t.category} ${t.description}`.toLowerCase().includes(q.trim().toLowerCase()),
          );
          return (
            <>
              {tools.length > 3 && (
                <div className="mb-4 flex flex-wrap items-center gap-3">
                  <div className="flex min-w-0 flex-1 basis-64 md:max-w-sm">
                    <SearchBar label="Search tools" value={q} onChange={setQ} />
                  </div>
                  {kinds.length > 1 && (
                    <Segmented
                      label="Category"
                      value={kind}
                      options={[['', 'All'], ...kinds.map((k) => [k, k] as const)]}
                      onChange={setKind}
                    />
                  )}
                  <p className="text-[13px] text-muted md:ml-auto" role="status">
                    {found.length} of {tools.length} tools
                  </p>
                </div>
              )}
              {found.length ? (
                <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 min-[1800px]:grid-cols-4">
                  {found.map((t) => (
                    <li key={t.slug}>
                      <ToolCard tool={t} />
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty
                  icon={Blocks}
                  title={q || kind ? 'No tool matches' : 'No tools yet'}
                  action={
                    (q || kind) && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setQ('');
                          setKind('');
                        }}
                      >
                        Show all tools
                      </Button>
                    )
                  }
                >
                  {q || kind
                    ? 'Try another word or category.'
                    : 'New tools appear here when they are released.'}
                </Empty>
              )}
            </>
          );
        }}
      </Loaded>
    </>
  );
}
