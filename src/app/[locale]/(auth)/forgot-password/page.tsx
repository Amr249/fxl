import { getDict } from '@/lib/i18n';
import { ForgotForm } from '@/modules/auth/components';

// Forgotten password, or an account that has none yet (older accounts, customers staff added): a code, then a new password.
export default async function ForgotPasswordPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { locale } = await params;
  const q = await searchParams;
  return <ForgotForm t={getDict(locale)} locale={locale} identifier={q.identifier?.slice(0, 120)} />;
}
