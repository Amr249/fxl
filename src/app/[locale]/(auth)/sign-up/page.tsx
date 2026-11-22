import { getDict } from '@/lib/i18n';
import { SignUpForm } from '@/modules/auth/components';

export default async function SignUpPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  return <SignUpForm t={getDict(locale)} locale={locale} />;
}
