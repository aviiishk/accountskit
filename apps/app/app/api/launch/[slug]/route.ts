import { sameOrigin } from '@accountskit/auth/server';
import { hostedTools, ticketCookie } from '@/lib/tool-files';
import { session } from '@/lib/session';

const fail = (status: number, code: string, message: string) =>
  Response.json({ error: { code, message } }, { status });
const UUID = /^[0-9a-f-]{36}$/;

/** Launches a tool through the API, then stores its ticket in a cookie that only the tool's own files receive. */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!sameOrigin(req)) return fail(403, 'CROSS_ORIGIN', 'This request did not come from this site.');
  const b = (await req.json().catch(() => null)) as { workspaceId?: unknown; companyId?: unknown } | null;
  if (typeof b?.workspaceId !== 'string' || !UUID.test(b.workspaceId))
    return fail(400, 'VALIDATION_FAILED', 'Choose a workspace.');
  const h = new Headers({ 'cache-control': 'no-store', 'content-type': 'application/json' });
  let res: Response | null;
  try {
    res = await session.callApi(
      req,
      `/api/v1/workspaces/${b.workspaceId}/tools/${encodeURIComponent(slug)}/launch`,
      {
        method: 'POST',
        body: JSON.stringify({ companyId: b.companyId ?? null }),
        contentType: 'application/json',
      },
      h,
    );
  } catch {
    return fail(503, 'API_UNAVAILABLE', 'AccountsKit is not reachable right now. Try again in a minute.');
  }
  if (!res) return fail(401, 'UNAUTHENTICATED', 'Your session has expired. Sign in again.');
  const body = await res.json();
  if (!res.ok) return new Response(JSON.stringify(body), { status: res.status, headers: h });
  if (!hostedTools.has(slug))
    return fail(404, 'NOT_HOSTED', 'This tool is registered but is not available in the app yet.');
  const scope = typeof b.companyId === 'string' ? b.companyId : b.workspaceId;
  const path = `/tool-files/${slug}/${scope}`;
  h.append('set-cookie', ticketCookie(slug, path, body.ticket));
  return new Response(JSON.stringify({ src: `${path}/index.html` }), { headers: h });
}
