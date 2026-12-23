import { isServiceType, ServiceSections, StaffServicePanels } from '@/modules/services/registry';
import Link from '@/ui/link';
import { notFound } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import { fill, getDict } from '@/lib/i18n';
import { AcdStaffCard } from '@/modules/acd/card';
import { PurchaseStaffCard } from '@/modules/purchasing/card';
import { HandoffCard } from '@/modules/handoff/components';
import { handoffRepo } from '@/modules/handoff/repo';
import { seesMoney } from '@/modules/files/access';
import { OrderTypeDetails } from '@/modules/orders/details';
import { CostForm } from '@/modules/performance/forms';
import { canMove, type OrderStatus } from '@/modules/orders/machine';
import { fmtValid, ProgressStrip, QuoteLines, StatusHistory } from '@/modules/quotes/components';
import { CreditSaleCard } from '@/modules/quotes/credit';
import { CompleteForm, QuoteEditor, RequestInfoForm, StaffDraftForm, StaffMoveForm, StaffQuoteAnswer } from '@/modules/quotes/forms';
import { dict } from '@/modules/quotes/i18n';
import { quotesRepo } from '@/modules/quotes/repo';
import { canQuote, isDiscountLine, ownerScope, quoteState, staffTargets, unpackReason } from '@/modules/quotes/service';
import { ModeIcon, StageBadge } from '@/modules/shipments/components';
import { CreateShipmentForm } from '@/modules/shipments/forms';
import { dict as shipDict } from '@/modules/shipments/i18n';
import { stageLabels } from '@/modules/shipments/statuses';
import { shipmentsRepo } from '@/modules/shipments/repo';
import { riyadhDateIn } from '@/modules/shipments/stages';
import { dict as ordersDict } from '@/modules/orders/i18n';
import { MissingDocs } from '@/modules/orders/missing-docs';
import { orderDocsView, RequiredDocsCard } from '@/modules/orders/required-docs-card';
import { entryDict } from '@/modules/staff-entry/i18n';
import { requireStaff, runsOps } from '@/modules/staff/session';
import { agentStaffDict } from '@/modules/agent/staff-i18n';
import { Badge, ButtonLink, Card, InfoGrid, Money, PageHead, StatusBadge, TextLink } from '@/ui';
import { LabelsCard } from '@/modules/labels/card';
import { labelsOf } from '@/modules/labels/saved';

export default async function StaffOrderPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const me = await requireStaff(locale);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await quotesRepo.staffDetail(id, ownerScope(me)); // another sales employee's customer: not found
  // Only show the hand-off when another salesperson owns the customer.
  if (!d && me.role === 'support') {
    const handoff = await handoffRepo.card(id, me, locale);
    if (handoff.state?.assignedStaffId !== me.id) notFound();
    return <HandoffCard locale={locale} orderId={id} state={handoff.state} ops={[]} canEdit={false} />;
  }
  if (!d) notFound();
  const g = getDict(locale);
  const q = dict(locale);
  const t = q.staff;
  const sd = shipDict(locale);
  const { order: o, customer: c } = d;
  const handoff = await handoffRepo.card(o.id, me, locale);
  const status = o.status as OrderStatus;
  const [history, quotes, shipments, docs] = await Promise.all([quotesRepo.history(o.id), quotesRepo.versions(o.id), shipmentsRepo.forOrder(o.id), orderDocsView(o)]);
  const st = g.orders.status as Record<string, string>;
  const typeLabel = (g.orders.tabs as Record<string, string>)[o.type] ?? o.type;
  const targets = staffTargets(status).map((x) => ({ value: x, label: st[x] }));
  const reasons = q.reasons as Record<string, string>;
  const names = await quotesRepo.staffNames([...quotes.flatMap((x) => [x.sentBy, x.approvedBy]), o.createdByStaffId]);
  const e = entryDict(locale);
  const latest = quotes[0];
  // operations never see money: no quote lines, totals or discounts, and no quote editor (it is prefilled with the prices)
  const money = seesMoney(me.role);
  // the editor starts from the latest version (so a revision only needs the changed lines); the discount has its own field
  const initialLines = !money ? undefined : latest?.lines.filter((l) => !isDiscountLine(l)).map((l) => ({ labelAr: l.labelAr, labelEn: l.labelEn, qty: String(Number(l.qty)), unitPrice: String(Number(l.unitPrice)) }));
  const in14 = riyadhDateIn(14);
  // the quote waiting for the customer's answer: sales and management may record an answer given outside the portal
  const waiting = o.status === 'quote_ready' && (me.role === 'admin' || me.role === 'support') ? quotes.find((x) => quoteState(x) === 'sent') : undefined;
  const via = (o.details ?? {}) as { via?: unknown; agentChatId?: unknown };
  const agentChat = via.via === 'agent' && typeof via.agentChatId === 'string' ? via.agentChatId : null;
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
        sub={(o.submittedAt || o.createdByStaffId) ? (
          <span className="text-sm text-muted">
            {o.submittedAt && <>{q.submittedOn} {fmtDate(o.submittedAt, locale, true)}</>}
            {o.submittedAt && o.createdByStaffId && ' · '}
            {/* entered by FXL staff on the customer's behalf, not from the portal */}
            {o.createdByStaffId && fill(e.addedBy, { name: names[o.createdByStaffId] ?? '—' })}
            {/* prepared with the customer by the portal's AI assistant: the conversation shows what was agreed */}
            {agentChat && <> · <Link href={`/${locale}/staff/agent-chats/${agentChat}`} className="text-primary hover:underline">{agentStaffDict(locale).via}</Link></>}
          </span>
        ) : undefined}
        action={<>
          {o.type === 'shipping' && <ButtonLink href={`/${locale}/staff/orders/${o.id}/packing`} variant="outline" size="sm" icon="document">{e.packingTitle}</ButtonLink>}
          <StatusBadge status={o.status} label={st[o.status] ?? o.status} />
        </>}
      />
      <div className="flex flex-col gap-5">
        {o.status !== 'cancelled' && <ProgressStrip status={o.status} locale={locale} />}
        <div className="grid gap-5 lg:grid-cols-3">
          <div className="flex min-w-0 flex-col gap-5 lg:col-span-2">
            <Card label={t.customer} title={c.fullName} action={<TextLink href={`/${locale}/staff/customers/${c.id}`}>{t.viewCustomerPage}</TextLink>}>
              <InfoGrid cols={3} items={[
                { label: t.accountCode, value: <bdi dir="ltr">{c.accountCode}</bdi> },
                { label: t.phone, value: <a href={`tel:${c.phone}`} className="hover:text-primary"><bdi dir="ltr">{c.phone}</bdi></a> },
                { label: t.email, value: c.email ? <a href={`mailto:${c.email}`} className="break-all hover:text-primary"><bdi dir="ltr">{c.email}</bdi></a> : null },
                { label: t.company, value: c.companyName },
                { label: t.country, value: (g.countries as Record<string, string>)[c.country] ?? c.country },
              ]} />
            </Card>

            <RequiredDocsCard locale={locale} orderId={o.id} view={docs} />
            {!isServiceType(o.type) && <OrderTypeDetails orderId={o.id} type={o.type} locale={locale} staff viewer={me} />}
            <ServiceSections orderId={o.id} type={o.type} locale={locale} staff viewer={me} />
            <StaffServicePanels orderId={o.id} type={o.type} locale={locale} viewer={me} />

            <Card title={t.quotes}>
              {!quotes.length ? <p className="text-sm text-muted">{t.noQuotes}</p> : !money ? (
                <ul className="flex flex-col gap-2">
                  {quotes.map((x) => {
                    const s = quoteState(x);
                    return (
                      <li key={x.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xs bg-bg px-4 py-3">
                        <span className="text-[15px] text-ink">v{x.version} · <span className="text-sm text-muted">{fmtDate(x.createdAt, locale, true)}</span></span>
                        <StatusBadge status={s} label={s === 'pending' ? (x.baseTotal ? t.priceApproval : t.approval).pending : t.quoteStatus[s]} />
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="flex flex-col gap-4">
                  {quotes.map((x, i) => {
                    const s = quoteState(x);
                    const r = unpackReason(x.rejectReason);
                    return (
                      <details key={x.id} open={i === 0} className="group rounded-xs bg-bg">
                        <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 px-4 py-3">
                          <span className="text-[15px] text-ink">v{x.version} · <span className="text-sm text-muted">{fmtDate(x.createdAt, locale, true)}</span></span>
                          <span className="flex flex-wrap items-center gap-2">
                            {x.approval === 'approved' && <Badge tone="success">{(x.baseTotal ? t.priceApproval : t.approval).approved}</Badge>}
                            {x.approval === 'rejected' ? <Badge tone="accent">{(x.baseTotal ? t.priceApproval : t.approval).rejected}</Badge> : <StatusBadge status={s} label={s === 'pending' ? (x.baseTotal ? t.priceApproval : t.approval).pending : t.quoteStatus[s]} />}
                          </span>
                        </summary>
                        <div className="flex flex-col gap-3 rounded-xs bg-white p-4 m-[5px] mt-0">
                          <p className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted">
                            <span>{q.validUntil}: {fmtValid(x.validUntil, locale)}</span>
                            {x.sentBy && names[x.sentBy] && <span>{t.sentBy}: {names[x.sentBy]}</span>}
                            {x.baseTotal && <span>{t.prevPrice}: <Money amount={x.baseTotal} currency={x.currency} /></span>}
                            {Number(x.discount) > 0 && <>
                              <span>{t.listPrice}: <Money amount={x.listTotal ?? x.total} currency={x.currency} /></span>
                              <span>{t.discount}: <Money amount={x.discount} currency={x.currency} /></span>
                            </>}
                          </p>
                          {(x.approval === 'approved' || x.approval === 'rejected') && x.approvalNote && (
                            <p className={x.approval === 'rejected' ? 'text-sm text-accent-text' : 'text-sm text-body'}>
                              {t.approvalNote}{x.approvedBy && names[x.approvedBy] ? ` (${names[x.approvedBy]})` : ''}{x.approvalNote ? `: ${x.approvalNote}` : ''}
                            </p>
                          )}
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

            {money && canQuote(o.status) && (
              <Card label={t.quotes} title={t.quoteBuilder}>
                <p className="mb-5 text-sm text-body">{t.quoteBuilderSub}</p>
                <QuoteEditor key={latest?.id ?? 0} locale={locale} orderId={o.id} initial={initialLines} initialDiscount={latest && Number(latest.discount) > 0 ? String(Number(latest.discount)) : ''} defaultCurrency={latest?.currency ?? (c.country === 'SD' ? 'USD' : 'USD')} defaultValidUntil={in14} />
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
                {runsOps(me.role) && (o.status === 'accepted' || o.status === 'processing') && (
                  <details className="rounded-xs border border-line" open={!shipments.length}>
                    <summary className="cursor-pointer list-none px-4 py-3 text-[15px] text-primary">+ {t.createShipment}</summary>
                    <div className="flex flex-col gap-4 px-4 pb-5">
                      {/* no shipment before its documents; with the card above, only the reason is repeated here */}
                      {docs.missing.length > 0 && (docs.card
                        ? <p className="text-sm text-accent-text">{sd.errors.docs}</p>
                        : <MissingDocs locale={locale} orderId={o.id} missing={docs.missing} note={ordersDict(locale).docs.forShipment} />)}
                      {!docs.missing.length && <>
                        <p className="text-sm text-body">{sd.staff.createSub}</p>
                        <CreateShipmentForm locale={locale} orderId={o.id} defaultMode={shipMode} stages={await stageLabels(locale)} />
                      </>}
                    </div>
                  </details>
                )}
              </div>
            </Card>
          </div>

          {/* side column: each card is one child of this <aside> */}
          <aside className="flex flex-col gap-5">
            {waiting && <Card title={q.behalf.title}><StaffQuoteAnswer key={waiting.id} locale={locale} orderId={o.id} quoteId={waiting.id} /></Card>}
            {o.status === 'draft' && me.role !== 'finance' && <Card title={q.behalf.sendDraft}><StaffDraftForm locale={locale} orderId={o.id} /></Card>}
            <HandoffCard locale={locale} orderId={o.id} {...handoff} />
            {o.type === 'shipping' && !['cancelled', 'rejected'].includes(o.status) && (
              // the customer's carton labels with the QR code: staff print and share the same sheet
              <LabelsCard locale={locale} orderId={o.id} side="staff" saved={labelsOf(o.details)} savedAt={fmtDate(labelsOf(o.details)?.at, locale, true)} labelsHref={`/${locale}/staff/orders/${o.id}/labels`} />
            )}
            <CreditSaleCard locale={locale} orderId={o.id} status={o.status} me={me} />
            <PurchaseStaffCard locale={locale} orderId={o.id} me={me} />
            <AcdStaffCard locale={locale} orderId={o.id} me={me} />
            {(me.role === 'admin' || me.role === 'finance') && (
              <CostForm key={o.costTotal ?? ''} locale={locale} orderId={o.id} costTotal={o.costTotal} currency={quotes.find((x) => x.status === 'accepted')?.currency ?? latest?.currency ?? 'USD'} />
            )}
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
