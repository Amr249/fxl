import { getDict } from '@/lib/i18n';
import { SignInForm } from '@/modules/auth/components';
import { resetDict } from '@/modules/auth/reset-i18n';

// ?error=<code>&identifier=… comes back from /api/auth/start (the website's login form).
export default async function SignInPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { locale } = await params;
  const q = await searchParams;
  const t = getDict(locale);
  const errors = t.auth.errors as Record<string, string>;
  const initial = q.error
    ? { error: (errors[q.error] ?? errors.badLogin).replace(/\{\w+\}/g, '15'), field: q.error === 'noPassword' ? 'noPassword' : q.error === 'badId' ? 'identifier' : 'password', values: { identifier: q.identifier ?? '' } }
    : null;
  return <SignInForm t={t} locale={locale} initial={initial} notice={q.reset === '1' ? resetDict(locale).done : undefined} />;
}
