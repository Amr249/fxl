import Link from 'next/link';
import { getDict } from '@/lib/i18n';
import { OtpRequestForm } from '@/modules/auth/components';
import { staffSignInAction } from '@/modules/staff/actions';
import { dict } from '@/modules/staff/i18n';

export default async function StaffSignInPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = getDict(locale);
  const d = dict(locale);
  return (
    <OtpRequestForm
      t={t} locale={locale} action={staffSignInAction} label={d.auth.label} title={d.auth.signInTitle} sub={d.auth.signInSub}
      idLabel={d.auth.identifier} idHint={d.auth.identifierHint}
      footer={<p className="text-center text-sm"><Link href={`/${locale}/sign-in`} className="text-muted hover:text-primary">{d.auth.customerPortal}</Link></p>}
    />
  );
}
