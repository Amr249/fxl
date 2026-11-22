import { AuthFrame } from '@/modules/auth/frame';

export default async function AuthLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  return <AuthFrame locale={locale}>{children}</AuthFrame>;
}
