import { AuthFrame } from '@/modules/auth/frame';
import { dict } from '@/modules/staff/i18n';

export default async function StaffAuthLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const d = dict(locale);
  return <AuthFrame locale={locale} tagline={d.tagline} panelLabel={d.consoleTitle} panel={d.auth.panel}>{children}</AuthFrame>;
}
