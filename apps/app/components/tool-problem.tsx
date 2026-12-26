import type { Company } from '@accountskit/contracts';
import { Alert, ButtonLink } from '@accountskit/ui';

/** In place of a tool that did not start: why, and where to go. */
export const ToolProblem = ({
  company,
  children,
}: {
  company: Company | undefined | null;
  children: string;
}) => (
  <div className="mx-auto w-full max-w-lg space-y-4 pt-6">
    <h1 className="text-xl font-bold tracking-tight">This tool cannot be opened</h1>
    <Alert tone="danger">{children}</Alert>
    <ButtonLink href={company ? '/tools' : '/companies'} size="sm" variant="secondary">
      {company ? 'Back to tools' : 'Go to companies'}
    </ButtonLink>
  </div>
);
