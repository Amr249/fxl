import { NextResponse } from 'next/server';
import { asLocale } from '@/lib/i18n';

// A session cookie that no longer matches a valid session (expired, revoked, database reset) would bounce
// between the portal (server says "signed out") and the sign-in page (proxy sees a cookie and says "signed in").
// Pages send the browser here instead: the stale cookie is removed, then the sign-in page opens.
export function GET(req: Request) {
  const url = new URL(req.url);
  const locale = asLocale(url.searchParams.get('locale'));
  const staff = url.searchParams.get('as') === 'staff';
  const res = NextResponse.redirect(new URL(`/${locale}/${staff ? 'staff/sign-in' : 'sign-in'}`, req.url));
  res.cookies.delete(staff ? 'fxl_staff' : 'fxl_session');
  return res;
}
