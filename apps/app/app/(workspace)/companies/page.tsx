'use client';
import { Building2 } from 'lucide-react';
import { useState } from 'react';
import type { Company } from '@accountskit/contracts';
import { api } from '@accountskit/auth/client';
import {
  Button,
  Confirm,
  Dialog,
  Empty,
  Initials,
  PageHeader,
  Status,
  Table,
  Td,
  useToast,
} from '@accountskit/ui';
import { CompanyForm } from '@/components/company-form';
import { useWorkspace } from '@/components/workspace';

const COUNTRY = new Intl.DisplayNames('en', { type: 'region' });

export default function Companies() {
  const { ws, can, refresh } = useWorkspace();
  const [edit, setEdit] = useState<Company | 'new' | null>(null);
  const [archive, setArchive] = useState<Company | null>(null);
  const toast = useToast();
  const path = `/workspaces/${ws.id}/companies`;
  return (
    <>
      <PageHeader
        title="Companies"
        description="The businesses you keep books for."
        actions={
          can('company.create') && (
            <Button size="sm" onClick={() => setEdit('new')}>
              Add company
            </Button>
          )
        }
      />
      {ws.companies.length === 0 ? (
        <Empty icon={Building2} title="No companies yet">
          {can('company.create')
            ? 'Add the first one to start using tools.'
            : 'Ask an admin to give you access to a company.'}
        </Empty>
      ) : (
        <Table label="Companies" head={['Name', 'Country', 'Currency', 'Financial year', 'Status', '']}>
          {ws.companies.map((c) => (
            <tr key={c.id}>
              <Td>
                <div className="flex items-center gap-3">
                  <Initials name={c.name} />
                  <div className="min-w-0">
                    <b className="font-semibold text-ink">{c.name}</b>
                    {c.legalName && <span className="block text-caption text-muted">{c.legalName}</span>}
                  </div>
                </div>
              </Td>
              <Td>{COUNTRY.of(c.countryCode)}</Td>
              <Td>{c.currency}</Td>
              <Td>
                From{' '}
                {new Date(Date.UTC(2024, c.fyStartMonth - 1)).toLocaleString('en', {
                  month: 'long',
                  timeZone: 'UTC',
                })}
              </Td>
              <Td>
                <Status value={c.status} />
              </Td>
              <Td className="text-right">
                {can('company.update') && (
                  <>
                    <Button
                      size="sm"
                      variant="tertiary"
                      onClick={() => setEdit(c)}
                      aria-label={`Edit ${c.name}`}
                    >
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="tertiary"
                      onClick={() => setArchive(c)}
                      aria-label={`${c.status === 'active' ? 'Archive' : 'Restore'} ${c.name}`}
                    >
                      {c.status === 'active' ? 'Archive' : 'Restore'}
                    </Button>
                  </>
                )}
              </Td>
            </tr>
          ))}
        </Table>
      )}
      <Dialog
        open={edit !== null}
        onClose={() => setEdit(null)}
        title={edit === 'new' ? 'Add company' : 'Edit company'}
      >
        <CompanyForm
          company={edit === 'new' || !edit ? undefined : edit}
          action={edit === 'new' ? 'Add company' : 'Save'}
          onCancel={() => setEdit(null)}
          submit={async (c) => {
            if (edit === 'new') await api('POST', path, c);
            else await api('PATCH', `${path}/${(edit as Company).id}`, c);
            await refresh();
            setEdit(null);
            toast(edit === 'new' ? 'Company added' : 'Company saved');
          }}
        />
      </Dialog>
      <Confirm
        open={archive !== null}
        onClose={() => setArchive(null)}
        title={archive?.status === 'active' ? `Archive ${archive?.name}?` : `Restore ${archive?.name}?`}
        body={
          archive?.status === 'active'
            ? 'Tools can no longer be opened for it. Nothing is deleted and you can restore it.'
            : 'Tools can be opened for it again.'
        }
        action={archive?.status === 'active' ? 'Archive' : 'Restore'}
        onConfirm={async () => {
          await api('PATCH', `${path}/${archive!.id}`, {
            status: archive!.status === 'active' ? 'archived' : 'active',
          });
          await refresh();
          toast('Company updated');
        }}
      />
    </>
  );
}
