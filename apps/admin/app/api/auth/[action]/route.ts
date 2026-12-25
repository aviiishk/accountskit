import { session } from '@/lib/session';

export async function POST(req: Request, { params }: { params: Promise<{ action: string }> }) {
  return session.auth(req, (await params).action);
}
