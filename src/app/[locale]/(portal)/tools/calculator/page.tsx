import { requireCustomer } from '@/modules/auth/session';
import { PriceCalculator } from '@/modules/tools/calculator';
import { dict } from '@/modules/tools/i18n';
import { PageHead } from '@/ui';

export default async function CalculatorPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  await requireCustomer(locale);
  const t = dict(locale);
  return (
    <>
      <PageHead label={t.label} title={t.calc.title} sub={t.calc.sub} />
      <PriceCalculator t={t} locale={locale} quoteHref={`/${locale}/orders/new/shipping`} />
    </>
  );
}
