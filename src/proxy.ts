import { asLocale } from '@/lib/i18n';
import { NextResponse, type NextRequest } from 'next/server';

// Optimistic checks only (the real session check happens on the server for every page and action).
const PORTAL = /^\/(ar|en|zh)\/(dashboard|orders|shipments|invoices|documents|support|notifications|account|products|assistant)(\/|$)/;
const AUTH = /^\/(ar|en|zh)\/(sign-in|sign-up)(\/|$)/;
const STAFF = /^\/(ar|en|zh)\/staff(\/|$)/;
const STAFF_AUTH = /^\/(ar|en|zh)\/staff\/(sign-in|verify|forgot-password|reset-password)(\/|$)/;
// Shared by customers and staff (each is checked on the page itself).
const SHARED = /^\/(ar|en|zh)\/invoices\/[^/]+\/print(\/|$)/;

// Two addresses, one application: CLIENT_HOST serves customers and STAFF_HOST serves the internal system.
// A staff page asked for on the customer address moves to the staff address; anything else asked for on the
// staff address goes to the staff home. Other hosts (workers.dev, localhost) serve both, as before.
const CLIENT_HOST = (process.env.CLIENT_HOST || '').toLowerCase();
const STAFF_HOST = (process.env.STAFF_HOST || '').toLowerCase();

function byHost(req: NextRequest): NextResponse | null {
  if (!CLIENT_HOST || !STAFF_HOST) return null;
  const host = (req.headers.get('host') || '').toLowerCase().split(':')[0];
  const { pathname, search } = req.nextUrl;
  const locale = /^\/(ar|en|zh)(\/|$)/.test(pathname) ? pathname.slice(1, 3) : asLocale(req.cookies.get('fxl_locale')?.value);
  if (host === CLIENT_HOST && STAFF.test(pathname)) return NextResponse.redirect(`https://${STAFF_HOST}${pathname}${search}`);
  if (host === STAFF_HOST && !STAFF.test(pathname) && !SHARED.test(pathname)) return NextResponse.redirect(new URL(`/${locale}/staff`, req.url));
  return null;
}

export function proxy(req: NextRequest) {
  const moved = byHost(req);
  if (moved) return moved;
  const { pathname } = req.nextUrl;
  const signedIn = req.cookies.has('fxl_session');

  if (pathname === '/' || !/^\/(ar|en|zh)(\/|$)/.test(pathname)) {
    const locale = asLocale(req.cookies.get('fxl_locale')?.value);
    const rest = pathname === '/' ? (signedIn ? '/dashboard' : '/sign-in') : pathname;
    return NextResponse.redirect(new URL(`/${locale}${rest}`, req.url));
  }
  const locale = pathname.slice(1, 3);
  if (pathname === `/${locale}` || pathname === `/${locale}/`) return NextResponse.redirect(new URL(`/${locale}/${signedIn ? 'dashboard' : 'sign-in'}`, req.url));
  const staffIn = req.cookies.has('fxl_staff');
  if (locale === 'zh' && STAFF.test(pathname)) return NextResponse.redirect(new URL(pathname.replace(/^\/zh/, '/en') + req.nextUrl.search, req.url));
  if (STAFF.test(pathname) && !STAFF_AUTH.test(pathname) && !staffIn) return NextResponse.redirect(new URL(`/${locale}/staff/sign-in`, req.url));
  if (STAFF_AUTH.test(pathname) && staffIn) return NextResponse.redirect(new URL(`/${locale}/staff`, req.url));
  // The shared invoice page checks staff, customer or time-limited email access itself.
  if (PORTAL.test(pathname) && !SHARED.test(pathname) && !signedIn) return NextResponse.redirect(new URL(`/${locale}/sign-in`, req.url));
  if (AUTH.test(pathname) && signedIn) return NextResponse.redirect(new URL(`/${locale}/dashboard`, req.url));

  const res = NextResponse.next();
  if (SHARED.test(pathname)) {
    res.headers.set('Cache-Control', 'private, no-store');
    res.headers.set('Referrer-Policy', 'no-referrer');
    res.headers.set('X-Robots-Tag', 'noindex, nofollow');
  }
  res.cookies.set('fxl_locale', locale, { path: '/', maxAge: 31_536_000, sameSite: 'lax' });
  return res;
}

export const config = {
  matcher: ['/((?!_next|api|fonts|brand|templates|favicon.ico|icon.svg).*)'],
};
