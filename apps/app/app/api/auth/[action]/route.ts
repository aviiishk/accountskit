import { notHere, onToolHost } from '@/lib/tool-files';
import { session } from '@/lib/session';

export async function POST(req: Request, { params }: { params: Promise<{ action: string }> }) {
  return onToolHost(req) ? notHere() : session.auth(req, (await params).action);
}
