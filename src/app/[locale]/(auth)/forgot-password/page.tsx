import { dict } from '@/modules/auth/i18n';
import { ForgotLinkForm } from '@/modules/auth/reset-components';
import { resetDict } from '@/modules/auth/reset-i18n';

// Forgotten password, or an account that has none yet: a link by email, then a new password.
export default async function ForgotPasswordPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { locale } = await params;
  const q = await searchParams;
  return <ForgotLinkForm r={resetDict(locale)} kind="customer" locale={locale} label={dict(locale).label} identifier={q.identifier?.slice(0, 120)} />;
}
