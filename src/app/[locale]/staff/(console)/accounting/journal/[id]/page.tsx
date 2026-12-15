import Link from '@/ui/link';
import { notFound } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import { CancelEntryForm } from '@/modules/accounting/forms';
import { dict } from '@/modules/accounting/i18n';
import { accountingRepo } from '@/modules/accounting/repo';
import { accountName, isUuid } from '@/modules/accounting/shared';
import { ksaDay } from '@/modules/finance/fx';
import { requireStaff } from '@/modules/staff/session';
import { Alert, Badge, Card, InfoGrid, Money, PageHead, Table } from '@/ui';

export default async function EntryPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  await requireStaff(locale, ['finance']);
  if (!isUuid(id)) notFound();
  const e = await accountingRepo.entry(id);
  if (!e) notFound();
  const t = dict(locale);
  const base = `/${locale}/staff/accounting/journal`;
  const debit = e.lines.reduce((a, l) => a + Number(l.debit), 0);
  const credit = e.lines.reduce((a, l) => a + Number(l.credit), 0);
  const canCancel = (e.source === 'manual' || e.source === 'voucher') && !e.reversedBy;
  const entryLink = (x: { id: string; entryNo: string }) => <Link href={`${base}/${x.id}`} className="text-primary hover:underline"><bdi dir="ltr">{x.entryNo}</bdi></Link>;

  return (
    <>
      <PageHead label={t.journal.title} title={e.entryNo} back={{ href: base, label: t.journal.title }} />
      <div className="flex flex-col gap-6">
        {e.reversedBy && <Alert tone="warning">{t.journal.cancelledBy} {entryLink(e.reversedBy)}</Alert>}
        {e.cancels && <Alert tone="info">{t.journal.cancels} {entryLink(e.cancels)}</Alert>}
        <Card>
          <InfoGrid cols={4} items={[
            { label: t.col.date, value: fmtDate(e.day, locale) },
            { label: t.col.source, value: <Badge tone={e.source === 'manual' ? 'primary' : 'muted'}>{t.source[e.source] ?? e.source}</Badge> },
            { label: t.journal.createdBy, value: e.staffName ?? t.journal.system },
            { label: t.col.amountUsd, value: <Money amount={debit} currency="USD" /> },
          ]} />
          <p className="mt-5 text-[15px] leading-relaxed text-body" dir="auto">{e.memo}</p>
        </Card>
        <Card title={t.journal.lines} pad={false}>
          <Table head={[t.col.account, t.col.debit, t.col.credit, t.journal.lineAmount, t.col.rate, t.col.customer, t.col.note]}>
            {e.lines.map((l) => (
              <tr key={l.id}>
                <td><Link href={`/${locale}/staff/accounting/ledger?account=${l.accountId}`} className="hover:text-primary"><bdi dir="ltr">{l.code}</bdi> · {accountName(l, locale)}</Link></td>
                <td>{Number(l.debit) > 0 ? <Money amount={l.debit} currency="USD" /> : ''}</td>
                <td>{Number(l.credit) > 0 ? <Money amount={l.credit} currency="USD" /> : ''}</td>
                <td><Money amount={l.amount} currency={l.currency} className="text-body" /></td>
                <td><span dir="ltr" className="tabular-nums text-body">{Number(l.rate)}</span></td>
                <td>{l.customerCode ? <><bdi dir="ltr">{l.customerCode}</bdi> {l.customerName}</> : ''}</td>
                <td className="max-w-xs text-body"><span dir="auto">{l.note}</span></td>
              </tr>
            ))}
            <tr className="bg-bg text-ink">
              <td>{t.total}</td>
              <td><Money amount={debit} currency="USD" /></td>
              <td><Money amount={credit} currency="USD" /></td>
              <td colSpan={4} />
            </tr>
          </Table>
        </Card>
        {canCancel && (
          <Card title={t.journal.cancelTitle}>
            <CancelEntryForm locale={locale} entryId={e.id} today={ksaDay()} minDay={e.day} />
          </Card>
        )}
        {!canCancel && !e.reversedBy && e.source !== 'reversal' && <p className="text-sm text-muted">{t.journal.automatic}</p>}
      </div>
    </>
  );
}
