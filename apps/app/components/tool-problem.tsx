'use client';
import { Building2 } from 'lucide-react';
import { ButtonLink, Empty, ProblemNote, type Failure } from '@accountskit/ui';

const WAY: Record<string, { href: string; label: string }> = {
  TOOL_NOT_ENTITLED: { href: '/billing', label: 'See your plan' },
  TOOL_NOT_INSTALLED: { href: '/tools', label: 'Switch it on under Tools' },
  COMPANY_REQUIRED: { href: '/companies', label: 'Go to companies' },
};
/** In place of a tool that did not start: why, and the step that puts it right. */
export function ToolProblem({ error, again }: { error: Failure; again: () => unknown }) {
  return (
    <div className="mx-auto w-full max-w-2xl space-y-5 p-4 md:pt-10">
      <h1 className="text-xl font-bold tracking-tight">This tool cannot be opened</h1>
      <ProblemNote
        error={error}
        retry={again}
        back={WAY[error.code ?? ''] ?? { href: '/tools', label: 'All tools' }}
      />
      <p className="text-sm text-muted">Results that were saved before are still there.</p>
    </div>
  );
}
/** The tools work on the books of one company, so the first step is to name one. */
export function NoCompany({ children, may }: { children: string; may: boolean }) {
  return (
    <div className="mx-auto w-full max-w-2xl p-4 md:pt-10">
      <Empty
        icon={Building2}
        title="Add a company first"
        action={
          <ButtonLink href="/companies" size="sm">
            {may ? 'Add a company' : 'Go to companies'}
          </ButtonLink>
        }
      >
        {children}
      </Empty>
    </div>
  );
}
