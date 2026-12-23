import { DeskTabs } from '@/modules/mcp/desk-tabs';
import Link from '@/ui/link';
import { DeskPasswordForm, DeskUsernameForm } from '@/modules/pricing/desk-account';
import { pricingDict } from '@/modules/pricing/i18n';
import { deskLang } from '@/modules/pricing/lang';
import { PRICING_DESK, requireStaff } from '@/modules/staff/session';
import { Card } from '@/ui';

// The price updater's account: username and password, as on every employee's settings page.
export default async function PricingDeskAccountPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const me = await requireStaff(locale, ['pricing']);
  const t = pricingDict(await deskLang()).account;
  return (
    <>
      <Link href={`/${locale}/${PRICING_DESK}`} className="mb-5 inline-block text-sm text-primary hover:underline">{t.back}</Link>
      <DeskTabs locale={locale} mcp={false} />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title={t.username}><DeskUsernameForm t={t} locale={locale} username={me.username ?? ''} /></Card>
        <Card title={t.password}><DeskPasswordForm t={t} locale={locale} /></Card>
      </div>
    </>
  );
}
