import { requireCustomer } from '@/modules/auth/session';
import { priceFeed } from '@/modules/pricing/public';
import { dict } from '@/modules/tools/i18n';
import { SailingCalculator } from '@/modules/tools/sailings';
import { PageHead } from '@/ui';

// Container prices come from the price board (modules/pricing): only sailings that are visible and have not sailed.
export default async function CalculatorPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  await requireCustomer(locale);
  const t = dict(locale);
  return (
    <>
      <PageHead title={t.calc.title} sub={t.calc.live.sub} />
      <SailingCalculator t={t} locale={locale} feed={await priceFeed()} quoteHref={`/${locale}/orders/new/transport`} />
    </>
  );
}
