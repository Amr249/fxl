import { ForgotLinkForm } from '@/modules/auth/reset-components';
import { resetDict } from '@/modules/auth/reset-i18n';
import { dict } from '@/modules/staff/i18n';

export default async function StaffForgotPasswordPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  return <ForgotLinkForm r={resetDict(locale)} kind="staff" locale={locale} label={dict(locale).auth.label} />;
}
