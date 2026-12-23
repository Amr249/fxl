import 'server-only';
import { eligibleStaff } from '@/modules/staff/assignment';
import { notifyAssigned } from '@/modules/notify/staff-inbox';
import { and, asc, eq, inArray, isNull, ne } from 'drizzle-orm';
import { ringStaff } from '@/modules/notify/staff-bell';
import { getDb, schema } from '@/db';
import { err, ok, type Result } from '@/lib/result';
import { ksaDay } from '@/modules/crm/dates';
import { audit, notify } from '@/modules/notify';
import { lclOrder, missingDocs } from '@/modules/orders/docs-repo';
import { acdDocsFor } from '@/modules/orders/required-docs';
import { acdByEditable, acdIsOpen, acdTargets, canAssignAcd, canManageAcd, canSeeAcdValues, canSetAcdBy, canUnlockAcd } from './access';
import type { AcdBy, AcdStatus } from './i18n';
import { ACD_FILE_CERTIFICATE, ACD_FILE_SUPPORT, acdRepo, type Tx } from './repo';

const { acdCertificates: acd, staffTasks, staffUsers, files } = schema;
type Me = { id: string; role: string };
const TASK_DAYS = 3;
const money = (n: number | null) => (n == null ? null : n.toFixed(2));

/**
 * Keeps the certificate's staff task in step, inside the transaction that changed the certificate: while FXL obtains it and it is
 * not approved or rejected there is exactly one open task of kind 'acd' (title = the order number, shown from the dictionary),
 * due three days after it is opened, for the employee handling the certificate, else the order's operations employee, else `actor`
 * (the employee who set it), else the customer's sales employee, else management. Otherwise the open task is closed.
 */
export async function syncAcdTask(tx: Tx, certId: string, actor: string | null) {
  const c = await acdRepo.get(certId, tx);
  if (!c) return;
  const o = await acdRepo.order(c.orderId, tx);
  if (!o) return;
  const open = await tx.select({ id: staffTasks.id, assigneeId: staffTasks.assigneeId }).from(staffTasks)
    .where(and(eq(staffTasks.orderId, c.orderId), eq(staffTasks.kind, 'acd'), ne(staffTasks.status, 'done'))).orderBy(asc(staffTasks.createdAt));
  const want = c.by === 'fxl' && acdIsOpen(c.status);
  const keep = want ? open[0] : undefined;
  const close = open.filter((t) => t !== keep).map((t) => t.id);
  if (close.length) await tx.update(staffTasks).set({ status: 'done', doneAt: new Date(), doneBy: actor }).where(inArray(staffTasks.id, close));
  if (!want) return;
  if (keep) {
    if (c.assigneeId && keep.assigneeId !== c.assigneeId) {
      await notifyAssigned(tx, await tx.update(staffTasks).set({ assigneeId: c.assigneeId }).where(eq(staffTasks.id, keep.id)).returning({ id: staffTasks.id, assigneeId: staffTasks.assigneeId }));
    }
    return;
  }
  let assigneeId = (await activeStaff(tx, c.assigneeId)) ?? (await activeStaff(tx, o.assignedStaffId)) ?? (await activeStaff(tx, actor)) ?? (await activeStaff(tx, o.ownerId));
  if (!assigneeId) {
    const [a] = await tx.select({ id: staffUsers.id }).from(staffUsers).where(and(eq(staffUsers.role, 'admin'), eligibleStaff())).orderBy(asc(staffUsers.createdAt)).limit(1);
    assigneeId = a?.id ?? null;
  }
  if (!assigneeId) return;
  await notifyAssigned(tx, await tx.insert(staffTasks).values({
    title: o.orderNo, kind: 'acd', assigneeId, createdBy: null, customerId: o.customerId, orderId: o.id,
    dueOn: ksaDay(new Date(Date.now() + TASK_DAYS * 86_400_000)),
  }).returning({ id: staffTasks.id, assigneeId: staffTasks.assigneeId }));
}

async function activeStaff(tx: Tx, id: string | null) {
  if (!id) return null;
  const [s] = await tx.select({ id: staffUsers.id }).from(staffUsers).where(and(eq(staffUsers.id, id), eligibleStaff())).limit(1);
  return s?.id ?? null;
}

/**
 * Answers "who obtains the ACD certificate" for an order going to Sudan: the customer (actor = { customerId }) or an employee.
 * The first answer creates the certificate; it can change until the certificate is submitted (a customer: until work starts).
 */
export async function setAcdBy(actor: { staff: Me } | { customerId: string }, orderId: string, by: AcdBy): Promise<Result<{ id: string }>> {
  const o = await acdRepo.order(orderId);
  const staff = 'staff' in actor ? actor.staff : null;
  if (!o || !o.sudan) return err('notFound');
  if (staff ? (staff.role === 'support' && o.ownerId !== staff.id) : o.customerId !== (actor as { customerId: string }).customerId) return err('notFound');
  if (staff && !canSetAcdBy(staff)) return err('denied');
  if (['cancelled', 'rejected'].includes(o.status)) return err('denied');
  const db = await getDb();
  return db.transaction(async (tx) => {
    const cur = await acdRepo.byOrder(orderId, tx);
    if (cur && (cur.lockedAt || !(staff ? acdByEditable(cur.status) : cur.status === 'pending'))) return err(staff ? 'locked' : 'started');
    let id = cur?.id;
    if (cur) {
      if (cur.by === by) return ok({ id: cur.id });
      await tx.update(acd).set({ by, updatedAt: new Date() }).where(eq(acd.id, cur.id));
    } else {
      // handled by the order's operations employee; an operations employee who answers with nobody named takes it
      const assigneeId = (await activeStaff(tx, o.assignedStaffId)) ?? (staff?.role === 'ops' ? staff.id : null);
      const [row] = await tx.insert(acd).values({ orderId, by, assigneeId }).returning({ id: acd.id });
      id = row.id;
    }
    await audit(tx, {
      actorType: staff ? 'staff' : 'customer', actorId: staff?.id ?? o.customerId, action: cur ? 'acd.by' : 'acd.create', entity: 'acd_certificate', entityId: id!,
      diff: { orderNo: o.orderNo, by, from: cur?.by ?? null },
    });
    await syncAcdTask(tx, id!, staff?.id ?? null);
    return ok({ id: id! });
  });
}

export type AcdSave = {
  certificateNo: string | null; note: string | null; assigneeId: string | null | undefined;
  goodsValue: number | null; freightValue: number | null; currency: string;
};

/**
 * Saves the certificate number, the note, the assignee and the declared values, each only where this employee may:
 * the values need canSeeAcdValues, the assignee canAssignAcd, the rest canManageAcd. Nothing changes once it is locked.
 * The fields this employee was not shown arrive empty and are ignored, never cleared.
 */
export async function saveAcd(me: Me, certId: string, v: AcdSave): Promise<Result<{ orderId: string }>> {
  const db = await getDb();
  return db.transaction(async (tx) => {
    const c = await acdRepo.get(certId, tx);
    if (!c) return err('notFound');
    if (c.lockedAt) return err('locked');
    const manage = canManageAcd(me, c);
    const values = canSeeAcdValues(me, c);
    const assign = canAssignAcd(me, c);
    if (!manage && !values && !assign) return err('denied');
    const set: Partial<typeof acd.$inferInsert> = {};
    if (manage) {
      set.certificateNo = v.certificateNo;
      set.note = v.note;
    }
    if (assign && v.assigneeId !== undefined && v.assigneeId !== c.assigneeId) {
      // operations take it themselves or hand it back; management names any active operations employee
      if (me.role !== 'admin' && v.assigneeId !== null && v.assigneeId !== me.id) return err('assignee');
      if (v.assigneeId && !(await acdRepo.opsStaff()).some((s) => s.id === v.assigneeId)) return err('assignee');
      set.assigneeId = v.assigneeId;
    }
    if (values) {
      set.goodsValue = money(v.goodsValue);
      set.freightValue = money(v.freightValue);
      set.currency = v.currency;
    }
    await tx.update(acd).set({ ...set, updatedAt: new Date() }).where(eq(acd.id, c.id));
    await audit(tx, {
      actorType: 'staff', actorId: me.id, action: 'acd.update', entity: 'acd_certificate', entityId: c.id,
      diff: { ...set, from: { certificateNo: c.certificateNo, assigneeId: c.assigneeId, ...(values ? { goodsValue: c.goodsValue, freightValue: c.freightValue, currency: c.currency } : {}) } },
    });
    await syncAcdTask(tx, c.id, me.id);
    return ok({ orderId: c.orderId });
  });
}

/**
 * Moves the certificate. To 'submitted': the declared values must be filled and the employee (who must be allowed to see them)
 * ticks the confirmation. To 'approved': needs the certificate number; the values and the number are locked, the certificate
 * file becomes visible to the customer, and the customer is notified. Approved or rejected closes the staff task.
 */
export async function moveAcd(me: Me, certId: string, to: AcdStatus, confirmed: boolean): Promise<Result<{ orderId: string }>> {
  const db = await getDb();
  return db.transaction(async (tx) => {
    const c = await acdRepo.get(certId, tx);
    if (!c) return err('notFound');
    if (!canManageAcd(me, c)) return err('denied');
    if (c.lockedAt) return err('locked');
    if (!acdTargets(c.status).includes(to)) return err('move');
    if (to === 'submitted') {
      if (!canSeeAcdValues(me, c)) return err('denied');
      if (c.goodsValue == null || c.freightValue == null) return err('values');
      if (!confirmed) return err('confirm');
    }
    // a certificate needs the four shipment documents and the bill of lading
    if ((to === 'submitted' || to === 'approved') && (await missingDocs(c.orderId, acdDocsFor(await lclOrder(c.orderId, tx)), tx)).length) return err('docs');
    if (to === 'approved' && !c.certificateNo) return err('certificateNo');
    const o = await acdRepo.order(c.orderId, tx);
    if (!o) return err('notFound');
    const now = new Date();
    const approved = to === 'approved';
    await tx.update(acd).set({ status: to, updatedAt: now, ...(approved ? { approvedAt: now, approvedBy: me.id, lockedAt: now } : {}) }).where(eq(acd.id, c.id));
    if (approved) {
      await tx.update(files).set({ visibleToCustomer: 1 }).where(and(eq(files.refType, ACD_FILE_CERTIFICATE), eq(files.refId, c.id), isNull(files.deletedAt)));
      await notify(tx, o.customerId, 'acd.approved', { orderId: o.id, orderNo: o.orderNo, certificateNo: c.certificateNo }, { by: me.id });
    }
    await audit(tx, { actorType: 'staff', actorId: me.id, action: 'acd.status', entity: 'acd_certificate', entityId: c.id, diff: { orderNo: o.orderNo, from: c.status, to, confirmed: to === 'submitted' ? true : undefined } });
    await syncAcdTask(tx, c.id, me.id);
    return ok({ orderId: c.orderId });
  });
}

/** Management only: reopens an approved certificate for correction. It returns to 'submitted' and is hidden from the customer again. */
export async function unlockAcd(me: Me, certId: string): Promise<Result<{ orderId: string }>> {
  if (!canUnlockAcd(me)) return err('denied');
  const db = await getDb();
  return db.transaction(async (tx) => {
    const c = await acdRepo.get(certId, tx);
    if (!c) return err('notFound');
    if (!c.lockedAt) return ok({ orderId: c.orderId });
    await tx.update(acd).set({ status: 'submitted', lockedAt: null, approvedAt: null, approvedBy: null, updatedAt: new Date() }).where(eq(acd.id, c.id));
    // the customer's own upload stays theirs to see
    await tx.update(files).set({ visibleToCustomer: 0 }).where(and(eq(files.refType, ACD_FILE_CERTIFICATE), eq(files.refId, c.id), eq(files.uploadedBy, 'staff')));
    await audit(tx, {
      actorType: 'staff', actorId: me.id, action: 'acd.unlock', entity: 'acd_certificate', entityId: c.id,
      diff: { from: c.status, to: 'submitted', approvedAt: c.approvedAt?.toISOString() ?? null, approvedBy: c.approvedBy, certificateNo: c.certificateNo, goodsValue: c.goodsValue, freightValue: c.freightValue, currency: c.currency },
    });
    await syncAcdTask(tx, c.id, me.id);
    return ok({ orderId: c.orderId });
  });
}

/**
 * Links files this employee's side uploaded on the order (kind 'acd') to the certificate: `role` says whether they are the
 * certificate itself (shown to the customer once approved) or supporting documents (never shown to the customer).
 * Refused once the certificate is locked: management unlocks it first.
 */
export async function attachAcdFiles(me: Me, certId: string, role: 'certificate' | 'support', ids: string[]): Promise<Result<{ orderId: string }>> {
  if (!ids.length) return err('files');
  const db = await getDb();
  return db.transaction(async (tx) => {
    const c = await acdRepo.get(certId, tx);
    if (!c) return err('notFound');
    if (!canManageAcd(me, c)) return err('denied');
    if (c.lockedAt) return err('locked');
    const cert = role === 'certificate';
    const rows = await tx.update(files)
      .set({ kind: 'acd', refType: cert ? ACD_FILE_CERTIFICATE : ACD_FILE_SUPPORT, refId: c.id, visibleToCustomer: cert && c.status === 'approved' ? 1 : 0 })
      .where(and(inArray(files.id, ids), eq(files.orderId, c.orderId), eq(files.uploadedBy, 'staff'), isNull(files.refId), isNull(files.deletedAt)))
      .returning({ id: files.id, name: files.name });
    if (!rows.length) return err('files');
    await audit(tx, { actorType: 'staff', actorId: me.id, action: 'acd.files', entity: 'acd_certificate', entityId: c.id, diff: { role, files: rows.map((r) => r.name) } });
    return ok({ orderId: c.orderId });
  });
}

/** Removes a file from the certificate (soft delete). Refused once the certificate is locked: management unlocks it first. */
export async function removeAcdFile(me: Me, certId: string, fileId: string): Promise<Result<{ orderId: string }>> {
  const db = await getDb();
  return db.transaction(async (tx) => {
    const c = await acdRepo.get(certId, tx);
    if (!c) return err('notFound');
    if (!canManageAcd(me, c)) return err('denied');
    if (c.lockedAt) return err('locked');
    const rows = await tx.update(files).set({ deletedAt: new Date() })
      .where(and(eq(files.id, fileId), eq(files.refId, c.id), inArray(files.refType, [ACD_FILE_CERTIFICATE, ACD_FILE_SUPPORT]), isNull(files.deletedAt)))
      .returning({ name: files.name, refType: files.refType });
    if (!rows.length) return err('notFound');
    await audit(tx, { actorType: 'staff', actorId: me.id, action: 'acd.file_remove', entity: 'acd_certificate', entityId: c.id, diff: rows[0] });
    return ok({ orderId: c.orderId });
  });
}

/** The customer's certificate while they obtain it themself and it is not locked; null otherwise. */
async function customerCert(tx: Tx, customerId: string, orderId: string) {
  const o = await acdRepo.order(orderId, tx);
  if (!o || !o.sudan || o.customerId !== customerId) return err('notFound');
  if (['cancelled', 'rejected'].includes(o.status)) return err('denied');
  const c = await acdRepo.byOrder(orderId, tx);
  if (!c) return err('notFound');
  if (c.by !== 'customer') return err('denied');
  if (c.lockedAt) return err('locked');
  return ok({ o, c });
}

/**
 * The customer who obtains the certificate themself uploads it: links files they uploaded on this order (kind 'acd') to the
 * certificate as the certificate file. The files stay theirs (owner and uploader = the customer) and visible to them.
 * The status does not change and no task is opened; an employee approves it from the staff card.
 */
export async function attachAcdCustomerFiles(customerId: string, orderId: string, ids: string[]): Promise<Result<{ orderId: string }>> {
  if (!ids.length) return err('files');
  const db = await getDb();
  return db.transaction(async (tx) => {
    const r = await customerCert(tx, customerId, orderId);
    if (!r.ok) return r;
    const { c, o } = r.value;
    const rows = await tx.update(files)
      .set({ kind: 'acd', refType: ACD_FILE_CERTIFICATE, refId: c.id, visibleToCustomer: 1 })
      .where(and(inArray(files.id, ids), eq(files.orderId, orderId), eq(files.customerId, customerId), eq(files.uploadedBy, 'customer'), eq(files.uploaderId, customerId),
        isNull(files.refId), isNull(files.deletedAt)))
      .returning({ id: files.id, name: files.name });
    if (!rows.length) return err('files');
    await tx.update(acd).set({ updatedAt: new Date() }).where(eq(acd.id, c.id));
    await audit(tx, { actorType: 'customer', actorId: customerId, action: 'acd.files', entity: 'acd_certificate', entityId: c.id, diff: { orderNo: o.orderNo, role: 'certificate', files: rows.map((f) => f.name) } });
    await ringStaff(tx, 'documents.uploaded', { orderId, orderNo: o.orderNo });
    return ok({ orderId });
  });
}

/**
 * An ACD certificate attached while the order was being entered: records that the customer obtains it and links the files as the
 * certificate. Files uploaded by staff are linked too, visible to the customer who supplied them. When the employee may not answer
 * for this customer (accountant, another salesperson) the files stay on the order unlinked: only management and that employee see them.
 */
export async function linkFormAcd(customerId: string, staffId: string | null, orderId: string, ids: string[]): Promise<void> {
  const db = await getDb();
  const [me] = staffId ? await db.select({ id: staffUsers.id, role: staffUsers.role }).from(staffUsers).where(eq(staffUsers.id, staffId)).limit(1) : [];
  if (staffId && !me) return;
  const r = await setAcdBy(me ? { staff: me } : { customerId }, orderId, 'customer');
  if (!r.ok) return;
  if (!me) { await attachAcdCustomerFiles(customerId, orderId, ids); return; }
  await db.transaction(async (tx) => {
    const rows = await tx.update(files).set({ kind: 'acd', refType: ACD_FILE_CERTIFICATE, refId: r.value.id, visibleToCustomer: 1 })
      .where(and(inArray(files.id, ids), eq(files.orderId, orderId), eq(files.customerId, customerId), eq(files.uploaderId, me.id), isNull(files.refId), isNull(files.deletedAt)))
      .returning({ name: files.name });
    if (rows.length) await audit(tx, { actorType: 'staff', actorId: me.id, action: 'acd.files', entity: 'acd_certificate', entityId: r.value.id, diff: { role: 'certificate', files: rows.map((f) => f.name) } });
  });
}

/** The customer removes a certificate file they uploaded (soft delete), until the certificate is locked. */
export async function removeAcdCustomerFile(customerId: string, orderId: string, fileId: string): Promise<Result<{ orderId: string }>> {
  const db = await getDb();
  return db.transaction(async (tx) => {
    const r = await customerCert(tx, customerId, orderId);
    if (!r.ok) return r;
    const { c } = r.value;
    const rows = await tx.update(files).set({ deletedAt: new Date() })
      .where(and(eq(files.id, fileId), eq(files.refId, c.id), eq(files.refType, ACD_FILE_CERTIFICATE), eq(files.customerId, customerId), eq(files.uploadedBy, 'customer'), isNull(files.deletedAt)))
      .returning({ name: files.name, refType: files.refType });
    if (!rows.length) return err('notFound');
    await audit(tx, { actorType: 'customer', actorId: customerId, action: 'acd.file_remove', entity: 'acd_certificate', entityId: c.id, diff: rows[0] });
    return ok({ orderId });
  });
}
