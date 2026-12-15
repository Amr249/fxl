import { StaffSignInForm } from '@/modules/staff/components';
import { dict } from '@/modules/staff/i18n';

export default async function StaffSignInPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  return <StaffSignInForm d={dict(locale)} locale={locale} />;
}
