import { DeskTabs } from '@/modules/mcp/desk-tabs';
import { McpSettings } from '@/modules/mcp/settings';
import { staffRepo } from '@/modules/staff/repo';
import Link from '@/ui/link';
import { pricingDict } from '@/modules/pricing/i18n';
import { deskLang } from '@/modules/pricing/lang';
import { PRICING_DESK, requireStaff } from '@/modules/staff/session';

export default async function PricingDeskAccountPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const me = await requireStaff(locale, ['pricing']);
  const t = pricingDict(await deskLang()).account;
  return (
    <>
      <Link href={`/${locale}/${PRICING_DESK}`} className="mb-5 inline-block text-sm text-primary hover:underline">{t.back}</Link>
      <DeskTabs locale={locale} mcp />
      <McpSettings locale={locale} connected={(await staffRepo.activeSessions(me.id)).some(s => s.tokenHash.startsWith('mcp:'))} />
    </>
  );
}
