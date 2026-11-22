import { getDict } from '@/lib/i18n';
import { SignInForm } from '@/modules/auth/components';

// ?error=<code>&identifier=…&channel=… comes back from /api/auth/start (the website's login form).
export default async function SignInPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { locale } = await params;
  const q = await searchParams;
  const t = getDict(locale);
  const errors = t.auth.errors as Record<string, string>;
  const initial = q.error
    ? { error: (errors[q.error] ?? errors.send).replace(/\{\w+\}/g, '60'), field: 'identifier', values: { identifier: q.identifier ?? '', channel: q.channel === 'email' ? 'email' : 'whatsapp' } }
    : null;
  return <SignInForm t={t} locale={locale} initial={initial} />;
}
