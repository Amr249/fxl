import { NextResponse } from 'next/server';
import { clientInfo } from '@/lib/request';
import { signInSchema } from '@/modules/auth/schema';
import { requestSignIn } from '@/modules/auth/service';
import { setTicket } from '@/modules/auth/session';

// The website's login page (ciketo-clone/login.html) posts its form here: identifier + channel (+ locale).
// The code is sent exactly like the portal's own sign-in, then the browser lands on the portal's code screen.
// Errors go back to the portal sign-in page with the message and the typed value filled in.
export async function POST(req: Request) {
  const fd = await req.formData().catch(() => null);
  const locale = fd?.get('locale') === 'en' ? 'en' : 'ar';
  const identifier = String(fd?.get('identifier') ?? '').trim().slice(0, 120);
  const channel = fd?.get('channel') === 'email' ? 'email' : 'whatsapp';
  const back = (code: string) => {
    const u = new URL(`/${locale}/sign-in`, req.url);
    u.searchParams.set('error', code);
    if (identifier) u.searchParams.set('identifier', identifier);
    u.searchParams.set('channel', channel);
    return NextResponse.redirect(u, 303);
  };

  const p = signInSchema.safeParse({ identifier, channel });
  if (!p.success) return back('badId');
  const { ip } = await clientInfo();
  const r = await requestSignIn(p.data.identifier, p.data.channel, { ip, locale });
  if (!r.ok) return back(r.code === 'wait' ? 'rate' : r.code);
  await setTicket(r.value.ticket);
  return NextResponse.redirect(new URL(`/${locale}/verify`, req.url), 303);
}
