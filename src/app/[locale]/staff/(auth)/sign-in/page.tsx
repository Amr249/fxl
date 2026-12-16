import { resetDict } from '@/modules/auth/reset-i18n';
import { StaffSignInForm } from '@/modules/staff/components';
import { dict } from '@/modules/staff/i18n';

export default async function StaffSignInPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { locale } = await params;
  const q = await searchParams;
  const r = resetDict(locale);
  return <StaffSignInForm d={dict(locale)} locale={locale} forgot={r.forgot} notice={q.reset === '1' ? r.done : undefined} />;
}
