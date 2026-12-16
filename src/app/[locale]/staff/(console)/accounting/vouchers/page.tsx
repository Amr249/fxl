import Link from '@/ui/link';
import { redirect } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import { lastPage, pageHref, pageNo, PAGE_SIZE } from '@/lib/paging';
import { searchQ } from '@/lib/search';
import { VoucherForm } from '@/modules/accounting/forms';
import { dict } from '@/modules/accounting/i18n';
import { ensureChart } from '@/modules/accounting/posting';
import { accountingRepo } from '@/modules/accounting/repo';
import { accountName, CUR } from '@/modules/accounting/shared';
import { ksaDay, rateOn } from '@/modules/finance/fx';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { Badge, ButtonLink, Card, EmptyState, Money, PageHead, SearchBox, TabLinks, Table } from '@/ui';

export default async function VouchersPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ new?: string; kind?: string; q?: string; page?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  await requireStaff(locale, ['finance']);
  const t = dict(locale);
  const base = `/${locale}/staff/accounting/vouchers`;
  const adding = sp.new === 'receipt' || sp.new === 'payment' ? sp.new : null;
  const kind = sp.kind === 'receipt' || sp.kind === 'payment' ? sp.kind : undefined;
  const today = ksaDay();
  if (adding) await ensureChart().catch((e) => console.error('chart seed failed', e));
  const page = pageNo(sp.page);
  const q = searchQ(sp.q);
  const sd = staffDict(locale);
  const href = pageHref(base, { kind, q });
  const tab = (k?: string) => pageHref(base, { kind: k, q })(1);
  const [{ rows, total }, form] = await Promise.all([
    accountingRepo.vouchers({ kind, q, page, size: PAGE_SIZE }),
    adding ? Promise.all([accountingRepo.accounts(), accountingRepo.customerOptions(), Promise.all(CUR.map(async (c) => [c, await rateOn(c, today)] as const))]) : null,
  ]);
  // a page past the end goes to the last page (not while the form is open: its address has no page)
  if (!rows.length && total > 0 && page > 1) redirect(href(lastPage(total)));

  return (
    <>
      <PageHead label={t.label} title={t.vouchers.title} sub={t.vouchers.sub} back={{ href: `/${locale}/staff/accounting/cash`, label: t.cash.title }}
        action={adding ? undefined : (
          <>
            <ButtonLink href={`${base}?new=payment`} variant="outline" icon="arrow-up-left">{t.vouchers.newPayment}</ButtonLink>
            <ButtonLink href={`${base}?new=receipt`} variant="accent" icon="plus">{t.vouchers.newReceipt}</ButtonLink>
          </>
        )} />
      {adding && form && (
        <Card label={t.label} title={adding === 'receipt' ? t.vouchers.newReceipt : t.vouchers.newPayment} className="mb-6"
          action={<Link href={base} className="text-sm text-muted hover:text-primary">{t.close}</Link>}>
          <VoucherForm key={adding} locale={locale} kind={adding} today={today} rates={Object.fromEntries(form[2])} customers={form[1].map((c) => ({ code: c.code, name: c.name }))}
            accounts={form[0].filter((a) => a.active).map((a) => ({ id: a.id, code: a.code, name: accountName(a, locale), type: a.type, isCash: a.isCash, currency: a.currency }))} />
        </Card>
      )}
      <div className="mb-4">
        <TabLinks tabs={[
          { href: tab(), label: t.all, active: !kind },
          { href: tab('receipt'), label: t.vouchers.receipt, active: kind === 'receipt' },
          { href: tab('payment'), label: t.vouchers.payment, active: kind === 'payment' },
        ]} />
      </div>
      <Card pad={false}>
        <SearchBox action={base} q={q} placeholder={t.vouchers.search} clearLabel={sd.search.clear} keep={{ kind }} />
        {rows.length ? (
          <Table head={[t.col.date, t.col.voucherNo, t.vouchers.kind, t.col.cashAccount, t.col.counterAccount, t.col.party, t.col.amount, t.col.amountUsd, '']}>
            {rows.map((v) => (
              <tr key={v.id}>
                <td className="whitespace-nowrap">{fmtDate(v.day, locale)}</td>
                <td><bdi dir="ltr">{v.voucherNo}</bdi></td>
                <td><Badge tone={v.kind === 'receipt' ? 'primary' : 'warning'}>{v.kind === 'receipt' ? t.vouchers.receipt : t.vouchers.payment}</Badge></td>
                <td>{locale !== 'ar' ? v.cashEn : v.cashAr}</td>
                <td>{locale !== 'ar' ? v.counterEn : v.counterAr}</td>
                <td className="max-w-xs"><span dir="auto">{v.party ?? v.description}</span></td>
                <td><Money amount={v.amount} currency={v.currency} /></td>
                <td><Money amount={v.amountUsd} currency="USD" className="text-body" /></td>
                <td className="text-end"><Link href={`${base}/${v.id}/print`} target="_blank" className="text-sm text-primary hover:underline">{t.print}</Link></td>
              </tr>
            ))}
          </Table>
        ) : <div className="p-5 sm:p-6">{q ? <EmptyState icon="search" title={sd.search.none} /> : <EmptyState icon="document" title={t.vouchers.empty} />}</div>}
        <Pager d={sd} page={page} total={total} size={PAGE_SIZE} href={href} />
      </Card>
    </>
  );
}
