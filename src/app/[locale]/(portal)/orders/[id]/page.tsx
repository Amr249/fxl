import { isServiceType, ServiceSections } from '@/modules/services/registry';
import { ActionForm } from '@/ui/toast';
import { notFound } from 'next/navigation';
import { fill, getDict } from '@/lib/i18n';
import { fmtDate } from '@/lib/format';
import { AcdCustomerCard } from '@/modules/acd/card';
import { PurchaseStageCard } from '@/modules/purchasing/card';
import { requireCustomer } from '@/modules/auth/session';
import { cancelOrderAction } from '@/modules/orders/actions';
import { OrderTypeDetails } from '@/modules/orders/details';
import { canMove, type OrderStatus } from '@/modules/orders/machine';
import { ordersRepo } from '@/modules/orders/repo';
import { orderDocsView, RequiredDocsCard } from '@/modules/orders/required-docs-card';
import { ProgressStrip, QuotePanel, StatusHistory } from '@/modules/quotes/components';
import { RespondForm, SubmitDraftForm } from '@/modules/quotes/forms';
import { dict as quotesDict } from '@/modules/quotes/i18n';
import { quotesRepo } from '@/modules/quotes/repo';
import { ModeIcon, StageBadge } from '@/modules/shipments/components';
import { shipmentsRepo } from '@/modules/shipments/repo';
import { labelsDict } from '@/modules/labels/i18n';
import { entryDict } from '@/modules/staff-entry/i18n';
import { Alert, Badge, Button, Card, Field, Input, PageHead, StatusBadge, TextLink } from '@/ui';

export default async function OrderPage({ params, searchParams }: { params: Promise<{ locale: string; id: string }>; searchParams: Promise<{ sent?: string }> }) {
  const { locale, id } = await params;
  const { sent } = await searchParams;
  const g = getDict(locale);
  const t = quotesDict(locale);
  const c = await requireCustomer(locale);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await ordersRepo.detail(c.id, id); // ownership check
  if (!d) notFound();
  const o = d.order;
  const [quotes, shipments, docs] = await Promise.all([quotesRepo.versions(o.id, { customer: true }), shipmentsRepo.forOrder(o.id), orderDocsView(o)]);
  const accepted = quotes.find((q) => q.status === 'accepted');
  const invoice = accepted ? await quotesRepo.invoiceForQuote(accepted.id) : null;
  const st = g.orders.status as Record<string, string>;
  const typeLabel = (g.orders.tabs as Record<string, string>)[o.type] ?? o.type;
  const askNote = [...d.history].reverse().find((h) => h.toStatus === 'needs_action')?.note;
  const canCancel = canMove(o.status as OrderStatus, 'cancelled', 'customer');
  const lb = labelsDict(locale);
  const channel = c.otpChannel === 'email' ? g.auth.email : g.auth.whatsapp;

  return (
    <>
      {sent === '1' && o.status !== 'draft' && <div className="mb-5"><Alert tone="success" title={t.sentBanner}>{fill(t.sentBannerSub, { c: channel })}</Alert></div>}
      {sent === '0' && o.status === 'draft' && <div className="mb-5"><Alert tone="info" title={t.draftBanner}>{t.draftBannerSub}</Alert></div>}

      <PageHead
        back={{ href: `/${locale}/orders`, label: t.backToOrders }}
        label={typeLabel}
        title={o.orderNo}
        sub={o.submittedAt ? <span className="text-sm text-muted">{t.submittedOn} {fmtDate(o.submittedAt, locale, true)}</span> : undefined}
        action={<>
          {/* entered by FXL staff on the customer's behalf */}
          {o.createdByStaffId && <span title={entryDict(locale).addedByFxlHint}><Badge tone="primary">{entryDict(locale).addedByFxl}</Badge></span>}
          <StatusBadge status={o.status} label={st[o.status] ?? o.status} />
        </>}
      />

      <div className="flex flex-col gap-5">
        {o.status === 'cancelled' ? <Alert tone="info">{t.cancelledNote}</Alert> : <ProgressStrip status={o.status} locale={locale} />}
        {o.status === 'rejected' && <Alert tone="warning">{t.rejectedNote}</Alert>}

        <div className="grid gap-5 lg:grid-cols-3">
          <div className="flex min-w-0 flex-col gap-5 lg:col-span-2">
            <RequiredDocsCard locale={locale} orderId={o.id} view={docs} packingByFxl={d.ship?.packingMethod === 'contact'} />
            {o.status === 'draft' && (
              <Card label={st.draft} title={t.draftTitle}>
                <div className="flex flex-col gap-4">
                  <p className="text-[15px] leading-relaxed text-body">{t.draftSub}</p>
                  <SubmitDraftForm locale={locale} orderId={o.id} />
                </div>
              </Card>
            )}

            {o.status === 'needs_action' && (
              <Card label={st.needs_action} title={t.needsTitle}>
                <div className="flex flex-col gap-5">
                  <div className="flex flex-col gap-2 rounded-xs bg-danger-tint p-4">
                    <p className="text-sm text-accent-text">{t.needsSub}</p>
                    <p className="whitespace-pre-line text-[15px] leading-relaxed text-ink">{askNote ?? t.needsNoNote}</p>
                  </div>
                  <RespondForm locale={locale} orderId={o.id} />
                </div>
              </Card>
            )}

            <QuotePanel quotes={quotes} orderId={o.id} orderStatus={o.status} locale={locale} invoice={invoice} />
            <PurchaseStageCard locale={locale} orderId={o.id} />
            <AcdCustomerCard locale={locale} orderId={o.id} />

            {shipments.length > 0 && (
              <Card label={t.shipment} title={shipments.length === 1 ? <bdi dir="ltr">{shipments[0].trackingNo}</bdi> : t.shipment}>
                <ul className="flex flex-col gap-2">
                  {shipments.map((sh) => (
                    <li key={sh.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xs bg-bg p-4">
                      <div className="flex flex-wrap items-center gap-4">
                        <ModeIcon mode={sh.mode ?? d.ship?.mode ?? null} locale={locale} />
                        <span className="text-sm text-muted">{t.trackingNo} <bdi dir="ltr" className="text-ink">{sh.trackingNo}</bdi></span>
                        <StageBadge stage={sh.stage} locale={locale} />
                        {sh.eta && sh.stage !== 'delivered' && <span className="text-sm text-muted">{t.eta} <span className="text-ink">{fmtDate(sh.eta, locale)}</span></span>}
                      </div>
                      <TextLink href={`/${locale}/shipments/${sh.id}`}>{t.trackShipment}</TextLink>
                    </li>
                  ))}
                </ul>
              </Card>
            )}

            {!isServiceType(o.type) && <OrderTypeDetails orderId={o.id} type={o.type} locale={locale} />}
            <ServiceSections orderId={o.id} type={o.type} locale={locale} />
          </div>

          <aside className="flex flex-col gap-5">
            {o.type === 'shipping' && !['cancelled', 'rejected'].includes(o.status) && (
              <Card title={lb.card}>
                <form action={`/${locale}/orders/${o.id}/labels`} target="_blank" className="flex flex-col gap-3">
                  <Field label={lb.cartons}><Input name="n" type="number" min={1} max={500} required inputMode="numeric" dir="ltr" className="text-start" /></Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label={lb.kg}><Input name="kg" type="number" min={0} step="any" inputMode="decimal" dir="ltr" className="text-start" /></Field>
                    <Field label={lb.cbm}><Input name="cbm" type="number" min={0} step="any" inputMode="decimal" dir="ltr" className="text-start" /></Field>
                  </div>
                  <Button type="submit" variant="primary" size="sm" icon="download" full>{lb.print}</Button>
                  <a href={`/${locale}/orders/${o.id}/supplier`} target="_blank" className="text-center text-sm text-primary underline hover:text-accent-text">{lb.supplier}</a>
                </form>
              </Card>
            )}
            <Card title={t.history}>
              <StatusHistory rows={d.history} locale={locale} />
            </Card>
            <Card>
              <div className="flex flex-col gap-3">
                <p className="text-[15px] text-ink">{t.support}</p>
                <p className="text-sm leading-relaxed text-body">{t.supportSub}</p>
                <div><TextLink href={`/${locale}/support/new?order=${o.id}`}>{g.nav.support}</TextLink></div>
              </div>
            </Card>
            {canCancel && (
              <ActionForm action={cancelOrderAction}>
                <input type="hidden" name="locale" value={locale} />
                <input type="hidden" name="orderId" value={o.id} />
                <Button type="submit" variant="danger" size="sm" icon="close" full>{t.cancelOrder}</Button>
              </ActionForm>
            )}
          </aside>
        </div>
      </div>
    </>
  );
}
