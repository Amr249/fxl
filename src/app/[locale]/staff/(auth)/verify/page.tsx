import { redirect } from 'next/navigation';
import { getDict } from '@/lib/i18n';
import { VerifyPanel } from '@/modules/auth/components';
import { devCodeFor, OTP_RULES } from '@/modules/auth/otp';
import { staffResendAction, staffVerifyAction } from '@/modules/staff/actions';
import { dict } from '@/modules/staff/i18n';
import { staffTicketInfo } from '@/modules/staff/service';
import { getStaffTicket } from '@/modules/staff/session';

export default async function StaffVerifyPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const ticket = await getStaffTicket();
  const info = ticket ? await staffTicketInfo(ticket) : null;
  if (!info) redirect(`/${locale}/staff/sign-in`);
  const t = getDict(locale);
  const d = dict(locale);
  // Always neutral: never says where the code went, so it can't reveal whether a staff account exists.
  return (
    <VerifyPanel
      t={t} locale={locale} channel={info.channel} sub={d.auth.verifyGeneric} sentAt={info.createdAt.toISOString()}
      devCode={devCodeFor(info.channel, info.destination)} resendAfter={OTP_RULES.resendAfterS}
      verify={staffVerifyAction} resend={staffResendAction} backHref={`/${locale}/staff/sign-in`} backLabel={d.auth.changeId}
      label={d.auth.label} title={d.auth.verifyTitle}
    />
  );
}
