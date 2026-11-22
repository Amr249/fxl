import { NextResponse, type NextRequest } from 'next/server';

// Optimistic checks only (the real session check happens on the server for every page and action).
const PORTAL = /^\/(ar|en)\/(dashboard|orders|shipments|invoices|documents|support|notifications|account)(\/|$)/;
const AUTH = /^\/(ar|en)\/(sign-in|sign-up)(\/|$)/;
const STAFF = /^\/(ar|en)\/staff(\/|$)/;
const STAFF_AUTH = /^\/(ar|en)\/staff\/(sign-in|verify)(\/|$)/;

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const signedIn = req.cookies.has('fxl_session');

  if (pathname === '/' || !/^\/(ar|en)(\/|$)/.test(pathname)) {
    const locale = req.cookies.get('fxl_locale')?.value === 'en' ? 'en' : 'ar';
    const rest = pathname === '/' ? (signedIn ? '/dashboard' : '/sign-in') : pathname;
    return NextResponse.redirect(new URL(`/${locale}${rest}`, req.url));
  }
  const locale = pathname.slice(1, 3);
  if (pathname === `/${locale}` || pathname === `/${locale}/`) return NextResponse.redirect(new URL(`/${locale}/${signedIn ? 'dashboard' : 'sign-in'}`, req.url));
  const staffIn = req.cookies.has('fxl_staff');
  if (STAFF.test(pathname) && !STAFF_AUTH.test(pathname) && !staffIn) return NextResponse.redirect(new URL(`/${locale}/staff/sign-in`, req.url));
  if (STAFF_AUTH.test(pathname) && staffIn) return NextResponse.redirect(new URL(`/${locale}/staff`, req.url));
  if (PORTAL.test(pathname) && !signedIn) return NextResponse.redirect(new URL(`/${locale}/sign-in`, req.url));
  if (AUTH.test(pathname) && signedIn) return NextResponse.redirect(new URL(`/${locale}/dashboard`, req.url));

  const res = NextResponse.next();
  res.cookies.set('fxl_locale', locale, { path: '/', maxAge: 31_536_000, sameSite: 'lax' });
  return res;
}

export const config = {
  matcher: ['/((?!_next|api|fonts|brand|templates|favicon.ico|icon.svg).*)'],
};
