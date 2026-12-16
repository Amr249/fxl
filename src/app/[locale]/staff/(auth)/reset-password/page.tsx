import { resetLinkValid } from '@/modules/auth/reset-link';
import { NewPasswordForm } from '@/modules/auth/reset-components';
import { resetDict } from '@/modules/auth/reset-i18n';
import { dict } from '@/modules/staff/i18n';

export const metadata = { robots: { index: false } };

export default async function StaffResetPasswordPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { locale } = await params;
  const token = (await searchParams).t ?? '';
  const d = dict(locale);
  return <NewPasswordForm r={resetDict(locale)} kind="staff" locale={locale} label={d.auth.label} token={token} valid={await resetLinkValid('staff', token)} pw={{ show: d.auth.showPassword, hide: d.auth.hidePassword }} />;
}
