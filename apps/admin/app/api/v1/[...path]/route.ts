import { session } from '@/lib/session';

export { session_ as GET, session_ as POST, session_ as PUT, session_ as PATCH, session_ as DELETE };
const session_ = (req: Request) => session.proxy(req);
