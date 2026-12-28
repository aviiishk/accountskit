'use client';
import { Building2, Plus } from 'lucide-react';
import { useState } from 'react';
import type { Company } from '@accountskit/contracts';
import { api } from '@accountskit/auth/client';
import {
  Badge,
  Button,
  Confirm,
  Dialog,
  Empty,
  Initials,
  PageHeader,
  SearchBar,
  Status,
  Table,
  Td,
  useSearch,
  useToast,
} from '@accountskit/ui';
import { CompanyForm } from '@/components/company-form';
import { useWorkspace } from '@/components/workspace';

/** A shorter list is read faster than it is searched. */
const SEARCH_FROM = 6;
const COUNTRY = new Intl.DisplayNames('en', { type: 'region' });

export default function Companies() {
  const { ws, company, selectCompany, can, refresh } = useWorkspace();
  const [edit, setEdit] = useState<Company | 'new' | null>(null);
  const [archive, setArchive] = useState<Company | null>(null);
  const toast = useToast();
  const path = `/workspaces/${ws.id}/companies`;
  const [q, setQ] = useSearch();
  const wanted = q.trim().toLowerCase();
  const shown = ws.companies.filter((c) =>
    [c.name, c.legalName, c.gstin].some((v) => v?.toLowerCase().includes(wanted)),
  );
  return (
    <>
      <PageHeader
        title="Companies"
        description="The businesses you keep books for."
        actions={
          can('company.create') && (
            <Button size="sm" onClick={() => setEdit('new')}>
              <Plus size={16} aria-hidden />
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
        <>
          {(ws.companies.length > SEARCH_FROM || q) && (
            <div className="mb-4 flex md:max-w-sm">
              <SearchBar label="Search by name or GSTIN" value={q} onChange={setQ} />
            </div>
          )}
          {shown.length === 0 && (
            <Empty icon={Building2} title="No company matches">
              Try part of the name or of the GSTIN.
            </Empty>
          )}
          {shown.length > 0 && (
            <Table label="Companies" head={['Name', 'Country', 'Financial year', 'Status', '']}>
              {shown.map((c) => (
                <tr key={c.id}>
                  <Td>
                    <div className="flex items-center gap-3">
                      <Initials name={c.name} />
                      <div className="min-w-0">
                        <span className="flex flex-wrap items-center gap-x-2">
                          <b className="font-semibold text-ink md:min-w-40">{c.name}</b>
                          {c.id === company?.id && <Badge tone="info">Working on this</Badge>}
                        </span>
                        {c.legalName && <span className="block text-caption text-muted">{c.legalName}</span>}
                        {c.gstin && <span className="block text-caption text-muted">GSTIN {c.gstin}</span>}
                      </div>
                    </div>
                  </Td>
                  <Td>
                    {COUNTRY.of(c.countryCode)}
                    <span className="block text-caption text-muted">{c.currency}</span>
                  </Td>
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
                  <Td className="text-right whitespace-nowrap">
                    {c.id !== company?.id && c.status === 'active' && (
                      <Button
                        size="sm"
                        variant="tertiary"
                        onClick={() => {
                          selectCompany(c.id);
                          toast(`Now working on ${c.name}`);
                        }}
                        aria-label={`Switch to ${c.name}`}
                      >
                        Switch
                      </Button>
                    )}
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
        </>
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
