import 'server-only';
import { and, desc, eq, inArray, isNotNull, isNull, ne, sql } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import { getDict } from '@/lib/i18n';
import { missingDocs } from '@/modules/orders/docs-repo';
import { docsAtSend, type RequiredDoc } from '@/modules/orders/required-docs';
import { stageLabels } from '@/modules/shipments/statuses';
import type { Draft } from './draft';

// What the agent reads about the customer's account beyond one request: what waits for them, their usual choices,
// unfinished requests, the quote they may answer, the shipment's real events, their own employee and FXL's working hours.
// Everything is read for the signed-in customer only.

const day = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const money = (v: string | number | null | undefined) => (v === null || v === undefined ? null : Number(v));
/** Statuses where a shipping request still needs its documents. */
const DOCS_OPEN = ['awaiting_pricing', 'under_review', 'needs_action', 'quote_ready', 'accepted', 'processing'];
const DOC_NAME: Record<RequiredDoc, string> = { purchase_invoice: 'purchase invoice', supplier_invoice: 'commercial invoice', origin: 'certificate of origin', packing: 'packing list', bl: 'bill of lading' };

/** "What is needed from me?": requests FXL asked something about, quotes waiting for an answer, unpaid invoices, missing documents, answered tickets. */
export async function needsMe(customerId: string, locale: string) {
  const db = await getDb();
  const o = s.orders;
  const open = await db.select({ id: o.id, orderNo: o.orderNo, type: o.type, status: o.status }).from(o)
    .where(and(eq(o.customerId, customerId), inArray(o.status, DOCS_OPEN))).orderBy(desc(o.createdAt)).limit(30);
  const ids = open.map((x) => x.id);
  const link = (id: string) => `/${locale}/orders/${id}`;

  const [notes, quotes, ships, invoices, tickets] = await Promise.all([
    ids.length ? db.select({ orderId: s.orderStatusHistory.orderId, note: s.orderStatusHistory.note, at: s.orderStatusHistory.createdAt }).from(s.orderStatusHistory)
      .where(and(inArray(s.orderStatusHistory.orderId, ids), eq(s.orderStatusHistory.toStatus, 'needs_action'))).orderBy(desc(s.orderStatusHistory.createdAt)) : [],
    ids.length ? db.select({ id: s.quotes.id, orderId: s.quotes.orderId, total: s.quotes.total, currency: s.quotes.currency, validUntil: s.quotes.validUntil, notes: s.quotes.notes, version: s.quotes.version })
      .from(s.quotes).where(and(inArray(s.quotes.orderId, ids), eq(s.quotes.status, 'sent'), sql`coalesce(${s.quotes.approval}, '') not in ('pending', 'rejected')`)).orderBy(desc(s.quotes.version)) : [],
    ids.length ? db.select({ orderId: s.shippingDetails.orderId, mode: s.shippingDetails.mode, seaMethod: s.shippingDetails.seaMethod, packingMethod: s.shippingDetails.packingMethod })
      .from(s.shippingDetails).where(inArray(s.shippingDetails.orderId, ids)) : [],
    db.select({ id: s.invoices.id, invoiceNo: s.invoices.invoiceNo, total: s.invoices.total, paid: s.invoices.amountPaid, currency: s.invoices.currency, due: s.invoices.dueDate, orderId: s.invoices.orderId })
      .from(s.invoices).where(and(eq(s.invoices.customerId, customerId), inArray(s.invoices.status, ['unpaid', 'partially_paid']))).limit(20),
    db.select({ id: s.tickets.id, ticketNo: s.tickets.ticketNo, subject: s.tickets.subject }).from(s.tickets).where(and(eq(s.tickets.customerId, customerId), eq(s.tickets.status, 'answered'))).limit(10),
  ]);

  const missing: { orderNo: string; documents: string[]; link: string }[] = [];
  for (const sh of ships) {
    const ord = open.find((x) => x.id === sh.orderId);
    if (!ord) continue;
    const need = docsAtSend(sh.packingMethod, sh.mode === 'sea' && sh.seaMethod === 'lcl');
    const lack = await missingDocs(sh.orderId, need);
    if (lack?.length) missing.push({ orderNo: ord.orderNo, documents: lack.map((k) => `${k} (${DOC_NAME[k]})`), link: link(ord.id) });
  }
  const orderNo = (id: string) => open.find((x) => x.id === id)?.orderNo ?? null;
  return {
    fxlAskedSomething: open.filter((x) => x.status === 'needs_action').map((x) => ({ orderNo: x.orderNo, whatFxlAsked: notes.find((n) => n.orderId === x.id)?.note ?? null, link: link(x.id) })),
    quotesWaitingForAnswer: open.filter((x) => x.status === 'quote_ready').map((x) => {
      const q = quotes.find((y) => y.orderId === x.id);
      return { orderNo: x.orderNo, total: money(q?.total), currency: q?.currency ?? null, validUntil: day(q?.validUntil), fxlNote: q?.notes ?? null, link: link(x.id) };
    }),
    unpaidInvoices: invoices.map((i) => ({ invoiceNo: i.invoiceNo, orderNo: orderNo(i.orderId), left: Math.round(((money(i.total) ?? 0) - (money(i.paid) ?? 0)) * 100) / 100, currency: i.currency, due: day(i.due), link: `/${locale}/invoices/${i.id}` })),
    missingDocuments: missing,
    ticketsAnswered: tickets.map((t) => ({ ticketNo: t.ticketNo, subject: t.subject, link: `/${locale}/support/${t.id}` })),
  };
}

/** The customer's usual choices from their last shipping requests and the suppliers they named, plus unfinished requests. */
export async function customerHabits(customerId: string, chatId: string, locale: string) {
  const db = await getDb();
  const o = s.orders, d = s.shippingDetails;
  const last = await db.select({
    orderNo: o.orderNo, at: o.createdAt, destCountry: d.destCountry, destCityId: d.destCityId, cnCityId: d.cnCityId, mode: d.mode, seaMethod: d.seaMethod, delivery: d.delivery, portId: d.portId,
  }).from(o).innerJoin(d, eq(d.orderId, o.id)).where(and(eq(o.customerId, customerId), ne(o.status, 'draft'))).orderBy(desc(o.createdAt)).limit(5);
  const cityIds = [...new Set(last.flatMap((r) => [r.destCityId, r.cnCityId]).filter((x): x is number => typeof x === 'number'))];
  const [cities, suppliers, drafts, chats] = await Promise.all([
    cityIds.length ? db.select({ id: s.cities.id, ar: s.cities.nameAr, en: s.cities.nameEn }).from(s.cities).where(inArray(s.cities.id, cityIds)) : [],
    db.selectDistinct({ name: s.orderSuppliers.name, contact: s.orderSuppliers.phoneWechat }).from(s.orderSuppliers).innerJoin(o, eq(o.id, s.orderSuppliers.orderId)).where(eq(o.customerId, customerId)).limit(5),
    db.select({ id: o.id, orderNo: o.orderNo, type: o.type, at: o.createdAt }).from(o).where(and(eq(o.customerId, customerId), eq(o.status, 'draft'))).orderBy(desc(o.createdAt)).limit(5),
    db.select({ id: s.agentChats.id, title: s.agentChats.title, draft: s.agentChats.draft, at: s.agentChats.updatedAt }).from(s.agentChats)
      .where(and(eq(s.agentChats.customerId, customerId), ne(s.agentChats.id, chatId), isNull(s.agentChats.orderId))).orderBy(desc(s.agentChats.updatedAt)).limit(10),
  ]);
  const city = (id: number | null) => { const c = cities.find((x) => x.id === id); return c ? { id: c.id, name: locale === 'ar' ? c.ar : c.en } : null; };
  /** A chat whose request has real answers in it (more than the send key). */
  const started = (dr: unknown) => { const x = (dr ?? {}) as Draft; return Object.keys(x).some((k) => k !== 'key' && k !== 'service') || Object.keys(x.form ?? {}).length > 0; };
  return {
    lastShippingRequests: last.map((r) => ({
      orderNo: r.orderNo, date: day(r.at), destCountry: r.destCountry, destCity: city(r.destCityId), chinaCity: city(r.cnCityId), mode: r.mode, seaMethod: r.seaMethod, delivery: r.delivery, portId: r.portId,
    })),
    suppliersUsedBefore: suppliers,
    unfinishedRequestsInPortal: drafts.map((x) => ({ orderNo: x.orderNo, type: x.type, started: day(x.at), link: `/${locale}/orders/${x.id}` })),
    unfinishedRequestsInEarlierChats: chats.filter((c) => started(c.draft)).slice(0, 3).map((c) => ({ chatId: c.id, title: c.title, lastActive: day(c.at), service: (c.draft as Draft).service ?? 'shipping' })),
  };
}

/** The request prepared in an earlier chat of this customer, to continue it here. Files not yet sent stay the customer's own. */
export async function earlierDraft(customerId: string, chatId: string): Promise<Draft | null> {
  const db = await getDb();
  const [c] = await db.select({ draft: s.agentChats.draft }).from(s.agentChats)
    .where(and(eq(s.agentChats.id, chatId), eq(s.agentChats.customerId, customerId), isNull(s.agentChats.orderId))).limit(1);
  return (c?.draft as Draft | undefined) ?? null;
}

/** The customer's own order by number. */
export async function ownOrder(customerId: string, orderNo: string) {
  const db = await getDb();
  const [r] = await db.select({ id: s.orders.id, orderNo: s.orders.orderNo, status: s.orders.status, type: s.orders.type }).from(s.orders)
    .where(and(eq(s.orders.customerId, customerId), sql`upper(${s.orders.orderNo}) = ${orderNo.trim().toUpperCase()}`)).limit(1);
  return r ?? null;
}

/** The quote the customer can answer on this order now, if any. */
export async function answerableQuote(orderId: string) {
  const db = await getDb();
  const [q] = await db.select({ id: s.quotes.id, total: s.quotes.total, currency: s.quotes.currency, validUntil: s.quotes.validUntil, notes: s.quotes.notes, version: s.quotes.version })
    .from(s.quotes).where(and(eq(s.quotes.orderId, orderId), eq(s.quotes.status, 'sent'), sql`coalesce(${s.quotes.approval}, '') not in ('pending', 'rejected')`))
    .orderBy(desc(s.quotes.version)).limit(1);
  if (!q || (q.validUntil && q.validUntil.getTime() < Date.now())) return null;
  return q;
}

/** The latest events of the order's shipment, with the stage names the owner chose. */
export async function shipmentEvents(orderId: string, locale: string) {
  const db = await getDb();
  const [ship] = await db.select({ id: s.shipments.id, trackingNo: s.shipments.trackingNo, stage: s.shipments.stage, eta: s.shipments.eta, containerNo: s.shipments.containerNo, carrier: s.shipments.carrier })
    .from(s.shipments).where(eq(s.shipments.orderId, orderId)).limit(1);
  if (!ship) return null;
  const [ev, names] = await Promise.all([
    db.select({ stage: s.shipmentEvents.stage, location: s.shipmentEvents.location, note: s.shipmentEvents.note, at: s.shipmentEvents.occurredAt })
      .from(s.shipmentEvents).where(eq(s.shipmentEvents.shipmentId, ship.id)).orderBy(desc(s.shipmentEvents.occurredAt)).limit(8),
    stageLabels(locale),
  ]);
  return {
    trackingNo: ship.trackingNo, stage: names[ship.stage] ?? ship.stage, eta: day(ship.eta), containerNo: ship.containerNo, carrier: ship.carrier,
    events: ev.map((e) => ({ stage: names[e.stage] ?? e.stage, location: e.location, note: e.note, at: day(e.at) })),
    link: `/${locale}/shipments/${ship.id}`,
  };
}

/** The customer's own employee (sales owner), when they have one who is active. */
export async function customerOwner(customerId: string) {
  const db = await getDb();
  const [r] = await db.select({ id: s.staffUsers.id, name: s.staffUsers.name }).from(s.customers)
    .innerJoin(s.staffUsers, eq(s.staffUsers.id, s.customers.ownerId))
    .where(and(eq(s.customers.id, customerId), isNotNull(s.customers.ownerId), eq(s.staffUsers.status, 'active'))).limit(1);
  return r ?? null;
}

/** The customer's saved addresses (for customs delivery and transport). */
export async function addressesOf(customerId: string) {
  const db = await getDb();
  const a = s.addresses;
  return db.select({ id: a.id, country: a.country, label: a.label, recipient: a.recipientName, district: a.district, street: a.street, cityId: a.cityId })
    .from(a).where(eq(a.customerId, customerId)).limit(10);
}

/**
 * FXL's official working hours, Saudi time: Sunday to Thursday, 9:00 to 17:00 by default. ASSUMPTION until FXL confirms:
 * AGENT_WORK_DAYS (0 = Sunday … 6 = Saturday, comma separated) and AGENT_WORK_HOURS ("9-17") change it without a release.
 */
export function workingHours(now = new Date()) {
  const days = (process.env.AGENT_WORK_DAYS || '0,1,2,3,4').split(',').map(Number).filter((n) => n >= 0 && n <= 6);
  const [from, to] = (process.env.AGENT_WORK_HOURS || '9-17').split('-').map(Number);
  const ksa = new Date(now.getTime() + 3 * 3_600_000);
  const h = ksa.getUTCHours() + ksa.getUTCMinutes() / 60;
  const open = days.includes(ksa.getUTCDay()) && h >= from && h < to;
  const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  let next = '';
  if (!open) {
    for (let i = 0; i < 8; i++) {
      const d = new Date(ksa.getTime() + i * 86_400_000);
      if (days.includes(d.getUTCDay()) && (i > 0 || h < from)) { next = `${i === 0 ? 'today' : i === 1 ? 'tomorrow' : names[d.getUTCDay()]} at ${from}:00 Saudi time`; break; }
    }
  }
  return { open, hours: `${days.map((d) => names[d]).join(', ')}, ${from}:00 to ${to}:00 Saudi time`, nextOpen: next || null };
}

export const statusName = (locale: string, st: string) => (getDict(locale).orders.status as Record<string, string>)[st] ?? st;
