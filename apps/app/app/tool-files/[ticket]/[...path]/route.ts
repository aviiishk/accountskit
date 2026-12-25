import { serveToolFile } from '@/lib/tool-files';

export async function GET(req: Request, { params }: { params: Promise<{ ticket: string; path: string[] }> }) {
  const { ticket, path } = await params;
  return (
    (await serveToolFile(req, ticket, path)) ??
    new Response('Open this tool from AccountsKit.', {
      status: 404,
      headers: { 'content-type': 'text/plain', 'cache-control': 'no-store' },
    })
  );
}
