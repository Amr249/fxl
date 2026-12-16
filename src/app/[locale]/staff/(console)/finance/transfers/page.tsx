import Link from '@/ui/link';
import { redirect } from 'next/navigation';
import { lastPage, pageHref, pageNo, PAGE_SIZE } from '@/lib/paging';
import { searchQ } from '@/lib/search';
import { fmtDate } from '@/lib/format';
import { fileUrl } from '@/modules/files/service';
import { TransferStatus, Usd, usd0 } from '@/modules/finance/components';
import { ksaDay, toUsd } from '@/modules/finance/fx';
import { AcceptMismatchForm, DeleteTransferForm, ReceiveTransferForm, TransferForm } from '@/modules/finance/forms';
import { dict } from '@/modules/finance/i18n';
import { financeRepo } from '@/modules/finance/repo';
import { formRates, TRANSFER_STATUSES } from '@/modules/finance/service';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { Badge, ButtonLink, Card, EmptyState, Frame, LiveFilter, Money, PageHead, SearchInput, Select, Stat } from '@/ui';

/** Accountant: money sent between accounts (China ↔ Sudan…) and whether what arrived agrees with what was sent. */
export default async function FinanceTransfersPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ status?: string; q?: string; new?: string; page?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  await requireStaff(locale, ['finance']);
  const t = dict(locale);
  const x = t.transfers;
  const status = (TRANSFER_STATUSES as readonly string[]).includes(sp.status ?? '') ? sp.status : undefined;
  const q = searchQ(sp.q);
  const adding = sp.new === '1';
  const page = pageNo(sp.page);
  const [{ rows, total }, k, rates, accounts] = await Promise.all([
    financeRepo.transfersPage({ status, q }, page, PAGE_SIZE), financeRepo.transferTotals(), formRates(), adding ? financeRepo.cashAccounts() : Promise.resolve([]),
  ]);
  const base = `/${locale}/staff/finance/transfers`;
  const href = pageHref(base, { q, status });
  // a page past the end (the list shrank, or a typed number) goes to the last page
  if (!rows.length && total > 0 && page > 1) redirect(href(lastPage(total)));
  const today = ksaDay();
  const acc = (code: string, ar: string, en: string) => <><bdi dir="ltr">{code}</bdi> · {locale === 'ar' ? ar : en}</>;

  return (
    <>
      <PageHead label={t.label} title={x.title} sub={x.sub}
        action={adding ? undefined : <ButtonLink href={`${base}?new=1`} variant="accent" icon="plus">{x.add}</ButtonLink>} />
      <Frame cols={3} className="mb-6">
        <Stat compact tone="primary" icon="send" label={`${x.kpiTransit} · USD`} value={<bdi dir="ltr">{usd0(k.transitUsd)}</bdi>}
          sub={k.transit.map((c) => `${c.amount.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${c.currency}`).join(' · ') || undefined} href={`${base}?status=sent`} />
        <Stat compact icon="clock" label={x.kpiTransitCount} value={k.sent} href={`${base}?status=sent`} />
        <Stat compact tone={k.openMismatch ? 'accent' : 'plain'} icon="warning" label={x.kpiMismatch} value={k.openMismatch} href={`${base}?status=mismatch`} />
      </Frame>

      {adding && (
        <Card label={t.label} title={x.add} className="mb-6" action={<Link href={base} className="text-sm text-muted hover:text-primary">{t.close}</Link>}>
          <TransferForm locale={locale} accounts={accounts} rates={rates} today={today} />
        </Card>
      )}

      <Card>
        <LiveFilter action={base} className="mb-5 flex flex-wrap items-center gap-2" clear={false}>
          <SearchInput q={q} placeholder={x.search} clearLabel={staffDict(locale).search.clear} className="[&>input]:h-10 [&>input]:text-sm w-full sm:w-80" />
          <Select name="status" defaultValue={status ?? ''} aria-label={t.statusLabel} className="h-10 w-full text-sm sm:w-52">
            <option value="">{x.allStatuses}</option>
            {TRANSFER_STATUSES.map((s) => <option key={s} value={s}>{t.transferStatus[s]}</option>)}
          </Select>
        </LiveFilter>
        {!rows.length ? (q ? <EmptyState icon="search" title={staffDict(locale).search.none} /> : <EmptyState icon="send" title={x.empty} />) : (
          <div className="flex flex-col gap-3">
            {rows.map((r) => {
              const accepted = r.status === 'mismatch' && !!r.matchedBy;
              const sentUsd = toUsd(Number(r.sentAmount), Number(r.sentRate));
              return (
                <details key={r.id} className="rounded-xs bg-bg">
                  <summary className="grid cursor-pointer grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[1.1fr_1.6fr_1fr_1fr_auto] lg:items-center">
                    <span className="flex flex-col gap-1">
                      <bdi dir="ltr" className="text-ink">{r.transferNo}</bdi>
                      <span className="text-xs text-muted">{fmtDate(r.sentOn, locale)}{r.reference ? <> · <bdi dir="ltr">{r.reference}</bdi></> : null}</span>
                    </span>
                    <span className="flex flex-col gap-1 text-sm text-body">
                      <span>{x.fromAccount}: {acc(r.fromCode, r.fromAr, r.fromEn)}</span>
                      <span>{x.toAccount}: {acc(r.toCode, r.toAr, r.toEn)}</span>
                    </span>
                    <span className="flex flex-col gap-1 text-sm">
                      <span className="text-xs text-muted">{x.colSent}</span>
                      <Money amount={r.sentAmount} currency={r.sentCurrency} className="text-ink" />
                      {r.sentCurrency !== 'USD' && <Money amount={sentUsd} currency="USD" className="text-xs text-muted" />}
                    </span>
                    <span className="flex flex-col gap-1 text-sm">
                      <span className="text-xs text-muted">{x.colReceived}</span>
                      {r.receivedAmount && r.receivedCurrency ? <Money amount={r.receivedAmount} currency={r.receivedCurrency} className="text-ink" /> : <span className="text-muted">—</span>}
                      {r.differenceUsd !== null && Number(r.differenceUsd) !== 0 && <span className="text-xs text-muted">{x.colDiff}: <Usd amount={Number(r.differenceUsd)} signed /></span>}
                    </span>
                    <span className="flex flex-wrap items-center gap-2">
                      <TransferStatus status={r.status} t={t} />
                      {accepted && <Badge tone="muted">{x.acceptedTag}</Badge>}
                    </span>
                  </summary>
                  <div className="flex flex-col gap-5 border-t border-line bg-white p-4">
                    {(r.note || r.receiptFileId || r.receivedOn) && (
                      <div className="flex flex-col gap-1 text-sm text-body">
                        {r.receivedOn && <p>{x.receivedOn}: {fmtDate(r.receivedOn, locale)}</p>}
                        {r.note && <p className="whitespace-pre-line">{t.note}: {r.note}</p>}
                        {r.receiptFileId && <p><a href={fileUrl(r.receiptFileId)} target="_blank" rel="noreferrer" className="text-primary hover:text-primary-deep">{t.viewReceipt}</a></p>}
                      </div>
                    )}
                    {r.status !== 'matched' && (
                      <div>
                        <p className="mb-3 text-base text-ink">{r.status === 'sent' ? x.receiveTitle : x.correctTitle}</p>
                        <ReceiveTransferForm key={`${r.id}-${r.receivedAmount}-${r.receivedOn}`} locale={locale} id={r.id} rates={rates} today={today}
                          init={{ day: r.receivedOn ?? undefined, amount: r.receivedAmount ? Number(r.receivedAmount).toFixed(2) : undefined, currency: r.receivedCurrency ?? r.toCurrency ?? r.sentCurrency, rate: r.receivedRate ?? undefined }} />
                      </div>
                    )}
                    {r.status === 'mismatch' && !accepted && (
                      <div>
                        <p className="mb-1 text-base text-ink">{x.acceptTitle}</p>
                        <p className="mb-3 text-sm text-body">{x.acceptSub}</p>
                        <AcceptMismatchForm locale={locale} id={r.id} />
                      </div>
                    )}
                    {r.status === 'sent' && <DeleteTransferForm locale={locale} id={r.id} />}
                  </div>
                </details>
              );
            })}
          </div>
        )}
        <div className="-mx-5 -mb-5 mt-5 sm:-mx-6 sm:-mb-6"><Pager d={staffDict(locale)} page={page} total={total} size={PAGE_SIZE} href={href} /></div>
      </Card>
    </>
  );
}
