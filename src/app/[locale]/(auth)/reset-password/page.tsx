import { getDict } from '@/lib/i18n';
import { dict } from '@/modules/auth/i18n';
import { resetLinkValid } from '@/modules/auth/reset-link';
import { NewPasswordForm } from '@/modules/auth/reset-components';
import { resetDict } from '@/modules/auth/reset-i18n';

export const metadata = { robots: { index: false } };

export default async function ResetPasswordPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { locale } = await params;
  const token = (await searchParams).t ?? '';
  const a = getDict(locale).auth;
  return <NewPasswordForm r={resetDict(locale)} kind="customer" locale={locale} label={dict(locale).label} token={token} valid={await resetLinkValid('customer', token)} pw={{ show: a.showPassword, hide: a.hidePassword }} />;
}
