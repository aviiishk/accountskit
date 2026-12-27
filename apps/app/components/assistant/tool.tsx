'use client';
import { createContext, useContext, useMemo, useRef, type ReactNode } from 'react';
import type { Company, WorkpaperTool } from '@accountskit/contracts';
import { Loading } from '@accountskit/ui';
import { bytesOf, inTime, ReaderFrame, type DocumentReader, type Sheet } from '@/components/document-reader';
import { useLaunch } from '@/components/launch';
import { NoCompany, ToolProblem } from '@/components/tool-problem';
import { useWorkspace } from '@/components/workspace';
// Every page of a tool uses these. Loaded with the frame around them, they are not loaded once more by each page.
import './papers';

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
export function AssistantTool({
  slug,
  children,
}: {
  slug: WorkpaperTool;
  /** The calculation of this tool. Named here only so that its pages load it once, not once each. */
  engine?: unknown;
  children: ReactNode;
}) {
  const { ws, company, can } = useWorkspace();
  const { works, src, error, again } = useLaunch(slug);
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
        return (await inTime(reader.current.promise)).sheets(await bytesOf(file));
      },
    };
  }, [slug, ws.id, company, works]);
  if (!tool)
    return <NoCompany may={can('company.create')}>This tool works on the books of one company.</NoCompany>;
  if (error) return <ToolProblem error={error} again={again} />;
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
      <div key={tool.company.id}>{children}</div>
    </ToolContext>
  );
}
