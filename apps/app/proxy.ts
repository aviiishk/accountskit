import { pagePolicy } from '@accountskit/auth/server';
import { NextResponse, type NextRequest } from 'next/server';
import { session } from '@/lib/session';
import { notHere, onToolHost, toolOrigin } from '@/lib/tool-files';

const PUBLIC = /^\/(sign-in|sign-up|forgot-password|auth|invite)(\/|$)/;

/** Sends signed-out people to the sign-in page and sets the page policy. Real access checks happen in the API. */
export function proxy(req: NextRequest) {
  if (onToolHost(req)) return notHere();
  const { pathname, search } = req.nextUrl;
  if (!PUBLIC.test(pathname) && !session.hasSession(req)) {
    const to = new URL('/sign-in', req.url);
    if (pathname !== '/') to.searchParams.set('next', pathname + search);
    return NextResponse.redirect(to);
  }
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const policy = pagePolicy(nonce, process.env.NODE_ENV === 'development', toolOrigin());
  const headers = new Headers(req.headers);
  headers.set('content-security-policy', policy);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set('content-security-policy', policy);
  return res;
}
export const config = {
  matcher: '/((?!api/|tool-files/|_next/|brand/|icon|apple-icon|tool-bridge.js|favicon.ico|robots.txt).*)',
};
