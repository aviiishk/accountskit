'use client';
import { createContext, useContext, useMemo, useRef, type ReactNode } from 'react';
import type { Company, WorkpaperTool } from '@accountskit/contracts';
import { Alert, ButtonLink, Loading } from '@accountskit/ui';
import { ReaderFrame, type DocumentReader, type Sheet } from '@/components/document-reader';
import { useLaunch } from '@/components/launch';
import { useWorkspace } from '@/components/workspace';

interface Tool {
  slug: WorkpaperTool;
  /** Where its pages are. */
  home: string;
  company: Company;
  /** The API path of this company's working papers, and of its books. */
  base: string;
  books: string;
  /** Whether this person may work with the tool, or only look. */
  works: boolean;
  readSheets(file: File): Promise<Sheet[]>;
}
const ToolContext = createContext<Tool | null>(null);
export const useAssistant = () => useContext(ToolContext)!;

/** What all assistant tools share: the launch, the company, and a hidden frame that reads spreadsheets. */
export function AssistantTool({ slug, children }: { slug: WorkpaperTool; children: ReactNode }) {
  const { ws, company } = useWorkspace();
  const { works, src, error } = useLaunch(slug);
  const reader = useRef<PromiseWithResolvers<DocumentReader>>(null);
  const tool = useMemo((): Tool | null => {
    if (!company) return null;
    const books = `/workspaces/${ws.id}/companies/${company.id}`;
    return {
      slug,
      home: `/tools/${slug}`,
      company,
      base: `${books}/workpapers`,
      books,
      works,
      readSheets: async (file) => {
        reader.current ??= Promise.withResolvers();
        return (await reader.current.promise).sheets(new Uint8Array(await file.arrayBuffer()));
      },
    };
  }, [slug, ws.id, company, works]);
  const problem = !tool ? 'Add a company first. This tool works on the books of one company.' : error;
  if (problem)
    return (
      <div className="mx-auto w-full max-w-lg space-y-4 pt-6">
        <Alert tone="danger" title="This tool cannot be opened">
          {problem}
        </Alert>
        <ButtonLink href={tool ? '/tools' : '/companies'} size="sm" variant="secondary">
          {tool ? 'Back to tools' : 'Go to companies'}
        </ButtonLink>
      </div>
    );
  if (works && !src) return <Loading />;
  return (
    <ToolContext value={tool}>
      {src && (
        <ReaderFrame
          hidden
          src={src}
          onReady={(r) => {
            reader.current ??= Promise.withResolvers();
            reader.current.resolve(r);
          }}
        />
      )}
      {/* Another company is another set of books: nothing of the last one may stay on the page. */}
      <div key={tool!.company.id}>{children}</div>
    </ToolContext>
  );
}
