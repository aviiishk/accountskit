'use client';
import { useState } from 'react';
import { TOOL_LIFECYCLES } from '@accountskit/contracts';
import { api, useApi, useForm } from '@accountskit/auth/client';
import {
  Alert,
  Button,
  Dialog,
  Input,
  Loaded,
  PageHeader,
  Select,
  Status,
  Table,
  Td,
  Textarea,
  TOOL_ICON_KEYS,
  ToolIcon,
  useToast,
} from '@accountskit/ui';
import { useAdmin } from '@/components/admin-shell';

interface Tool {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: string;
  iconKey: string;
  version: string;
  lifecycle: string;
  visibility: string;
  entitlementKey: string;
  companyScoped: boolean;
  installations: number;
  launches7d: number;
}
/** What customers can open comes first. */
const REACH = ['customer', 'internal', 'hidden'];
const byReach = (a: Tool, b: Tool) =>
  REACH.indexOf(a.visibility) - REACH.indexOf(b.visibility) || a.name.localeCompare(b.name);

export default function Registry() {
  const { can } = useAdmin();
  const { data, error, mutate } = useApi<Tool[]>('/admin/tools');
  const [edit, setEdit] = useState<Tool | 'new' | null>(null);
  const toast = useToast();
  const old = edit === 'new' ? null : edit;
  const f = useForm(async (d) => {
    const text = (k: string) => String(d.get(k) ?? '').trim();
    const body = {
      name: text('name'),
      description: text('description'),
      category: text('category'),
      iconKey: text('iconKey'),
      version: text('version'),
      lifecycle: text('lifecycle'),
      visibility: text('visibility'),
      companyScoped: d.get('companyScoped') === 'on',
    };
    if (old) await api('PATCH', `/admin/tools/${old.slug}`, body);
    else await api('POST', '/admin/tools', { ...body, slug: text('slug') });
    await mutate();
    setEdit(null);
    toast('Tool saved');
  });
  return (
    <>
      <PageHeader
        title="Tool registry"
        description="Which tools exist and who can find them. A workspace also needs the tool in its plan, and has to switch it on."
        actions={
          can('admin.tools.manage') && (
            <Button size="sm" onClick={() => setEdit('new')}>
              Add tool
            </Button>
          )
        }
      />
      <Loaded {...{ data, error }} retry={mutate}>
        {(tools) => (
          <Table
            label="Tools"
            head={[
              'Tool',
              'Stage',
              'Visible to',
              'Version',
              { label: 'Workspaces', numeric: true },
              { label: 'Opened, 7 days', numeric: true },
              '',
            ]}
          >
            {tools.toSorted(byReach).map((t) => (
              <tr key={t.id}>
                <Td>
                  <span className="flex items-center gap-3">
                    <span className="text-muted">
                      <ToolIcon name={t.iconKey} size={20} />
                    </span>
                    <span>
                      <b className="font-semibold text-ink">{t.name}</b>
                      <span className="block text-caption text-muted">{t.category}</span>
                    </span>
                  </span>
                </Td>
                <Td>
                  <Status value={t.lifecycle} />
                </Td>
                <Td>{{ customer: 'Customers', internal: 'Staff', hidden: 'Nobody' }[t.visibility]}</Td>
                <Td>{t.version}</Td>
                <Td numeric>{t.installations}</Td>
                <Td numeric>{t.launches7d}</Td>
                <Td className="text-right">
                  {can('admin.tools.manage') && (
                    <Button
                      size="sm"
                      variant="tertiary"
                      aria-label={`Edit ${t.name}`}
                      onClick={() => setEdit(t)}
                    >
                      Edit
                    </Button>
                  )}
                </Td>
              </tr>
            ))}
          </Table>
        )}
      </Loaded>
      <Dialog
        open={edit !== null}
        onClose={() => setEdit(null)}
        title={old ? `Edit ${old.name}` : 'Add tool'}
        description={
          old
            ? 'Changes apply to every workspace at once and are recorded.'
            : 'A registered tool can be opened only after its files or pages are part of the app.'
        }
      >
        <form method="post" onSubmit={f.onSubmit} className="space-y-5">
          {f.message && <Alert tone="danger">{f.message}</Alert>}
          {!old && (
            <Input
              label="Slug"
              name="slug"
              required
              pattern="[a-z0-9]+(-[a-z0-9]+)*"
              hint="Lowercase words joined by hyphens. It cannot be changed later."
              error={f.fields.slug}
            />
          )}
          <Input
            label="Name"
            name="name"
            required
            minLength={2}
            maxLength={80}
            defaultValue={old?.name}
            error={f.fields.name}
          />
          <Textarea
            label="Description"
            name="description"
            required
            maxLength={500}
            defaultValue={old?.description}
            error={f.fields.description}
          />
          <div className="grid gap-5 sm:grid-cols-2">
            <Input
              label="Category"
              name="category"
              required
              maxLength={40}
              defaultValue={old?.category}
              error={f.fields.category}
            />
            <Input
              label="Version"
              name="version"
              required
              pattern="\d+\.\d+\.\d+"
              defaultValue={old?.version ?? '0.1.0'}
              error={f.fields.version}
            />
            <Select
              label="Stage"
              name="lifecycle"
              defaultValue={old?.lifecycle ?? 'draft'}
              hint="Maintenance and retired stop launches."
            >
              {TOOL_LIFECYCLES.map((l) => (
                <option key={l}>{l}</option>
              ))}
            </Select>
            <Select label="Visible to" name="visibility" defaultValue={old?.visibility ?? 'hidden'}>
              <option value="hidden">Nobody</option>
              <option value="internal">Staff</option>
              <option value="customer">Customers</option>
            </Select>
            <Select label="Icon" name="iconKey" defaultValue={old?.iconKey ?? 'wrench'}>
              {TOOL_ICON_KEYS.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </Select>
            <label className="flex min-h-11 items-center gap-3 self-center text-sm">
              <input
                type="checkbox"
                name="companyScoped"
                defaultChecked={old?.companyScoped ?? true}
                className="size-5 accent-primary"
              />
              Runs for one company
            </label>
          </div>
          <div className="flex justify-end">
            <Button type="submit" busy={f.busy}>
              Save tool
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
