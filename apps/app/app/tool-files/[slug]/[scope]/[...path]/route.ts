import { serveToolFile } from '@/lib/tool-files';

export async function GET(
  req: Request,
  { params }: { params: Promise<{ slug: string; scope: string; path: string[] }> },
) {
  const { slug, scope, path } = await params;
  return (
    (await serveToolFile(req, slug, scope, path)) ??
    new Response('Open this tool from AccountsKit.', {
      status: 404,
      headers: { 'content-type': 'text/plain', 'cache-control': 'no-store' },
    })
  );
}
