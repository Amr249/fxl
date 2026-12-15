import { EntryForm } from '@/modules/accounting/forms';
import { dict } from '@/modules/accounting/i18n';
import { ensureChart } from '@/modules/accounting/posting';
import { accountingRepo } from '@/modules/accounting/repo';
import { accountName, CUR } from '@/modules/accounting/shared';
import { ksaDay, rateOn } from '@/modules/finance/fx';
import { requireStaff } from '@/modules/staff/session';
import { Card, PageHead } from '@/ui';

export default async function NewEntryPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  await requireStaff(locale, ['finance']);
  const t = dict(locale);
  const today = ksaDay();
  await ensureChart().catch((e) => console.error('chart seed failed', e));
  const [accounts, customers, rateList] = await Promise.all([
    accountingRepo.accounts(), accountingRepo.customerOptions(), Promise.all(CUR.map(async (c) => [c, await rateOn(c, today)] as const)),
  ]);
  return (
    <>
      <PageHead label={t.label} title={t.journal.new} sub={t.journal.newSub} back={{ href: `/${locale}/staff/accounting/journal`, label: t.journal.title }} />
      <Card>
        <EntryForm locale={locale} today={today} rates={Object.fromEntries(rateList)} customers={customers.map((c) => ({ code: c.code, name: c.name }))}
          accounts={accounts.filter((a) => a.active).map((a) => ({ id: a.id, code: a.code, name: accountName(a, locale), type: a.type, isCash: a.isCash, currency: a.currency }))} />
      </Card>
    </>
  );
}
