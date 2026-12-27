'use client';
import { Blocks } from 'lucide-react';
import { useState } from 'react';
import type { Tool, WorkpaperItem } from '@accountskit/contracts';
import { useApi } from '@accountskit/auth/client';
import { Button, Empty, Loaded, PageHeader, SearchBar } from '@accountskit/ui';
import { ToolRow } from '@/components/tool-row';
import { useWorkspace } from '@/components/workspace';
import { MOMENTS, TOOL_FACTS } from '@/lib/tools';

export default function Tools() {
  const { ws, company, can } = useWorkspace();
  const [q, setQ] = useState('');
  const { data, error, mutate } = useApi<Tool[]>(`/workspaces/${ws.id}/tools`);
  const papers = useApi<{ items: WorkpaperItem[] }>(
    company && can('documents.read')
      ? `/workspaces/${ws.id}/companies/${company.id}/workpapers?limit=100`
      : null,
  );
  const open = (slug: string) =>
    papers.data?.items.filter((p) => p.tool === slug && p.status === 'open').length ?? 0;
  return (
    <>
      <PageHeader
        title="My Tools"
        description={`For ${company?.name ?? ws.name}. Pick the one for what is on your desk.`}
      />
      <Loaded {...{ data, error }} retry={mutate}>
        {(tools) => {
          const word = q.trim().toLowerCase();
          const found = tools.filter((t) => {
            const f = TOOL_FACTS[t.slug];
            return `${t.name} ${t.category} ${t.description} ${f ? `${f.line} ${f.reads} ${f.gives}` : ''}`
              .toLowerCase()
              .includes(word);
          });
          const groups = [
            ...MOMENTS.map(
              ([key, title, text]) =>
                [
                  key,
                  title,
                  text,
                  Object.keys(TOOL_FACTS).flatMap((slug) =>
                    TOOL_FACTS[slug]!.moment === key ? found.filter((t) => t.slug === slug) : [],
                  ),
                ] as const,
            ),
            ['more', 'Other tools', 'For this workspace.', found.filter((t) => !TOOL_FACTS[t.slug])] as const,
          ].filter(([, , , list]) => list.length);
          return (
            <>
              {tools.length > 3 && (
                <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2">
                  <div className="flex min-w-0 flex-1 basis-64 md:max-w-md">
                    <SearchBar label="Search tools" value={q} onChange={setQ} />
                  </div>
                  <p className="text-[13px] text-muted" role="status">
                    {word ? `${found.length} of ${tools.length} tools` : `${tools.length} tools`}
                  </p>
                </div>
              )}
              {groups.length ? (
                <div className="space-y-8">
                  {groups.map(([key, title, text, list]) => (
                    <section
                      key={key}
                      aria-labelledby={`m-${key}`}
                      className="grid gap-x-10 gap-y-3 border-t-2 border-ink pt-4 lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]"
                    >
                      <div>
                        <h2 id={`m-${key}`} className="text-md font-bold text-balance">
                          {title}
                        </h2>
                        <p className="mt-1 text-sm text-pretty">{text}</p>
                      </div>
                      <ul className="min-w-0 md:rounded-md md:border md:border-hairline md:bg-canvas">
                        {list.map((t) => (
                          <ToolRow key={t.slug} tool={t} open={open(t.slug)} />
                        ))}
                      </ul>
                    </section>
                  ))}
                </div>
              ) : (
                <Empty
                  icon={Blocks}
                  title={q ? 'No tool matches' : 'No tools yet'}
                  action={
                    q && (
                      <Button size="sm" variant="secondary" onClick={() => setQ('')}>
                        Show all tools
                      </Button>
                    )
                  }
                >
                  {q
                    ? 'Try the name of a file that you have, such as ledger, invoice or GSTR-2B.'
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
