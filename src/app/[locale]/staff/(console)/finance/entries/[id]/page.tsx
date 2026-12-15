import Link from '@/ui/link';
import { notFound } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import { fileUrl, filesByIds } from '@/modules/files/service';
import { EntryStatus } from '@/modules/finance/components';
import { ksaDay } from '@/modules/finance/fx';
import { CancelEntryForm, DeleteEntryForm, EntryForm } from '@/modules/finance/forms';
import { dict } from '@/modules/finance/i18n';
import { financeRepo } from '@/modules/finance/repo';
import { formRates, type Kind } from '@/modules/finance/service';
import { requireStaff } from '@/modules/staff/session';
import { Alert, Card, InfoGrid, Money, PageHead } from '@/ui';

/** One revenue or expense: details, the owner's decision, and what may still be done with it. */
export default async function FinanceEntryPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const st = await requireStaff(locale, ['finance']);
  const t = dict(locale);
  const e = t.entries;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const r = await financeRepo.entry(id);
  if (!r) notFound();
  const open = r.status !== 'approved';
  const expense = r.kind === 'expense';
  const [categories, accounts, rates, files] = await Promise.all([
    open ? financeRepo.categories() : Promise.resolve([]), open ? financeRepo.cashAccounts() : Promise.resolve([]), open ? formRates() : Promise.resolve({}),
    r.receiptFileId ? filesByIds([r.receiptFileId]) : Promise.resolve([]),
  ]);
  const receipt = files.map((f) => ({ id: f.id, name: f.name, size: f.size, mime: f.mime }));
  const name = (ar: string | null, en: string | null) => (locale === 'en' ? en : ar) ?? '—';
  const canCancel = !open && (!expense || st.role === 'admin');

  return (
    <>
      <PageHead label={t.kind[r.kind] ?? r.kind} title={r.entryNo} back={{ href: `/${locale}/staff/finance/entries`, label: e.title }} action={<EntryStatus status={r.status} t={t} />} />

      <Card title={e.details} className="mb-6">
        <InfoGrid cols={4} items={[
          { label: t.day, value: fmtDate(r.day, locale) },
          { label: t.amount, value: <Money amount={r.amount} currency={r.currency} /> },
          { label: t.rate, value: <bdi dir="ltr">{Number(r.rate)}</bdi> },
          { label: t.valueUsd, value: <Money amount={r.amountUsd} currency="USD" /> },
          { label: e.category, value: name(r.categoryAr, r.categoryEn) },
          { label: expense ? e.paidFrom : e.receivedInto, value: r.accountCode ? <><bdi dir="ltr">{r.accountCode}</bdi> · {name(r.accountAr, r.accountEn)}</> : '—' },
          { label: expense ? e.partyPaid : e.partyFrom, value: r.party ?? '—' },
          { label: e.recordedBy, value: <>{r.creator ?? '—'}<span className="block text-xs text-muted">{fmtDate(r.createdAt, locale, true)}</span></> },
          ...(r.costType ? [{ label: e.costType, value: t.costType[r.costType] ?? r.costType }] : []),
          ...(r.containerNo ? [{ label: e.linkedContainer, value: <Link href={`/${locale}/staff/finance/costs?q=${encodeURIComponent(r.containerNo)}`} className="hover:text-primary"><bdi dir="ltr">{r.containerNo}</bdi></Link> }] : []),
          ...(r.orderNo && r.orderId ? [{ label: e.linkedOrder, value: <Link href={`/${locale}/staff/finance/profit/${r.orderId}`} className="hover:text-primary"><bdi dir="ltr">{r.orderNo}</bdi></Link> }] : []),
          ...(r.receiptFileId ? [{ label: t.receipt, value: <a href={fileUrl(r.receiptFileId)} target="_blank" rel="noreferrer" className="text-primary hover:text-primary-deep">{t.viewReceipt}</a> }] : []),
        ]} />
        <p className="mt-5 whitespace-pre-line text-[15px] leading-relaxed text-body">{r.description}</p>
        {r.decidedAt && (
          <div className="mt-5 rounded-xs bg-bg p-4 text-sm text-body">
            <p className="text-ink">{e.decision}: {t.status[r.status] ?? r.status}</p>
            <p className="mt-1">{t.by}: {r.decider ?? '—'} · {fmtDate(r.decidedAt, locale, true)}</p>
            {r.decisionNote && <p className="mt-2 whitespace-pre-line">{r.decisionNote}</p>}
          </div>
        )}
      </Card>

      {open ? (
        <>
          <Card title={e.editTitle} className="mb-6">
            <EntryForm locale={locale} kind={r.kind as Kind} categories={categories} accounts={accounts} rates={rates} today={ksaDay()}
              entry={{ id: r.id, categoryId: r.categoryId, day: r.day, amount: Number(r.amount).toFixed(2), currency: r.currency, rate: r.rate, cashAccountId: r.cashAccountId, party: r.party, description: r.description, receipt }} />
          </Card>
          <Card title={t.remove}><DeleteEntryForm locale={locale} id={r.id} /></Card>
        </>
      ) : (
        <Card title={e.cancelTitle}>
          <p className="mb-4 text-sm leading-relaxed text-body">{e.cancelSub}</p>
          {canCancel ? <CancelEntryForm locale={locale} id={r.id} /> : <Alert tone="info">{e.cancelExpenseAdminOnly}</Alert>}
        </Card>
      )}
    </>
  );
}
