import { NextResponse, type NextRequest } from 'next/server';

/**
 * Server-side route protection (Next 16 `proxy` — formerly middleware).
 *
 * Allows authenticated Supabase users AND explicit offline Guest Mode (`ff-guest=1`)
 * to reach protected routes without flickering to /auth, while keeping server-side
 * isolation intact via Supabase RLS + client session checks.
 */

const PROTECTED_PATHS = ['/history', '/analytics', '/settings', '/setup'];

const AUTH_COOKIE = /^sb-.+-auth-token(\.\d+)?$/;

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hasSessionCookie = request.cookies.getAll().some((c) => AUTH_COOKIE.test(c.name));
  const hasGuestCookie = request.cookies.get('ff-guest')?.value === '1';

  if (pathname === '/auth') {
    const hasAuthFlag =
      request.nextUrl.searchParams.has('error') ||
      request.nextUrl.searchParams.has('reauth') ||
      request.nextUrl.searchParams.has('sync');
    if (hasSessionCookie && !hasAuthFlag) {
      const url = request.nextUrl.clone();
      url.pathname = '/';
      url.search = '';
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  }

  const isProtected = PROTECTED_PATHS.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`)
  );
  if (!isProtected) return NextResponse.next();

  if (hasSessionCookie || hasGuestCookie) return NextResponse.next();

  const url = request.nextUrl.clone();
  url.pathname = '/auth';
  url.search = '';
  return NextResponse.redirect(url);
}

export const config = {
  matcher: [
    '/history', '/history/:path*',
    '/analytics', '/analytics/:path*',
    '/settings', '/settings/:path*',
    '/setup', '/setup/:path*',
    '/auth',
  ],
};
