import type { Tool, ToolState } from '@accountskit/contracts';
import { one, rows, type Db } from '@accountskit/database';
import { audit, requireCompany, requireWorkspace, type Actor } from './access.ts';
import { AppError, notFound } from './errors.ts';

interface Row extends Omit<Tool, 'state'> {
  id: string;
  entitled: boolean;
  permitted: boolean;
  entryRoute: string;
}

const SELECT = `select t.id, t.slug, t.name, t.description, t.category, t.icon_key as "iconKey", t.version, t.lifecycle, t.company_scoped as "companyScoped",
    t.entry_route as "entryRoute", coalesce(i.status = 'enabled', false) as installed,
    ak.has_entitlement($1, t.entitlement_key) as entitled, ak.can($1, t.required_permission) as permitted
  from ak.tools t left join ak.tool_installations i on i.tool_id = t.id and i.workspace_id = $1
  where t.visibility = 'customer' and t.lifecycle in ('beta', 'active', 'maintenance', 'deprecated')`;

function stateOf(t: Row): ToolState {
  if (t.lifecycle === 'maintenance') return 'maintenance';
  if (!t.entitled) return 'not_entitled';
  if (!t.installed) return 'not_installed';
  return t.permitted ? 'available' : 'no_permission';
}

export async function listTools(db: Db, ws: string): Promise<Tool[]> {
  await requireWorkspace(db, ws, 'tools.read');
  return (await rows<Row>(db, SELECT + ' order by t.name', [ws])).map((t) => {
    const { id: _i, entitled: _e, permitted: _p, entryRoute: _r, ...tool } = t;
    return { ...tool, state: stateOf(t) };
  });
}

const REFUSED: Record<Exclude<ToolState, 'available'>, [number, string]> = {
  maintenance: [503, 'This tool is under maintenance. Try again later.'],
  not_entitled: [402, 'Your plan does not include this tool.'],
  not_installed: [409, 'This tool is switched off for this workspace.'],
  no_permission: [403, 'Your role does not allow you to open this tool.'],
};

/** For the routes of a tool that keeps its records on the server: the same checks as a launch, without counting one. */
export async function requireTool(db: Db, ws: string, slug: string, company: string): Promise<void> {
  await requireWorkspace(db, ws, 'tools.read');
  const tool = await one<Row>(db, SELECT + ' and t.slug = $2', [ws, slug]);
  if (!tool) throw notFound();
  const state = stateOf(tool);
  if (state !== 'available')
    throw new AppError(REFUSED[state][0], 'TOOL_' + state.toUpperCase(), REFUSED[state][1]);
  await requireCompany(db, ws, company, 'tools.launch');
}

/** Every launch checks the tool, its lifecycle, installation, entitlement, permission and company again. */
export async function launchTool(
  db: Db,
  actor: Actor,
  ws: string,
  slug: string,
  company: string | null,
): Promise<{ entryRoute: string; toolId: string }> {
  await requireWorkspace(db, ws, 'tools.read');
  const tool = await one<Row>(db, SELECT + ' and t.slug = $2', [ws, slug]);
  if (!tool) throw notFound();
  const state = stateOf(tool);
  if (state !== 'available')
    throw new AppError(REFUSED[state][0], 'TOOL_' + state.toUpperCase(), REFUSED[state][1]);
  if (tool.companyScoped && !company) throw new AppError(400, 'COMPANY_REQUIRED', 'Choose a company first.');
  await requireCompany(db, ws, company, 'tools.launch');
  await db.query(
    "insert into ak.tool_usage_events (workspace_id, company_id, tool_id, user_id, event) values ($1, $2, $3, $4, 'launched')",
    [ws, company, tool.id, actor.id],
  );
  await audit(db, {
    action: 'tool.launched',
    targetType: 'tool',
    targetId: slug,
    workspaceId: ws,
    companyId: company,
  });
  return { entryRoute: tool.entryRoute, toolId: tool.id };
}

export async function setInstallation(db: Db, actor: Actor, ws: string, slug: string, enabled: boolean) {
  await requireWorkspace(db, ws, 'tools.manage');
  const tool = await one<Row>(db, SELECT + ' and t.slug = $2', [ws, slug]);
  if (!tool) throw notFound();
  if (enabled && !tool.entitled) throw new AppError(402, 'TOOL_NOT_ENTITLED', REFUSED.not_entitled[1]);
  await db.query(
    'insert into ak.tool_installations (workspace_id, tool_id, status, changed_by) values ($1, $2, $3, $4) on conflict (workspace_id, tool_id) do update set status = excluded.status, changed_by = excluded.changed_by',
    [ws, tool.id, enabled ? 'enabled' : 'disabled', actor.id],
  );
  await audit(db, {
    action: enabled ? 'tool.enabled' : 'tool.disabled',
    targetType: 'tool',
    targetId: slug,
    workspaceId: ws,
  });
}
