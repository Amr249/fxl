import { redirect } from 'next/navigation';
import { getDict } from '@/lib/i18n';
import { maskEmail, maskPhone } from '@/lib/phone';
import { isDevChannel, shownDevCode } from '@/modules/auth/channels';
import { VerifyForm } from '@/modules/auth/components';
import { OTP_RULES, ticketInfo } from '@/modules/auth/service';
import { getTicket } from '@/modules/auth/session';

export default async function VerifyPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const ticket = await getTicket();
  const info = ticket ? await ticketInfo(ticket) : null;
  if (!info) redirect(`/${locale}/sign-in`);

  // Sign-up shows where the code went; sign-in stays neutral so it never reveals whether an account exists.
  const sentTo = info.purpose === 'signup' && info.destination ? (info.channel === 'whatsapp' ? maskPhone(info.destination) : maskEmail(info.destination)) : null;
  const devCode = info.destination && isDevChannel(info.channel) ? shownDevCode(info.destination) : undefined;

  return (
    <VerifyForm
      t={getDict(locale)} locale={locale} channel={info.channel} sentTo={sentTo}
      sentAt={info.createdAt.toISOString()} devCode={devCode} resendAfter={OTP_RULES.resendAfterS} reset={info.purpose === 'reset'}
    />
  );
}
