import 'server-only';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import { randomDigits } from '@/lib/crypto';
import { err, ok, type Result } from '@/lib/result';
import { audit, notify, notifyStaff } from '@/modules/notify';
import { claimsRepo } from './repo';
import { COMPENSATION_MULTIPLIER, OPEN_CLAIM_STATUSES, canMoveClaim, claimOpenNow, claimOpensAt, type NewClaimInput, type StaffClaimInput } from './schema';

const { claims, files } = s;

async function newClaimNo() {
  const yymm = new Date().toISOString().slice(2, 7).replace('-', '');
  for (let i = 0; i < 20; i++) {
    const no = `CL-${yymm}-${randomDigits(i < 10 ? 4 : 6)}`;
    if (!(await claimsRepo.claimNoExists(no))) return no;
  }
  throw new Error('could not allocate a claim number');
}

/** Whether a shipment can take a claim now, and why not. Used by the form page and enforced again on submit. */
export async function claimEligibility(shipment: { id: number; eta: Date | null; orderId: string }, now = new Date()) {
  const [open, cost] = await Promise.all([claimsRepo.openClaimFor(shipment.id), claimsRepo.shippingCost(shipment.orderId)]);
  const opensAt = claimOpensAt(shipment.eta);
  const reason: 'noEta' | 'tooEarly' | 'openClaim' | null = open ? 'openClaim' : !opensAt ? 'noEta' : !claimOpenNow(shipment.eta, now) ? 'tooEarly' : null;
  return { ok: !reason, reason, opensAt, openClaim: open, cost, cap: cost ? { amount: cost.amount * COMPENSATION_MULTIPLIER, currency: cost.currency } : null };
}

/** The customer's shipments for the claim form, each with its eligibility, claim window and 2× cap. */
export async function customerClaimOptions(customerId: string, now = new Date()) {
  const rows = await claimsRepo.customerShipments(customerId);
  const costs = new Map<string, Awaited<ReturnType<typeof claimsRepo.shippingCost>>>();
  for (const id of new Set(rows.map((r) => r.orderId))) costs.set(id, await claimsRepo.shippingCost(id));
  return rows.map((r) => {
    const cost = costs.get(r.orderId) ?? null;
    const opensAt = claimOpensAt(r.eta);
    const state: 'ok' | 'noEta' | 'tooEarly' | 'openClaim' = r.openClaim ? 'openClaim' : !opensAt ? 'noEta' : !claimOpenNow(r.eta, now) ? 'tooEarly' : 'ok';
    return { ...r, state, opensAt, cost, cap: cost ? { amount: cost.amount * COMPENSATION_MULTIPLIER, currency: cost.currency } : null };
  });
}

// ---------------------------------------------------------------- customer side
/** `staff`: the employee who opens it for the customer, under the same rules. */
export async function createClaim(customer: { id: string; fullName: string }, v: NewClaimInput, staff?: { id: string }): Promise<Result<{ id: string; claimNo: string }>> {
  const sh = await claimsRepo.shipmentOwned(v.shipmentId, customer.id);
  if (!sh) return err('shipment', undefined, 'shipmentId');
  const el = await claimEligibility(sh);
  if (!el.ok) return err(el.reason!, undefined, 'shipmentId');
  const fileIds = await claimsRepo.validFiles(v.files, customer.id);
  if (fileIds.length !== v.files.length) return err('files', undefined, 'files');

  const claimNo = await newClaimNo();
  const db = await getDb();
  const r = await db.transaction(async (tx) => {
    // one open claim per shipment (checked again inside the transaction)
    const [dup] = await tx.select({ id: claims.id }).from(claims)
      .where(and(eq(claims.shipmentId, sh.id), inArray(claims.status, OPEN_CLAIM_STATUSES))).limit(1);
    if (dup) return null;
    const [c] = await tx.insert(claims).values({
      claimNo, customerId: customer.id, shipmentId: sh.id, orderId: sh.orderId, kind: v.kind, description: v.description,
      claimedAmount: v.claimedAmount !== undefined ? v.claimedAmount.toFixed(2) : null, currency: v.currency, status: 'submitted',
    }).returning({ id: claims.id });
    if (fileIds.length) {
      await tx.update(files).set({ refType: 'claim', refId: c.id, orderId: sh.orderId })
        .where(and(inArray(files.id, fileIds), eq(files.customerId, customer.id), isNull(files.refType)));
    }
    await audit(tx, { actorType: staff ? 'staff' : 'customer', actorId: staff?.id ?? customer.id, action: 'claim.create', entity: 'claim', entityId: c.id, diff: { to: 'submitted', kind: v.kind, ...(staff ? { onBehalf: true } : {}) } });
    if (staff) await notify(tx, customer.id, 'claim.status', { claimId: c.id, claimNo, claimStatus: 'submitted', currency: v.currency, orderId: sh.orderId, orderNo: sh.orderNo, trackingNo: sh.trackingNo }, { bell: false });
    await notifyStaff(tx, 'claim.new', {
      claimId: c.id, claimNo, kind: v.kind, customerId: customer.id, customerName: customer.fullName, orderId: sh.orderId, orderNo: sh.orderNo,
      shipmentId: sh.id, trackingNo: sh.trackingNo, amount: v.claimedAmount ?? null, currency: v.currency, preview: v.description.slice(0, 280),
    }, { by: staff?.id });
    return c.id;
  });
  if (!r) return err('openClaim', undefined, 'shipmentId');
  return ok({ id: r, claimNo });
}

// ---------------------------------------------------------------- staff side
/**
 * Status / decided amount / note to the customer. Status moves only along CLAIM_FLOW.
 * Approved and paid need a decided amount, capped at 2 × the shipping cost when that cost is known in the same currency.
 * Rejected needs a note. Every change is audited and the customer is notified.
 */
export async function staffUpdateClaim(staff: { id: string }, v: StaffClaimInput): Promise<Result<{ changed: boolean }>> {
  const r = await claimsRepo.get(v.claimId, null);
  if (!r) return err('notFound');
  const c = r.claim;
  if (!canMoveClaim(c.status, v.status)) return err('move', undefined, 'status');
  const final = c.status === 'rejected' || c.status === 'paid';
  const decided = v.status === 'rejected' ? null : v.decidedAmount !== undefined ? v.decidedAmount.toFixed(2) : c.decidedAmount;
  // after the final decision only the note to the customer can still change
  if (final && (decided !== c.decidedAmount || v.currency !== c.currency)) return err('final');
  if ((v.status === 'approved' || v.status === 'paid') && !decided) return err('decidedRequired', undefined, 'decidedAmount');
  const note = v.note.trim() || null;
  if (v.status === 'rejected' && !note) return err('noteRequired', undefined, 'note');

  if (decided && c.orderId) {
    const cost = await claimsRepo.shippingCost(c.orderId);
    if (cost && cost.currency === v.currency && Number(decided) > cost.amount * COMPENSATION_MULTIPLIER + 0.005) {
      return err('overCap', { cap: (cost.amount * COMPENSATION_MULTIPLIER).toFixed(2), currency: cost.currency }, 'decidedAmount');
    }
  }

  const diff: Record<string, { from: unknown; to: unknown }> = {};
  if (v.status !== c.status) diff.status = { from: c.status, to: v.status };
  if (decided !== c.decidedAmount) diff.decidedAmount = { from: c.decidedAmount, to: decided };
  if (v.currency !== c.currency) diff.currency = { from: c.currency, to: v.currency };
  if (note !== c.staffNote) diff.note = { from: c.staffNote, to: note };
  if (!Object.keys(diff).length) return ok({ changed: false });

  const db = await getDb();
  await db.transaction(async (tx) => {
    await tx.update(claims).set({ status: v.status, decidedAmount: decided, currency: v.currency, staffNote: note, updatedAt: new Date() }).where(eq(claims.id, c.id));
    await audit(tx, { actorType: 'staff', actorId: staff.id, action: diff.status ? 'claim.status' : 'claim.update', entity: 'claim', entityId: c.id, diff });
    await notify(tx, c.customerId, 'claim.status', {
      claimId: c.id, claimNo: c.claimNo, claimStatus: v.status, amount: decided, currency: v.currency, note: note ?? undefined,
      orderId: c.orderId, orderNo: r.orderNo, trackingNo: r.trackingNo,
    }, { by: staff.id });
  });
  return ok({ changed: true });
}
