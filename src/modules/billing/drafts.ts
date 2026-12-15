import 'server-only';
import { and, asc, eq, gte, inArray, lte, ne, sql } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import { isCurrency, ksaDay } from '@/modules/finance/fx';
import { audit, notifyStaff } from '@/modules/notify';
import type { Conn } from './repo';
import { createInvoice, type LineInput } from './service';

// Shipping invoices drafted before a container arrives. A draft is made for every customer order riding in a container
// whose ETA is within DRAFT_DAYS_AHEAD days. The accountant reviews, prices and approves it; operations or sales then send
// it: only then the customer sees it and the payment period starts. A later change of the ETA does not touch an existing draft.

export const DRAFT_DAYS_AHEAD = 5;
const KEY_PRICE = 'shipping_price_per_cbm';
const KEY_CURRENCY = 'shipping_currency';
const { containers, shipments, orders, customers, invoices, finSettings } = s;

/** Default price of one CBM and its currency for the drafts (fin_settings). 0 = not set: the accountant fills the price in the draft. */
export async function shippingDefaults(db?: Conn): Promise<{ pricePerCbm: number; currency: string }> {
  const d = db ?? (await getDb());
  const rows = await d.select({ key: finSettings.key, value: finSettings.value }).from(finSettings).where(inArray(finSettings.key, [KEY_PRICE, KEY_CURRENCY]));
  const get = (k: string) => rows.find((r) => r.key === k)?.value ?? '';
  const price = Number(get(KEY_PRICE));
  const currency = get(KEY_CURRENCY);
  return { pricePerCbm: Number.isFinite(price) && price > 0 ? price : 0, currency: isCurrency(currency) ? currency : 'USD' };
}

export async function saveShippingDefaults(staff: { id: string }, v: { pricePerCbm: number; currency: string }) {
  const db = await getDb();
  await db.transaction(async (tx) => {
    const now = new Date();
    for (const [key, value] of [[KEY_PRICE, v.pricePerCbm.toFixed(2)], [KEY_CURRENCY, v.currency]] as const)
      await tx.insert(finSettings).values({ key, value, updatedBy: staff.id, updatedAt: now })
        .onConflictDoUpdate({ target: finSettings.key, set: { value, updatedBy: staff.id, updatedAt: now } });
    await audit(tx, { actorType: 'staff', actorId: staff.id, action: 'finance.shipping_defaults', entity: 'fin_settings', entityId: KEY_PRICE, diff: { pricePerCbm: v.pricePerCbm.toFixed(2), currency: v.currency } });
  });
}

const pos = (v: string | number | null | undefined) => { const n = Number(v); return v != null && Number.isFinite(n) && n > 0 ? n : null; };
const round3 = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Creates the missing draft shipping invoices. For every container with an ETA from today to today + 5 days (Saudi days):
 * one draft per customer order in it, unless that order already has a non-void shipping invoice for this container.
 * One line per shipment, quantity = its CBM: the shipment's own figure, else the warehouse batch shipped with it, else the
 * warehouse receipts of the order, else the order's packing list (order-level figures are used once per order). Unit price and
 * currency come from shippingDefaults(). Finance staff get one alert per container. `actor` is the accountant who pressed the
 * button; the nightly job passes nothing.
 */
export async function draftShippingInvoices(actor?: { id: string } | null): Promise<{ containers: number; created: number; invoiceIds: string[] }> {
  const db = await getDb();
  const today = ksaDay();
  const until = ksaDay(new Date(Date.now() + DRAFT_DAYS_AHEAD * 86_400_000));
  const due = await db.select({ id: containers.id, number: containers.number, etaOn: containers.etaOn }).from(containers)
    .where(and(gte(containers.etaOn, today), lte(containers.etaOn, until))).orderBy(asc(containers.etaOn), asc(containers.id));
  const invoiceIds: string[] = [];

  for (const c of due) {
    const made = await db.transaction(async (tx) => {
      // lock the container row: the nightly job and the button never draft the same container at the same time
      await tx.select({ id: containers.id }).from(containers).where(eq(containers.id, c.id)).for('update');
      const def = await shippingDefaults(tx);
      const rows = await tx.select({
        shipmentId: shipments.id, trackingNo: shipments.trackingNo, cbm: shipments.cbm,
        orderId: orders.id, orderNo: orders.orderNo, customerId: orders.customerId, country: customers.country,
        batchCbm: sql<string | null>`(select sum(b.total_cbm)::text from warehouse_consolidations b where b.shipment_id = ${shipments.id})`,
        receiptsCbm: sql<string | null>`(select sum(w.cbm)::text from warehouse_receipts w where w.order_id = ${orders.id})`,
        packingCbm: sql<string | null>`(select max(p.total_cbm)::text from packing_lists p where p.order_id = ${orders.id})`,
      }).from(shipments)
        .innerJoin(orders, eq(orders.id, shipments.orderId)).innerJoin(customers, eq(customers.id, orders.customerId))
        .where(eq(shipments.containerId, c.id)).orderBy(asc(shipments.id));
      if (!rows.length) return [];
      const have = await tx.select({ orderId: invoices.orderId }).from(invoices)
        .where(and(eq(invoices.containerId, c.id), eq(invoices.kind, 'shipping'), ne(invoices.status, 'void')));
      const skip = new Set(have.map((h) => h.orderId));

      const byOrder = new Map<string, typeof rows>();
      for (const r of rows) if (!skip.has(r.orderId)) byOrder.set(r.orderId, [...(byOrder.get(r.orderId) ?? []), r]);

      const out: { id: string; invoiceNo: string }[] = [];
      for (const list of byOrder.values()) {
        let orderLevelUsed = false; // receipts / packing list describe the whole order: count them on one shipment only
        const lines: LineInput[] = list.map((r) => {
          let cbm = pos(r.cbm) ?? pos(r.batchCbm);
          if (cbm == null && !orderLevelUsed) { cbm = pos(r.receiptsCbm) ?? pos(r.packingCbm); orderLevelUsed = cbm != null; }
          return { labelAr: `شحن بحري — ${r.trackingNo}`, labelEn: `Sea freight — ${r.trackingNo}`, qty: round3(cbm ?? 0), unitPrice: def.pricePerCbm };
        });
        const first = list[0];
        const inv = await createInvoice(tx, {
          orderId: first.orderId, customerId: first.customerId, country: first.country, currency: def.currency,
          lines, kind: 'shipping', createdBy: actor?.id, containerId: c.id,
        });
        await audit(tx, { actorType: actor ? 'staff' : 'system', actorId: actor?.id ?? null, action: 'invoice.draft', entity: 'invoice', entityId: inv.id, diff: { invoiceNo: inv.invoiceNo, orderNo: first.orderNo, container: c.number, etaOn: c.etaOn, total: inv.total, currency: inv.currency, shipments: list.map((r) => r.trackingNo) } });
        out.push({ id: inv.id, invoiceNo: inv.invoiceNo });
      }
      if (out.length)
        await notifyStaff(tx, 'invoice.drafts', { invoiceId: out[0].id, invoiceNo: out[0].invoiceNo, count: out.length, container: c.number, etaOn: c.etaOn });
      return out;
    });
    invoiceIds.push(...made.map((m) => m.id));
  }
  return { containers: due.length, created: invoiceIds.length, invoiceIds };
}
