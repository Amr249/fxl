import { isServiceType, ServiceSections, StaffServicePanels } from '@/modules/services/registry';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import { getDict } from '@/lib/i18n';
import { OrderTypeDetails } from '@/modules/orders/details';
import { canMove, type OrderStatus } from '@/modules/orders/machine';
import { ProgressStrip, QuoteLines, StatusHistory } from '@/modules/quotes/components';
import { CompleteForm, QuoteEditor, RequestInfoForm, StaffMoveForm } from '@/modules/quotes/forms';
import { dict } from '@/modules/quotes/i18n';
import { quotesRepo } from '@/modules/quotes/repo';
import { canQuote, quoteState, staffTargets, unpackReason } from '@/modules/quotes/service';
import { ModeIcon, StageBadge } from '@/modules/shipments/components';
import { CreateShipmentForm } from '@/modules/shipments/forms';
import { dict as shipDict } from '@/modules/shipments/i18n';
import { shipmentsRepo } from '@/modules/shipments/repo';
import { riyadhDateIn } from '@/modules/shipments/stages';
import { requireStaff } from '@/modules/staff/session';
import { Card, InfoGrid, PageHead, StatusBadge, TextLink } from '@/ui';

export default async function StaffOrderPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  await requireStaff(locale);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await quotesRepo.staffDetail(id);
  if (!d) notFound();
  const g = getDict(locale);
  const q = dict(locale);
  const t = q.staff;
  const sd = shipDict(locale);
  const { order: o, customer: c } = d;
  const status = o.status as OrderStatus;
  const [history, quotes, shipments] = await Promise.all([quotesRepo.history(o.id), quotesRepo.versions(o.id), shipmentsRepo.forOrder(o.id)]);
  const st = g.orders.status as Record<string, string>;
  const typeLabel = (g.orders.tabs as Record<string, string>)[o.type] ?? o.type;
  const targets = staffTargets(status).filter((x) => x !== 'completed').map((x) => ({ value: x, label: st[x] }));
  const reasons = q.reasons as Record<string, string>;
  const latest = quotes[0];
  // the editor starts from the latest version (so a revision only needs the changed lines)
  const initialLines = latest?.lines.map((l) => ({ labelAr: l.labelAr, labelEn: l.labelEn, qty: String(Number(l.qty)), unitPrice: String(Number(l.unitPrice)) }));
  const in14 = riyadhDateIn(14);
  let shipMode: string | null = null;
  if (o.type === 'shipping') {
    const parts = await quotesRepo.draftParts(o.id);
    shipMode = parts.ship?.mode ?? null;
  }

  return (
    <>
      <PageHead
        back={{ href: `/${locale}/staff/orders`, label: t.back }}
        label={typeLabel}
        title={o.orderNo}
        sub={o.submittedAt ? <span className="text-sm text-muted">{q.submittedOn} {fmtDate(o.submittedAt, locale, true)}</span> : undefined}
        action={<StatusBadge status={o.status} label={st[o.status] ?? o.status} />}
      />
      <div className="flex flex-col gap-5">
        {o.status !== 'cancelled' && <ProgressStrip status={o.status} locale={locale} />}
        <div className="grid gap-5 lg:grid-cols-3">
          <div className="flex min-w-0 flex-col gap-5 lg:col-span-2">
            <Card label={t.customer} title={c.fullName} action={<TextLink href={`/${locale}/staff/customers/${c.id}`}>{t.viewCustomerPage}</TextLink>}>
              <InfoGrid cols={3} items={[
                { label: t.accountCode, value: <bdi dir="ltr">{c.accountCode}</bdi> },
                { label: t.phone, value: <a href={`tel:${c.phone}`} className="hover:text-primary"><bdi dir="ltr">{c.phone}</bdi></a> },
                { label: t.email, value: <a href={`mailto:${c.email}`} className="break-all hover:text-primary"><bdi dir="ltr">{c.email}</bdi></a> },
                { label: t.company, value: c.companyName },
                { label: t.country, value: (g.countries as Record<string, string>)[c.country] ?? c.country },
              ]} />
            </Card>

            {!isServiceType(o.type) && <OrderTypeDetails orderId={o.id} type={o.type} locale={locale} staff />}
            <ServiceSections orderId={o.id} type={o.type} locale={locale} staff />
            <StaffServicePanels orderId={o.id} type={o.type} locale={locale} />

            <Card title={t.quotes}>
              {!quotes.length ? <p className="text-sm text-muted">{t.noQuotes}</p> : (
                <div className="flex flex-col gap-4">
                  {quotes.map((x, i) => {
                    const s = quoteState(x);
                    const r = unpackReason(x.rejectReason);
                    return (
                      <details key={x.id} open={i === 0} className="group rounded-xs bg-bg">
                        <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 px-4 py-3">
                          <span className="text-[15px] text-ink">v{x.version} · <span className="text-sm text-muted">{fmtDate(x.createdAt, locale, true)}</span></span>
                          <StatusBadge status={s} label={q.quoteStatus[s]} />
                        </summary>
                        <div className="flex flex-col gap-3 rounded-xs bg-white p-4 m-[5px] mt-0">
                          <p className="text-xs text-muted">{q.validUntil}: {fmtDate(x.validUntil, locale)}</p>
                          <QuoteLines q={x} locale={locale} />
                          {x.notes && <p className="whitespace-pre-line text-sm text-body">{x.notes}</p>}
                          {r && <p className="text-sm text-accent-text">{q.rejectReason}: {[r.code && reasons[r.code], r.text].filter(Boolean).join(' — ')}</p>}
                        </div>
                      </details>
                    );
                  })}
                </div>
              )}
            </Card>

            {canQuote(o.status) && (
              <Card label={t.quotes} title={t.quoteBuilder}>
                <p className="mb-5 text-sm text-body">{t.quoteBuilderSub}</p>
                <QuoteEditor key={latest?.id ?? 0} locale={locale} orderId={o.id} initial={initialLines} defaultCurrency={latest?.currency ?? (c.country === 'SD' ? 'USD' : 'SAR')} defaultValidUntil={in14} />
              </Card>
            )}

            <Card title={t.shipments}>
              <div className="flex flex-col gap-5">
                {shipments.length ? (
                  <ul className="flex flex-col gap-2">
                    {shipments.map((sh) => (
                      <li key={sh.id}>
                        <Link href={`/${locale}/staff/shipments/${sh.id}`} className="flex flex-wrap items-center justify-between gap-3 rounded-xs bg-bg p-4 hover:bg-tint">
                          <span className="flex flex-wrap items-center gap-4">
                            <ModeIcon mode={sh.mode} locale={locale} />
                            <bdi dir="ltr" className="text-ink">{sh.trackingNo}</bdi>
                            <StageBadge stage={sh.stage} locale={locale} />
                          </span>
                          <span className="text-sm text-muted">{sd.eta}: {fmtDate(sh.eta, locale)}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-sm text-muted">{t.noShipments}</p>}
                {(o.status === 'accepted' || o.status === 'processing') && (
                  <details className="rounded-xs border border-line" open={!shipments.length}>
                    <summary className="cursor-pointer list-none px-4 py-3 text-[15px] text-primary">+ {t.createShipment}</summary>
                    <div className="flex flex-col gap-4 px-4 pb-5">
                      <p className="text-sm text-body">{sd.staff.createSub}</p>
                      <CreateShipmentForm locale={locale} orderId={o.id} defaultMode={shipMode} />
                    </div>
                  </details>
                )}
              </div>
            </Card>
          </div>

          <aside className="flex flex-col gap-5">
            <Card label={t.actions} title={t.move}>
              <StaffMoveForm key={o.status} locale={locale} orderId={o.id} targets={targets} />
            </Card>
            {canMove(status, 'needs_action', 'staff') && (
              <Card title={t.requestInfo}>
                <p className="mb-4 text-sm text-body">{t.requestInfoSub}</p>
                <RequestInfoForm key={o.status} locale={locale} orderId={o.id} />
              </Card>
            )}
            {canMove(status, 'completed', 'staff') && (
              <Card title={t.complete}>
                <p className="mb-4 text-sm text-body">{t.completeSub}</p>
                <CompleteForm locale={locale} orderId={o.id} />
              </Card>
            )}
            <Card title={q.history}>
              <StatusHistory rows={history} locale={locale} staff />
            </Card>
          </aside>
        </div>
      </div>
    </>
  );
}
