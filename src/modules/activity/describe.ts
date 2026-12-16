// Turns audit rows into plain sentences with real names: codes, ids and raw data never reach the page.
// Names are read in batches for the rows of one page (20 at most).
import 'server-only';
import { inArray, type AnyColumn } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import { fmtDate } from '@/lib/format';
import { getDict, intlTag } from '@/lib/i18n';
import { matches } from '@/lib/search';
import { acdDict } from '@/modules/acd/i18n';
import { dict as billingDict } from '@/modules/billing/i18n';
import { dict as claimsDict } from '@/modules/claims/i18n';
import { crmDictWithStages } from '@/modules/crm/stages';
import { ksaDay } from '@/modules/finance/fx';
import { dict as financeDict } from '@/modules/finance/i18n';
import { handoffDict } from '@/modules/handoff/i18n';
import { portLabel } from '@/modules/pricing/ports';
import { purchasingDict } from '@/modules/purchasing/i18n';
import { dict as quotesDict } from '@/modules/quotes/i18n';
import { dict as inspectionDict } from '@/modules/services/inspection/i18n';
import { shipDict } from '@/modules/shipments/statuses';
import { dict as staffDict } from '@/modules/staff/i18n';
import { storeAdminDict, storeText } from '@/modules/store/admin-i18n';
import { tasksDict, taskTitle } from '@/modules/tasks/i18n';
import { dict as warehouseDict } from '@/modules/warehouse/i18n';
import { activityDict, FIELDS, SECTIONS, sectionOf, TEXTS, textIn } from './texts';
import type { IconName } from '@/ui/icons';

export type AuditRow = { id: number; actorType: string; actorId: string | null; action: string; entity: string; entityId: string; diff: unknown; createdAt: Date; staffName: string | null; customerName: string | null };
export type Detail = { label: string; before?: string; after: string };
export type Activity = { id: number; icon: IconName; section: string; who: string; tag: string | null; text: string; href: string | null; when: string; details: Detail[]; known: boolean };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const empty = (v: unknown) => v === null || v === undefined || v === '' || v === false || (Array.isArray(v) && !v.length);
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/;
/** Keeps a value (a number, a Latin name) in its place inside a sentence of the other direction. */
const iso = (v: string) => `⁨${v}⁩`;

const STAFF_KEYS = new Set(['ownerId', 'assigneeId', 'assignedStaffId', 'assignees', 'members']);
const ORDER_KEYS = new Set(['orderId', 'forOrderId']);
const MONEY_KEYS = new Set(['amount', 'total', 'discount', 'listTotal', 'claimed', 'confirmed', 'decidedAmount', 'goodsValue', 'freightValue', 'unitPrice']);
const USD_KEYS = new Set(['revenueUsd', 'costUsd', 'netUsd', 'differenceUsd']);

// ---------------------------------------------------------------- names
async function loadNames(rows: AuditRow[], locale: string) {
  const db = await getDb();
  const want: Record<string, Set<string>> = {};
  const ask = (kind: string, id: unknown) => {
    if (Array.isArray(id)) { id.forEach((x) => ask(kind, x)); return; }
    if (id !== null && id !== undefined && id !== '') (want[kind] ??= new Set()).add(String(id));
  };
  for (const r of rows) {
    ask(r.entity, r.entityId);
    const scan = (d: unknown) => {
      if (!isObj(d)) return;
      for (const [k, v] of Object.entries(d)) {
        if (STAFF_KEYS.has(k)) ask('staff', v);
        else if (ORDER_KEYS.has(k)) ask('order', v);
        else if (k === 'customerId') ask('customer', v);
        else if (k === 'containerId') ask('container', v);
        else if (k === 'projectId') ask('task_project', v);
        else if (k === 'shipmentId') ask('shipment', v);
        else if (k === 'productId') ask('store_product', v);
        else if (k === 'categoryId') ask('store_category', v);
        else if (k === 'changes' && isObj(v)) for (const [f, pair] of Object.entries(v)) { if (f === 'categoryId') ask('store_category', pair); }
        else if (k === 'from' || k === 'to') scan(v);
      }
    };
    scan(r.diff);
    if (r.action === 'warehouse.for_order' && isObj(r.diff)) ask('order', r.diff.to);
  }
  const uuids = (kind: string) => [...(want[kind] ?? [])].filter((x) => UUID.test(x));
  const ints = (kind: string) => [...(want[kind] ?? [])].filter((x) => /^\d{1,9}$/.test(x)).map(Number);
  const read = async <T extends { id: string | number }>(ids: (string | number)[], q: () => Promise<T[]>) => new Map((ids.length ? await q() : []).map((r) => [String(r.id), r]));
  const of = (col: AnyColumn, ids: (string | number)[]) => inArray(col, ids);

  // records that point to others first, so the second round can read those names too
  const [tasks, quotes, approvals, acd, invoices, payments, shipments, storeRequests] = await Promise.all([
    read(uuids('staff_task'), () => db.select({ id: s.staffTasks.id, title: s.staffTasks.title, kind: s.staffTasks.kind, customerId: s.staffTasks.customerId }).from(s.staffTasks).where(of(s.staffTasks.id, uuids('staff_task')))),
    read(ints('quote'), () => db.select({ id: s.quotes.id, orderId: s.quotes.orderId, currency: s.quotes.currency }).from(s.quotes).where(of(s.quotes.id, ints('quote')))),
    read(uuids('approval_request'), () => db.select({ id: s.approvalRequests.id, orderId: s.approvalRequests.orderId }).from(s.approvalRequests).where(of(s.approvalRequests.id, uuids('approval_request')))),
    read(uuids('acd_certificate'), () => db.select({ id: s.acdCertificates.id, orderId: s.acdCertificates.orderId }).from(s.acdCertificates).where(of(s.acdCertificates.id, uuids('acd_certificate')))),
    read(uuids('invoice'), () => db.select({ id: s.invoices.id, no: s.invoices.invoiceNo, currency: s.invoices.currency }).from(s.invoices).where(of(s.invoices.id, uuids('invoice')))),
    read(uuids('payment'), () => db.select({ id: s.payments.id, invoiceId: s.payments.invoiceId }).from(s.payments).where(of(s.payments.id, uuids('payment')))),
    read(ints('shipment'), () => db.select({ id: s.shipments.id, no: s.shipments.trackingNo, orderId: s.shipments.orderId }).from(s.shipments).where(of(s.shipments.id, ints('shipment')))),
    read(uuids('store_quote_request'), () => db.select({ id: s.storeQuoteRequests.id, productId: s.storeQuoteRequests.productId }).from(s.storeQuoteRequests).where(of(s.storeQuoteRequests.id, uuids('store_quote_request')))),
  ]);
  for (const t of tasks.values()) ask('customer', t.customerId);
  for (const m of [quotes, approvals, acd, shipments]) for (const x of m.values()) ask('order', x.orderId);
  for (const p of payments.values()) ask('invoice', p.invoiceId);
  for (const r of storeRequests.values()) ask('store_product', r.productId);

  const [staff, customers, orders, paidInvoices, containers, receipts, batches, tickets, claims, projects, labels, cats, products, storeCats, accounts, entries, transfers, vouchers, journal, trips, statuses] = await Promise.all([
    read(uuids('staff'), () => db.select({ id: s.staffUsers.id, name: s.staffUsers.name }).from(s.staffUsers).where(of(s.staffUsers.id, uuids('staff')))),
    read(uuids('customer'), () => db.select({ id: s.customers.id, name: s.customers.fullName }).from(s.customers).where(of(s.customers.id, uuids('customer')))),
    read(uuids('order'), () => db.select({ id: s.orders.id, no: s.orders.orderNo }).from(s.orders).where(of(s.orders.id, uuids('order')))),
    read(uuids('invoice'), () => db.select({ id: s.invoices.id, no: s.invoices.invoiceNo, currency: s.invoices.currency }).from(s.invoices).where(of(s.invoices.id, uuids('invoice')))),
    read(uuids('container'), () => db.select({ id: s.containers.id, name: s.containers.number }).from(s.containers).where(of(s.containers.id, uuids('container')))),
    read(uuids('warehouse_receipt'), () => db.select({ id: s.warehouseReceipts.id, name: s.warehouseReceipts.receiptNo }).from(s.warehouseReceipts).where(of(s.warehouseReceipts.id, uuids('warehouse_receipt')))),
    read(uuids('warehouse_consolidation'), () => db.select({ id: s.warehouseConsolidations.id, name: s.warehouseConsolidations.batchNo }).from(s.warehouseConsolidations).where(of(s.warehouseConsolidations.id, uuids('warehouse_consolidation')))),
    read(uuids('ticket'), () => db.select({ id: s.tickets.id, name: s.tickets.ticketNo }).from(s.tickets).where(of(s.tickets.id, uuids('ticket')))),
    read(uuids('claim'), () => db.select({ id: s.claims.id, name: s.claims.claimNo }).from(s.claims).where(of(s.claims.id, uuids('claim')))),
    read(uuids('task_project'), () => db.select({ id: s.taskProjects.id, name: s.taskProjects.name }).from(s.taskProjects).where(of(s.taskProjects.id, uuids('task_project')))),
    read(uuids('task_label'), () => db.select({ id: s.taskLabels.id, name: s.taskLabels.name }).from(s.taskLabels).where(of(s.taskLabels.id, uuids('task_label')))),
    read(ints('fin_category'), () => db.select({ id: s.finCategories.id, ar: s.finCategories.nameAr, en: s.finCategories.nameEn }).from(s.finCategories).where(of(s.finCategories.id, ints('fin_category')))),
    read(uuids('store_product'), () => db.select({ id: s.storeProducts.id, name: s.storeProducts.name }).from(s.storeProducts).where(of(s.storeProducts.id, uuids('store_product')))),
    read(uuids('store_category'), () => db.select({ id: s.storeCategories.id, name: s.storeCategories.name }).from(s.storeCategories).where(of(s.storeCategories.id, uuids('store_category')))),
    read(uuids('account'), () => db.select({ id: s.accounts.id, ar: s.accounts.nameAr, en: s.accounts.nameEn }).from(s.accounts).where(of(s.accounts.id, uuids('account')))),
    read(uuids('fin_entry'), () => db.select({ id: s.finEntries.id, name: s.finEntries.entryNo }).from(s.finEntries).where(of(s.finEntries.id, uuids('fin_entry')))),
    read(uuids('fin_transfer'), () => db.select({ id: s.finTransfers.id, name: s.finTransfers.transferNo }).from(s.finTransfers).where(of(s.finTransfers.id, uuids('fin_transfer')))),
    read(uuids('voucher'), () => db.select({ id: s.vouchers.id, name: s.vouchers.voucherNo }).from(s.vouchers).where(of(s.vouchers.id, uuids('voucher')))),
    read(uuids('journal_entry'), () => db.select({ id: s.journalEntries.id, name: s.journalEntries.entryNo }).from(s.journalEntries).where(of(s.journalEntries.id, uuids('journal_entry')))),
    read(uuids('price_trip'), () => db.select({ id: s.priceTrips.id, loadPort: s.priceTrips.loadPort, destPort: s.priceTrips.destPort, carrier: s.priceTrips.carrier, departOn: s.priceTrips.departOn }).from(s.priceTrips).where(of(s.priceTrips.id, uuids('price_trip')))),
    read(ints('shipment_status'), () => db.select({ id: s.shipmentStatuses.id, ar: s.shipmentStatuses.labelAr, en: s.shipmentStatuses.labelEn }).from(s.shipmentStatuses).where(of(s.shipmentStatuses.id, ints('shipment_status')))),
  ]);

  const td = tasksDict(locale);
  const two = (r?: { ar: string; en: string | null }) => (r ? (locale !== 'ar' ? r.en || r.ar : r.ar) : undefined);
  const task = (id: string) => { const t = tasks.get(id); return t && taskTitle(td, { kind: t.kind, title: t.title, customer: customers.get(String(t.customerId))?.name }); };
  /** The current name of a record, or undefined when it no longer exists. */
  const name = (entity: string, id: unknown): string | undefined => {
    const k = String(id);
    switch (entity) {
      case 'staff': return staff.get(k)?.name;
      case 'customer': return customers.get(k)?.name;
      case 'order': return orders.get(k)?.no;
      case 'shipment': return shipments.get(k)?.no;
      case 'invoice': return paidInvoices.get(k)?.no;
      case 'container': return containers.get(k)?.name;
      case 'warehouse_receipt': return receipts.get(k)?.name;
      case 'warehouse_consolidation': return batches.get(k)?.name;
      case 'ticket': return tickets.get(k)?.name;
      case 'claim': return claims.get(k)?.name;
      case 'staff_task': return task(k);
      case 'task_project': return projects.get(k)?.name;
      case 'task_label': return labels.get(k)?.name;
      case 'fin_category': return two(cats.get(k));
      case 'account': return two(accounts.get(k));
      case 'shipment_status': return two(statuses.get(k));
      case 'fin_entry': return entries.get(k)?.name;
      case 'fin_transfer': return transfers.get(k)?.name;
      case 'voucher': return vouchers.get(k)?.name;
      case 'journal_entry': return journal.get(k)?.name;
      case 'store_product': return products.has(k) ? storeText(products.get(k)!.name, locale) : undefined;
      case 'store_category': return storeCats.has(k) ? storeText(storeCats.get(k)!.name, locale) : undefined;
      case 'store_quote_request': return name('store_product', storeRequests.get(k)?.productId);
      default: return undefined;
    }
  };
  /** The order a record belongs to. */
  const orderOf = (r: AuditRow, d: Obj): string | undefined => {
    if (r.entity === 'order') return r.entityId;
    if (typeof d.orderId === 'string') return d.orderId;
    const m = { quote: quotes, approval_request: approvals, acd_certificate: acd, shipment: shipments }[r.entity];
    return m?.get(r.entityId)?.orderId ?? undefined;
  };
  const invoiceOf = (r: AuditRow) => paidInvoices.get(r.entity === 'payment' ? String(payments.get(r.entityId)?.invoiceId) : r.entityId);
  return { name, orderOf, invoiceOf, quoteCurrency: (id: string) => quotes.get(id)?.currency, trip: (id: string) => trips.get(id), hasPayment: (id: string) => payments.has(id), hasTrip: (id: string) => trips.has(id) };
}
type Names = Awaited<ReturnType<typeof loadNames>>;

// ---------------------------------------------------------------- words
/** Fills a sentence; a [part] with an unknown value is dropped. */
function fillText(t: string, v: Record<string, string | undefined>) {
  return t.replace(/\[([^\]]*)\]/g, (_, part: string) => ([...part.matchAll(/\{(\w+)\}/g)].every(([, k]) => v[k]) ? part : ''))
    .replace(/\{(\w+)\}/g, (_, k: string) => (v[k] ? iso(v[k]!) : '')).replace(/\s{2,}/g, ' ').trim();
}

async function labels(locale: string) {
  const [ship, crm] = await Promise.all([shipDict(locale), crmDictWithStages(locale)]);
  return {
    ship: ship.stages as Record<string, string>, crm, tasks: tasksDict(locale), staff: staffDict(locale), claims: claimsDict(locale), acd: acdDict(locale), billing: billingDict(locale),
    finance: financeDict(locale), purchase: purchasingDict(locale).stages, quotes: quotesDict(locale), inspection: inspectionDict(locale).results as Record<string, string>,
    store: storeAdminDict(locale), warehouse: warehouseDict(locale), handoff: handoffDict(locale).depts, portal: getDict(locale),
  };
}
type Labels = Awaited<ReturnType<typeof labels>>;

/** Words for a stored code. Undefined when the field is not a list of codes, null when the code has no words (then it is not shown). */
function coded(r: AuditRow, key: string, v: string, l: Labels, locale: string): string | null | undefined {
  const a = activityDict(locale);
  const pick = (m: Record<string, string>) => m[v] ?? null;
  const status = () => {
    if (r.action === 'purchase.stage') return pick(l.purchase);
    if (r.action === 'warehouse.condition') return pick(l.warehouse.condition);
    if (r.action === 'staff.role') return pick(l.staff.roles);
    if (r.action === 'supplier_payment.recorded') return null;
    switch (r.entity) {
      case 'order': return pick(l.portal.orders.status);
      case 'shipment': case 'container': return pick(l.ship);
      case 'staff_task': return pick(l.tasks.statuses);
      case 'task_project': return pick(l.tasks.proj.statuses);
      case 'ticket': return pick(l.staff.ticketStatus);
      case 'claim': return pick(l.claims.status);
      case 'acd_certificate': return pick(l.acd.statuses);
      case 'store_quote_request': return pick(l.store.requests.status);
      default: return null;
    }
  };
  switch (key) {
    case 'status': return status();
    case 'stage': return pick(r.entity === 'customer' ? l.crm.stages : l.ship);
    case 'role': return pick(l.staff.roles);
    case 'priority': return pick(l.tasks.priorities);
    case 'repeat': return v === 'none' ? null : pick(l.tasks.repeats);
    case 'seriousness': return pick(l.crm.serious);
    case 'source': return r.entity === 'customer' ? pick(l.crm.sources) : null;
    case 'type': return pick(l.portal.orders.tabs);
    case 'method': return pick(l.billing.method);
    case 'how': return pick(l.quotes.behalf.channels);
    case 'dept': return pick(l.handoff);
    case 'by': return r.entity === 'acd_certificate' ? pick(a.acdBy) : null;
    case 'result': return pick(l.inspection);
    case 'goodsMatch': return pick(l.warehouse.check.match);
    case 'permits': return pick(l.warehouse.check.permits);
    case 'condition': return pick(l.warehouse.condition);
    case 'costType': return pick(l.finance.costType);
    case 'kind': return r.entity === 'claim' ? pick(l.claims.kind) : r.entity === 'invoice' ? pick(l.billing.kind) : null;
    default: return undefined;
  }
}

const monthName = (m: string, locale: string) => new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : locale !== 'ar' ? 'en-GB' : 'ar-u-nu-latn-ca-gregory', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${m}-01T00:00:00Z`));
const money = (v: unknown, cur?: unknown) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? undefined
  : `${Number(v).toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(Number(v)) ? 0 : 2, maximumFractionDigits: 2 })}${typeof cur === 'string' && cur ? ` ${cur}` : ''}`);

function describe(r: AuditRow, n: Names, l: Labels, locale: string): Activity {
  const a = activityDict(locale);
  const d: Obj = isObj(r.diff) ? r.diff : {};
  const from = isObj(d.from) ? d.from : undefined;
  const to = isObj(d.to) ? d.to : undefined;
  const inv = r.entity === 'invoice' || r.entity === 'payment' ? n.invoiceOf(r) : undefined;
  const cur = d.currency ?? to?.currency ?? inv?.currency ?? (r.entity === 'quote' ? n.quoteCurrency(r.entityId) : undefined);

  /** A stored value in words, or null when there is nothing a person can read in it. */
  const show = (key: string, v: unknown, c: unknown = cur): string | null => {
    if (v === null || v === undefined || v === '') return null;
    if (Array.isArray(v)) {
      if (STAFF_KEYS.has(key)) return v.map((x) => n.name('staff', x) ?? a.former).join(locale !== 'ar' ? ', ' : '، ') || null;
      if (key === 'files' && v.every((x) => typeof x === 'string' && !UUID.test(x))) return v.join(locale !== 'ar' ? ', ' : '، ') || null;
      return ['shipments', 'receipts', 'images', 'photos', 'lines', 'files'].includes(key) ? String(v.length) : null;
    }
    if (isObj(v)) return typeof v.ar === 'string' ? storeText(v as { ar: string; en?: string; zh?: string }, locale) || null : null;
    if (typeof v === 'boolean') return MONEY_KEYS.has(key) ? null : v ? a.yes : a.no;
    const t = String(v).trim();
    if (STAFF_KEYS.has(key)) return n.name('staff', t) ?? a.former;
    if (ORDER_KEYS.has(key)) return n.name('order', t) ?? null;
    if (key === 'customerId') return n.name('customer', t) ?? null;
    if (key === 'containerId') return n.name('container', t) ?? null;
    if (key === 'projectId') return n.name('task_project', t) ?? null;
    if (key === 'productId') return n.name('store_product', t) ?? null;
    if (key === 'categoryId') return n.name('store_category', t) ?? null;
    if (UUID.test(t)) return null;
    if (key === 'commissionRate') return `${Number(t)}%`;
    if (key === 'loadPort' || key === 'destPort') return portLabel(t, locale !== 'ar' ? 'en' : 'ar');
    if (MONEY_KEYS.has(key) && Number.isFinite(Number(t))) return money(t, c) ?? null;
    if (USD_KEYS.has(key)) return money(t, 'USD') ?? null;
    if (key === 'reason' && /^[a-z_]+\.[a-z_]+$/.test(t)) return null; // written by the system, not by a person
    if (key === 'reason' && r.action === 'quote.reject') { // "price_high — what the customer wrote"
      const [code, ...rest] = t.split(' — ');
      const known = (l.quotes.reasons as Record<string, string>)[code];
      return known ? [known, ...rest].join(' — ') : t;
    }
    if (key === 'country' && /^[A-Z]{2}$/.test(t)) return new Intl.DisplayNames([intlTag(locale)], { type: 'region' }).of(t) ?? t;
    if (key === 'rate') return Number(t) === 1 ? null : String(Number(t));
    if (key === 'model' && r.entity === 'staff') return null; // the AI model's technical name
    if (DAY.test(t)) return fmtDate(t, locale);
    if (ISO.test(t)) return fmtDate(t, locale, key !== 'followUpAt');
    const code = coded(r, key, t, l, locale);
    return code === undefined ? t : code;
  };
  const trip = (t: unknown) => {
    if (!isObj(t) || !t.destPort) return undefined;
    const lang = locale !== 'ar' ? 'en' : 'ar';
    return [`${portLabel(String(t.loadPort), lang)} ${lang === 'en' ? '→' : '←'} ${portLabel(String(t.destPort), lang)}`, t.carrier && iso(String(t.carrier)), t.departOn && fmtDate(String(t.departOn), locale)].filter(Boolean).join(locale !== 'ar' ? ', ' : '، ');
  };

  // ---- the sentence
  let variant = '';
  if (r.action === 'task.status' && d.from === 'todo' && d.to === 'in_progress') variant = 'start';
  if (r.action === 'staff.password' && r.actorId === r.entityId) variant = 'self';
  if (r.action === 'staff.sales' && from && to && Number(from.commissionRate) === Number(to.commissionRate)) variant = from.teamLead === to.teamLead ? 'same' : to.teamLead ? 'lead' : 'unlead';
  if (r.action === 'customer.crm') variant = d.done ? 'done' : d.bulk ? 'assign' : '';
  if (r.action === 'warehouse.for_order' && !d.to && !d.orderId) variant = 'off';
  if (r.action === 'store.quote_request' && r.actorType === 'staff') variant = 'staff';

  if (r.action === 'invoice.issue' && r.actorType === 'customer') variant = 'accepted';

  const live = n.name(r.entity, r.entityId);
  const orderId = n.orderOf(r, d);
  const day = /^(\d{4}-\d{2}-\d{2}):([A-Z]{3})$/.exec(r.entityId);
  const word = (v: unknown) => (typeof v === 'string' && v ? show('status', v) ?? undefined : undefined);
  const texts = (list: unknown) => (Array.isArray(list) ? (list as Obj[]).find((x) => x.locale === (locale !== 'ar' ? 'en' : 'ar')) : undefined);
  const renamed = isObj(d.changes) && Array.isArray(d.changes.name) ? d.changes.name[1] : undefined;
  const stored = [d.title, d.name, renamed, d.receiptNo, d.batchNo, d.number, d.invoiceNo, d.entryNo, d.transferNo, d.voucherNo, d.trackingNo, d.ticketNo, locale !== 'ar' ? d.nameEn || d.nameAr : d.nameAr, locale !== 'ar' ? d.labelEn || d.labelAr : d.labelAr]
    .map((v) => show('name', v)).find(Boolean);
  const values: Record<string, string | undefined> = {
    name: r.entity === 'staff_task' && r.action !== 'task.delete' ? live : live ?? (r.entity === 'notification_template' ? undefined : stored ?? undefined),
    file: typeof d.name === 'string' ? d.name : undefined,
    order: (orderId && n.name('order', orderId)) || (typeof d.orderNo === 'string' ? d.orderNo : undefined),
    customer: n.name('customer', d.customerId), owner: n.name('staff', d.ownerId), shipment: n.name('shipment', d.shipmentId),
    invoice: inv?.no ?? (typeof d.invoiceNo === 'string' ? d.invoiceNo : undefined),
    amount: money(d.amount, cur), total: money(d.total, cur), discount: money(d.discount, cur), confirmed: money(d.confirmed, cur), perCbm: money(d.pricePerCbm, d.currency),
    from: word(d.from), to: word(d.to), stage: word(d.to), by: show('by', d.by) ?? undefined, dept: show('dept', d.dept) ?? undefined,
    n: d.count ? String(d.count) : undefined, score: d.score !== undefined ? String(d.score) : undefined, days: d.days ? String(d.days) : undefined, cartons: d.cartons ? String(d.cartons) : undefined,
    added: typeof d.added === 'number' ? String(d.added) : undefined, cur: day?.[2], rate: d.rate ? String(Number(d.rate)) : undefined,
    monthOf: /^\d{4}-\d{2}$/.test(r.entityId) ? monthName(r.entityId, locale) : undefined,
    toOrder: n.name('order', d.to) ?? n.name('order', d.orderId),
    trip: trip(d.trip) ?? trip(n.trip(r.entityId)),
  };
  if (r.action === 'staff.username' || r.action === 'customer.email' || r.action === 'customer.phone') Object.assign(values, { from: show('username', d.from) ?? undefined, to: show('username', d.to) ?? undefined });
  if (r.action === 'staff.sales') Object.assign(values, { from: show('commissionRate', from?.commissionRate) ?? undefined, to: show('commissionRate', to?.commissionRate) ?? undefined });
  if (r.action === 'order.cost') Object.assign(values, { from: money(d.from), to: money(d.to) });
  if (r.entity === 'notification_template') values.name = show('title', texts(d.to)?.title ?? texts(d.from)?.title) ?? undefined;

  const pair = TEXTS[`${r.action}#${variant}`] ?? TEXTS[r.action];
  const sec = sectionOf(r.entity);
  const section = sec ? textIn([SECTIONS[sec].ar, SECTIONS[sec].en], locale) : '';
  const text = pair ? fillText(textIn(pair, locale), values) : section ? a.otherIn.replace('{s}', section) : a.other;

  // ---- what else changed
  const details: Detail[] = [];
  const label = (k: string) => (FIELDS[k] ? textIn(FIELDS[k], locale) : null);
  const change = (k: string, before: unknown, after: unknown, beforeCur?: unknown) => {
    const f = label(k);
    if (!f || JSON.stringify(before ?? null) === JSON.stringify(after ?? null)) return;
    const [x, y] = [show(k, before, beforeCur ?? cur), show(k, after)];
    if (x === y || (x === null && y === null)) return;
    if (x && y && text.includes(iso(x)) && text.includes(iso(y))) return;
    details.push({ label: f, before: x ?? a.none, after: y ?? a.none });
  };
  const value = (k: string, v: unknown) => {
    const f = label(k);
    // the currency is written next to the amounts; "a note was added" without its text says nothing
    if (!f || empty(v) || k === 'currency' || v === true && k === 'note' || MONEY_KEYS.has(k) && Number(v) === 0) return;
    const y = show(k, v);
    if (y && !text.includes(iso(y))) details.push({ label: f, after: y });
  };
  if (Array.isArray(r.diff) && (r.entity === 'crm_stages' || r.entity === 'shipment_stage_labels')) {
    for (const x of r.diff as Obj[]) {
      const k = String(x.key);
      const name = show('name', locale !== 'ar' ? x.labelEn : x.labelAr);
      const built = (r.entity === 'crm_stages' ? l.crm.stages : l.ship)[k];
      if (name) details.push({ label: built ?? a.what, after: name });
    }
  } else if (r.entity === 'notification_template') {
    const [x, y] = [texts(d.from), texts(d.to)];
    for (const k of ['title', 'body']) change(k, x?.[k], y?.[k]);
  } else if (isObj(d.changes)) {
    for (const [k, p] of Object.entries(d.changes)) if (Array.isArray(p)) change(k, p[0], p[1]);
  } else if (isObj(d.values)) {
    for (const [k, v] of Object.entries(d.values)) if (!['loadPort', 'destPort', 'carrier', 'departOn'].includes(k)) value(k, v);
  } else if (Array.isArray(d.trips)) {
    for (const t of d.trips.slice(0, 20)) { const x = trip(isObj(t) && isObj(t.trip) ? t.trip : t); if (x) details.push({ label: a.trips, after: x }); }
  } else if (from && to) {
    for (const k of Object.keys({ ...from, ...to })) if (k in to) change(k, from[k], to[k], from.currency);
    value('note', d.note);
  } else if (isObj(d.before) && isObj(d.after)) {
    for (const k of Object.keys(d.after)) change(k, d.before[k], d.after[k], d.before.currency);
  } else if (from) {
    for (const k of Object.keys(from)) if (k in d) change(k, from[k], d[k], from.currency);
    value('note', d.note);
  } else if (r.entity === 'claim' && Object.values(d).some((v) => isObj(v) && 'to' in v)) {
    for (const [k, v] of Object.entries(d)) if (isObj(v)) change(k, v.from, v.to);
  } else if (r.entity === 'task_report') {
    // the filters of a downloaded report mean nothing here
  } else {
    for (const [k, v] of Object.entries(d)) if (k !== 'from' && k !== 'to' && k !== 'name' && k !== 'title') value(k, v);
  }
  // a claim's status change is written per field, so its sentence takes them from there
  let sentence = text;
  if (r.action === 'claim.status' && isObj(d.status)) {
    sentence = fillText(textIn(TEXTS['claim.status'], locale), { ...values, from: word(d.status.from), to: word(d.status.to) });
    const i = details.findIndex((x) => x.label === label('status'));
    if (i >= 0) details.splice(i, 1);
  }

  return {
    id: r.id, icon: sec ? SECTIONS[sec].icon : 'document', section,
    who: r.actorType === 'staff' ? r.staffName ?? a.former : r.actorType === 'customer' ? r.customerName ?? a.customerTag : a.system,
    tag: r.actorType === 'customer' && r.customerName ? a.customerTag : null,
    text: sentence, href: link(r, n, locale, !!live, orderId), when: when(r.createdAt, locale), details, known: !!pair,
  };
}

/** The page of the record; nothing for a record that was deleted. */
function link(r: AuditRow, n: Names, locale: string, exists: boolean, orderId?: string): string | null {
  const b = `/${locale}/staff`;
  const pages: Record<string, string> = {
    order: 'orders', customer: 'customers', ticket: 'tickets', invoice: 'invoices', shipment: 'shipments', container: 'containers', claim: 'claims', warehouse_receipt: 'warehouse', staff_task: 'tasks',
    task_project: 'tasks/projects', staff: 'team', store_product: 'store', store_category: 'store/categories', journal_entry: 'accounting/journal', fin_entry: 'finance/entries',
  };
  if (pages[r.entity]) return exists ? `${b}/${pages[r.entity]}/${r.entityId}` : null;
  if (r.entity === 'payment') return n.hasPayment(r.entityId) ? `${b}/payments/${r.entityId}` : null;
  if (r.entity === 'price_trip') return n.hasTrip(r.entityId) ? `${b}/pricing/${r.entityId}` : r.action === 'price_trip.import' ? `${b}/pricing` : null;
  if (['quote', 'approval_request', 'acd_certificate'].includes(r.entity)) return orderId && n.name('order', orderId) ? `${b}/orders/${orderId}` : null;
  const lists: Record<string, string> = {
    fin_transfer: 'finance/transfers', voucher: 'accounting/vouchers', exchange_rate: 'finance/rates', crm_stages: 'stages', shipment_stage_labels: 'shipment-statuses', shipment_status: 'shipment-statuses',
    store_quote_request: 'store/requests',
  };
  return lists[r.entity] ? `${b}/${lists[r.entity]}` : null;
}

/** "Today 4:15", "Yesterday 23:26", then the date and time. Saudi time. */
function when(at: Date, locale: string) {
  const a = activityDict(locale);
  const day = ksaDay(at), now = new Date();
  const label = day === ksaDay(now) ? a.today : day === ksaDay(new Date(now.getTime() - 86_400_000)) ? a.yesterday : null;
  if (!label) return fmtDate(at, locale, true);
  return `${label} ${new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : locale !== 'ar' ? 'en-GB' : 'ar-u-nu-latn', { timeZone: 'Asia/Riyadh', hour: 'numeric', minute: '2-digit', ...(locale !== 'ar' ? {} : { hour12: true }) }).format(at)}`;
}

export async function activity(rows: AuditRow[], locale: string): Promise<Activity[]> {
  if (!rows.length) return [];
  const [n, l] = await Promise.all([loadNames(rows, locale), labels(locale)]);
  return rows.map((r) => describe(r, n, l, locale));
}

/** The actions whose sentence holds the typed words ("كلمة المرور", "finished a task"), for the search box. */
export function actionsLike(q: string | undefined): string[] {
  if (!q) return [];
  const bare = (t: string) => t.replace(/[[\]«»“”:]/g, ' ').replace(/\{\w+\}/g, ' ').replace(/\s+/g, ' ');
  return [...new Set(Object.entries(TEXTS).filter(([, p]) => p.some((t) => matches(q, bare(t)))).map(([k]) => k.split('#')[0]))];
}

/** First moment of the chosen period, Saudi time. */
export function periodStart(period: string): Date | undefined {
  const days = { today: 0, week: 6, month: 29 }[period];
  if (days === undefined) return undefined;
  return new Date(new Date(`${ksaDay(new Date())}T00:00:00+03:00`).getTime() - days * 86_400_000);
}
