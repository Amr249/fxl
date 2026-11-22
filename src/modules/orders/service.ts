import 'server-only';
import { eq } from 'drizzle-orm';
import { getDb, schema } from '@/db';
import { randomDigits } from '@/lib/crypto';
import { err, ok, type Result } from '@/lib/result';
import { attachToOrder, filesByIds, type FileKind } from '@/modules/files/service';
import { notify, notifyStaff } from '@/modules/notify';
import { receiptsReservable, releaseReceipts, reserveReceipts } from '@/modules/warehouse/service';
import { canMove, type OrderStatus } from './machine';
import { ordersRepo } from './repo';
import {
  ORDER_PREFIX, PACKING_EDITABLE, packingProblem, rowCbm,
  type CustomsInput, type OrderType, type PackingInput, type PackingRules, type PurchaseInput, type ShippingInput, type TransportInput,
} from './schema';

const {
  orders, shippingDetails, orderContainers, orderSuppliers, orderStatusHistory,
  customsDetails, purchaseDetails, purchaseItems, transportDetails, packingLists, packingCartons, packingItems,
} = schema;

type Db = Awaited<ReturnType<typeof getDb>>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type Customer = { id: string };
type Created = Result<{ id: string; orderNo: string }>;
type FileGroup = { ids: string[]; kind: FileKind };

async function newOrderNo(prefix: string) {
  const yymm = new Date().toISOString().slice(2, 7).replace('-', '');
  for (let i = 0; i < 20; i++) {
    const no = `${prefix}-${yymm}-${randomDigits(i < 10 ? 4 : 6)}`;
    if (!(await ordersRepo.orderNoExists(no))) return no;
  }
  throw new Error('could not allocate an order number');
}

const dateOf = (d?: string) => (d ? new Date(`${d}T12:00:00Z`) : null);
const dec = (n: number | undefined | null, digits = 2) => (n == null || Number.isNaN(n) ? null : n.toFixed(digits));

/** Checks that cities and ports belong to the expected country (and port kind to the mode). */
async function placesMatch(cities: [number | undefined, string][], port?: { id?: number; country: string; kinds?: string[] }) {
  const ids = cities.map(([id]) => id).filter((x): x is number => !!x);
  const p = await ordersRepo.places(ids, port?.id ? [port.id] : []);
  for (const [id, country] of cities) if (id && p.cities.get(id) !== country) return false;
  if (port?.id) {
    const r = p.ports.get(port.id);
    if (!r || r.country !== port.country || (port.kinds && !port.kinds.includes(r.kind))) return false;
  }
  return true;
}

/** Only the customer's own files may be attached to an order or referenced by an item. */
async function ownFileIds(customerId: string, ids: (string | undefined | null)[]) {
  const clean = [...new Set(ids.filter((x): x is string => !!x))];
  if (!clean.length) return new Set<string>();
  return new Set((await filesByIds(clean)).filter((f) => f.customerId === customerId).map((f) => f.id));
}

export type { Created, FileGroup, Tx };

/**
 * Shared flow for every request type: idempotency, order row, details (callback), status history,
 * notifications on submit, then linking the files uploaded on the form. One transaction for the data.
 */
export async function createOrder(
  customer: Customer,
  o: { type: OrderType; intent: 'draft' | 'submit'; idempotencyKey: string; addressId?: string | null; notes?: string | null; prohibitedAck?: boolean; details?: unknown },
  writeDetails: (tx: Tx, orderId: string) => Promise<void>,
  files: FileGroup[] = [],
): Promise<Created> {
  const existing = await ordersRepo.byIdempotencyKey(o.idempotencyKey);
  if (existing) return existing.customerId === customer.id ? ok({ id: existing.id, orderNo: existing.orderNo }) : err('invalid');
  if (o.addressId && !(await ordersRepo.addressOwned(customer.id, o.addressId))) return err('address', undefined, 'addressId');

  const orderNo = await newOrderNo(ORDER_PREFIX[o.type]);
  const submit = o.intent === 'submit';
  const status: OrderStatus = submit ? 'awaiting_pricing' : 'draft';
  if (submit && !canMove('draft', status, 'customer')) throw new Error('state machine');

  const db = await getDb();
  const id = await db.transaction(async (tx) => {
    const [row] = await tx.insert(orders).values({
      orderNo, customerId: customer.id, type: o.type, status, addressId: o.addressId ?? null, notes: o.notes ?? null,
      prohibitedAck: !!o.prohibitedAck, details: o.details ?? null,
      submittedAt: submit ? new Date() : null, idempotencyKey: o.idempotencyKey,
    }).returning({ id: orders.id });
    await writeDetails(tx, row.id);
    await tx.insert(orderStatusHistory).values({ orderId: row.id, fromStatus: null, toStatus: 'draft', actor: 'customer', actorId: customer.id });
    if (submit) {
      await tx.insert(orderStatusHistory).values({ orderId: row.id, fromStatus: 'draft', toStatus: status, actor: 'customer', actorId: customer.id });
      await notify(tx, customer.id, 'order.submitted', { orderNo, orderId: row.id, type: o.type });
      await notifyStaff(tx, 'order.submitted', { orderNo, orderId: row.id, type: o.type, customerId: customer.id });
    }
    return row.id;
  });
  for (const g of files) if (g.ids.length) await attachToOrder(g.ids, id, customer.id, g.kind);
  return ok({ id, orderNo });
}

/** Shipping request (and send for pricing when intent = submit). */
export async function createShippingOrder(customer: Customer, v: ShippingInput, fileIds: string[] = []): Promise<Created> {
  const port = v.delivery === 'door' ? undefined : v.portId;
  if (!(await placesMatch([[v.cnCityId, 'CN'], [v.destCityId, v.destCountry]], { id: port, country: v.destCountry, kinds: v.mode === 'air' ? ['air'] : ['sea', 'dry'] })))
    return err('place');
  // China warehouse receipts: the customer's own and still in stock; reserved for this order in the same transaction
  if (!(await receiptsReservable(customer.id, v.receiptIds))) return err('receipts');
  const fcl = v.mode === 'sea' && v.seaMethod === 'fcl';
  const consol = v.isConsolidation === 'yes' || v.receiptIds.length > 0;
  const addons = { madeInChinaLabel: v.madeInChinaLabel, reinforcedPacking: v.reinforcedPacking };
  return createOrder(customer, {
    type: 'shipping', intent: v.intent, idempotencyKey: v.idempotencyKey, prohibitedAck: v.prohibitedAck, addressId: v.addressId, notes: v.notes,
    details: { addons },
  }, async (tx, orderId) => {
    await tx.insert(shippingDetails).values({
      orderId, cnCityId: v.cnCityId ?? null, destCountry: v.destCountry, destCityId: v.destCityId ?? null, mode: v.mode ?? null,
      seaMethod: v.mode === 'sea' ? (v.seaMethod ?? null) : null, delivery: v.delivery ?? null,
      portId: port ?? null, isConsolidation: consol,
      supplierCount: consol ? Math.max(v.supplierCount, Math.min(30, v.receiptIds.length || 1)) : 1, packingMethod: v.packingMethod ?? null, cargoDescription: v.cargoDescription ?? null,
    });
    await reserveReceipts(tx, customer.id, orderId, v.receiptIds);
    if (fcl && v.containers.length) await tx.insert(orderContainers).values(v.containers.map((c) => ({ orderId, type: c.type, qty: c.qty })));
    if (v.packingMethod === 'contact' && v.supplierName) await tx.insert(orderSuppliers).values({ orderId, name: v.supplierName, phoneWechat: v.supplierPhone ?? null, notes: v.supplierNotes ?? null });
  }, [{ ids: v.packingMethod === 'files' || v.packingMethod === 'template' ? fileIds : [], kind: 'packing' }]);
}

/** Customs clearance request. `docs` are the ids uploaded on the form, per document kind. */
export async function createCustomsOrder(customer: Customer, v: CustomsInput, docs: FileGroup[]): Promise<Created> {
  const kinds = v.mode === 'air' ? ['air'] : v.mode === 'sea' ? ['sea', 'dry'] : undefined;
  if (!(await placesMatch([], { id: v.portId, country: v.importCountry, kinds }))) return err('place', undefined, 'portId');
  const delivery = v.needsDelivery === 'yes';
  return createOrder(customer, { type: 'customs', intent: v.intent, idempotencyKey: v.idempotencyKey, prohibitedAck: v.prohibitedAck, addressId: delivery ? v.addressId : null, notes: v.notes }, async (tx, orderId) => {
    await tx.insert(customsDetails).values({
      orderId, commercialName: v.commercialName ?? null, crNumber: v.crNumber ?? null, taxNumber: v.taxNumber ?? null,
      exportCountry: v.exportCountry, importCountry: v.importCountry, mode: v.mode ?? null, portId: v.portId ?? null, blNo: v.blNo ?? null,
      arrivalDate: dateOf(v.arrivalDate), goodsDescription: v.goodsDescription ?? null, goodsValue: dec(v.goodsValue), currency: v.currency, needsDelivery: delivery,
    });
  }, docs);
}

/** Buy on behalf: products are saved in order; empty rows are dropped. */
export async function createPurchaseOrder(customer: Customer, v: PurchaseInput): Promise<Created> {
  if (!(await placesMatch([[v.destCityId, v.destCountry]]))) return err('place', undefined, 'destCityId');
  const items = v.items.filter((it) => it.name || it.productUrl || it.description);
  const own = await ownFileIds(customer.id, items.map((i) => i.imageFileId));
  const images = items.map((i) => (i.imageFileId && own.has(i.imageFileId) ? i.imageFileId : null));
  return createOrder(customer, { type: 'purchase', intent: v.intent, idempotencyKey: v.idempotencyKey, prohibitedAck: v.prohibitedAck, notes: v.notes }, async (tx, orderId) => {
    await tx.insert(purchaseDetails).values({
      orderId, destCountry: v.destCountry, destCityId: v.destCityId ?? null, budget: dec(v.budget), currency: v.currency, needShipping: v.needShipping, inspection: v.inspection,
    });
    if (items.length) await tx.insert(purchaseItems).values(items.map((it, i) => ({
      orderId, name: it.name || '—', description: it.description || null, productUrl: it.productUrl || null, qty: it.qty,
      targetPrice: typeof it.targetPrice === 'number' ? it.targetPrice.toFixed(2) : null, imageFileId: images[i],
    })));
  }, [{ ids: images.filter((x): x is string => !!x), kind: 'product' }]);
}

/** Domestic transport request. */
export async function createTransportOrder(customer: Customer, v: TransportInput): Promise<Created> {
  if (!(await placesMatch([[v.fromCityId, v.country], [v.toCityId, v.country]]))) return err('place', undefined, 'toCityId');
  if (v.dropoffAddressId && !(await ordersRepo.addressOwned(customer.id, v.dropoffAddressId))) return err('address', undefined, 'dropoffText');
  return createOrder(customer, { type: 'transport', intent: v.intent, idempotencyKey: v.idempotencyKey, prohibitedAck: v.prohibitedAck, notes: v.notes }, async (tx, orderId) => {
    await tx.insert(transportDetails).values({
      orderId, country: v.country, fromCityId: v.fromCityId ?? null, toCityId: v.toCityId ?? null, pickupAddress: v.pickupAddress ?? null,
      dropoffAddressId: v.dropoffAddressId ?? null, dropoffText: v.dropoffAddressId ? null : (v.dropoffText ?? null), vehicleType: v.vehicleType ?? null,
      cargoDescription: v.cargoDescription ?? null, pieces: v.pieces ?? null, weightKg: dec(v.weightKg), cbm: dec(v.cbm, 3), pickupDate: dateOf(v.pickupDate),
    });
  });
}

/**
 * Saves the packing list of an order: header, then all carton rows and items replaced in one transaction.
 * Totals are computed here, never trusted from the browser. Only while the order is still being priced.
 */
export async function savePackingList(customer: Customer, v: PackingInput): Promise<Result<{ totalCartons: number; totalCbm: number; totalKg: number }>> {
  const o = await ordersRepo.brief(v.orderId, customer.id);
  if (!o) return err('notFound');
  if (!PACKING_EDITABLE.includes(o.status)) return err('locked');

  const rows = v.cartons.map((c) => ({ ...c, items: c.items.filter((i) => i.name) }));
  // FXL's shipping terms for the order's mode: air sides ≤ 120 cm and ≥ 45 kg chargeable; sea LCL ≥ 1 CBM
  const problem = packingProblem(await packingRulesFor(o.id), rows);
  if (problem) return err(problem.code, undefined, problem.field);
  const own = await ownFileIds(customer.id, rows.flatMap((r) => r.items.map((i) => i.imageFileId)));
  const totalCartons = rows.reduce((a, r) => a + r.cartons, 0);
  const totalCbm = rows.reduce((a, r) => a + rowCbm(r), 0);
  const totalKg = rows.reduce((a, r) => a + r.cartons * (r.grossKg ?? 0), 0);
  const header = {
    invoiceNo: v.invoiceNo ?? null, invoiceDate: dateOf(v.invoiceDate), shipper: v.shipper ?? null, consignee: v.consignee ?? null, consigneeVat: v.consigneeVat ?? null,
    totalCartons, totalCbm: totalCbm.toFixed(3), totalKg: totalKg.toFixed(2), updatedAt: new Date(),
  };

  const db = await getDb();
  await db.transaction(async (tx) => {
    const [list] = await tx.insert(packingLists).values({ orderId: o.id, ...header })
      .onConflictDoUpdate({ target: packingLists.orderId, set: header }).returning({ id: packingLists.id });
    await tx.delete(packingCartons).where(eq(packingCartons.packingListId, list.id)); // items cascade
    for (const [i, r] of rows.entries()) {
      const [c] = await tx.insert(packingCartons).values({
        packingListId: list.id, position: i, cartons: r.cartons, grossKg: dec(r.grossKg), lCm: dec(r.lCm, 1), wCm: dec(r.wCm, 1), hCm: dec(r.hCm, 1),
      }).returning({ id: packingCartons.id });
      if (r.items.length) await tx.insert(packingItems).values(r.items.map((it) => ({
        cartonId: c.id, name: it.name, hsCode: it.hsCode || null, qty: it.qty, unitPriceCny: dec(it.unitPriceCny),
        imageFileId: it.imageFileId && own.has(it.imageFileId) ? it.imageFileId : null,
      })));
    }
    await tx.update(orders).set({ updatedAt: new Date() }).where(eq(orders.id, o.id));
    if (o.status !== 'draft') await notifyStaff(tx, 'packing.updated', { orderNo: o.orderNo, orderId: o.id, customerId: customer.id, totalCartons, totalCbm: Number(totalCbm.toFixed(3)), totalKg });
  });
  return ok({ totalCartons, totalCbm, totalKg });
}

/** Shipping mode / method of an order, for the packing list rules (nulls for other request types). */
export async function packingRulesFor(orderId: string): Promise<PackingRules> {
  const db = await getDb();
  const [d] = await db.select({ mode: shippingDetails.mode, seaMethod: shippingDetails.seaMethod }).from(shippingDetails).where(eq(shippingDetails.orderId, orderId)).limit(1);
  const mode = d?.mode === 'sea' || d?.mode === 'air' ? d.mode : null;
  return { mode, seaMethod: mode === 'sea' && (d?.seaMethod === 'lcl' || d?.seaMethod === 'fcl') ? d.seaMethod : null };
}

/** Customer cancels an order that has not started processing. */
export async function cancelOrder(customerId: string, orderId: string) {
  const d = await ordersRepo.brief(orderId, customerId);
  if (!d || !canMove(d.status as OrderStatus, 'cancelled', 'customer')) return false;
  const db = await getDb();
  await db.transaction(async (tx) => {
    await tx.update(orders).set({ status: 'cancelled', updatedAt: new Date() }).where(eq(orders.id, orderId));
    await tx.insert(orderStatusHistory).values({ orderId, fromStatus: d.status, toStatus: 'cancelled', actor: 'customer', actorId: customerId });
    await releaseReceipts(tx, orderId); // China warehouse goods go back to stock
    if (d.status !== 'draft') await notifyStaff(tx, 'order.cancelled', { orderNo: d.orderNo, orderId, customerId });
  });
  return true;
}
