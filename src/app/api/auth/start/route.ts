import { NextResponse } from 'next/server';
import { asLocale } from '@/lib/i18n';
import { clientInfo } from '@/lib/request';
import { signInSchema } from '@/modules/auth/schema';
import { signInPassword } from '@/modules/auth/service';
import { startSession } from '@/modules/auth/session';

// The website's login page (ciketo-clone/login.html) posts its form here: identifier + password (+ locale).
// A good password lands on the dashboard. Anything else goes to the portal sign-in page with the message and the typed
// number or email filled in; an account with no password yet is offered a code there to set one.
export async function POST(req: Request) {
  const fd = await req.formData().catch(() => null);
  const locale = asLocale(fd?.get('locale'));
  const identifier = String(fd?.get('identifier') ?? '').trim().slice(0, 120);
  const back = (code: string) => {
    const u = new URL(`/${locale}/sign-in`, req.url);
    u.searchParams.set('error', code);
    if (identifier) u.searchParams.set('identifier', identifier);
    return NextResponse.redirect(u, 303);
  };

  const p = signInSchema.safeParse({ identifier, password: fd?.get('password') ?? '' });
  if (!p.success) return back(identifier.length < 5 ? 'badId' : 'passwordEmpty');
  const r = await signInPassword(p.data.identifier, p.data.password);
  if (!r.ok) return back(r.code);
  await startSession(r.value.customerId, await clientInfo(), r.value.training);
  return NextResponse.redirect(new URL(`/${locale}/dashboard`, req.url), 303);
}
