import 'server-only';
import { and, asc, count, desc, eq, isNotNull, isNull, notInArray, or } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { getDb, schema } from '@/db';
import { fmtDate } from '@/lib/format';

const { orders, customers, staffUsers } = schema;
type Tx = Parameters<Parameters<Awaited<ReturnType<typeof getDb>>['transaction']>[0]>[0];
const assignee = alias(staffUsers, 'assignee');
const sender = alias(staffUsers, 'sender');

/** Orders that no longer need anyone in operations. */
const CLOSED = ['completed', 'cancelled'];
/** Handed to this operations employee, or to a department with nobody named. */
const mine = (staffId: string) => and(isNotNull(orders.handoffDept), or(eq(orders.assignedStaffId, staffId), isNull(orders.assignedStaffId)), notInArray(orders.status, CLOSED));

export type HandoffState = { dept: string; assignedStaffId: string | null; assignee: string | null; note: string | null; at: string; by: string | null };
type Viewer = { id: string; role: string };

/** Who may hand an order over or change the hand-over: management, or the customer's own sales employee (the one who sent it, once sent). */
export const canHandoff = (me: Viewer, o: { ownerId: string | null; handoffBy: string | null }) =>
  me.role === 'admin' || (me.role === 'support' && o.ownerId === me.id && (!o.handoffBy || o.handoffBy === me.id));

export const handoffRepo = {
  /** The order with what the hand-over rules need. */
  async order(id: string) {
    const db = await getDb();
    const [o] = await db.select({
      id: orders.id, orderNo: orders.orderNo, status: orders.status, customerId: orders.customerId, handoffDept: orders.handoffDept,
      assignedStaffId: orders.assignedStaffId, handoffAt: orders.handoffAt, handoffBy: orders.handoffBy, ownerId: customers.ownerId, seriousness: customers.seriousness,
    }).from(orders).innerJoin(customers, eq(customers.id, orders.customerId)).where(eq(orders.id, id)).limit(1);
    return o ?? null;
  },
  /** Active operations staff, for the assignee list. */
  async opsStaff() {
    const db = await getDb();
    return db.select({ id: staffUsers.id, name: staffUsers.name }).from(staffUsers)
      .where(and(eq(staffUsers.status, 'active'), eq(staffUsers.role, 'ops'))).orderBy(asc(staffUsers.name));
  },
  /** Everything HandoffCard needs on the staff order page: the current hand-over, the operations staff and whether this viewer may edit. */
  async card(orderId: string, me: Viewer, locale: string): Promise<{ state: HandoffState | null; ops: { id: string; name: string }[]; canEdit: boolean }> {
    const db = await getDb();
    const [o] = await db.select({
      dept: orders.handoffDept, assignedStaffId: orders.assignedStaffId, note: orders.handoffNote, at: orders.handoffAt, handoffBy: orders.handoffBy,
      status: orders.status, ownerId: customers.ownerId, assignee: assignee.name, by: sender.name,
    }).from(orders).innerJoin(customers, eq(customers.id, orders.customerId))
      .leftJoin(assignee, eq(assignee.id, orders.assignedStaffId)).leftJoin(sender, eq(sender.id, orders.handoffBy))
      .where(eq(orders.id, orderId)).limit(1);
    if (!o) return { state: null, ops: [], canEdit: false };
    const canEdit = canHandoff(me, o) && !['draft', ...CLOSED].includes(o.status);
    return {
      state: o.dept ? { dept: o.dept, assignedStaffId: o.assignedStaffId, assignee: o.assignee, note: o.note, at: fmtDate(o.at, locale, true), by: o.by } : null,
      ops: canEdit ? await this.opsStaff() : [],
      canEdit,
    };
  },
  async set(tx: Tx, orderId: string, v: Pick<typeof orders.$inferInsert, 'handoffDept' | 'assignedStaffId' | 'handoffNote' | 'handoffAt' | 'handoffBy'>) {
    await tx.update(orders).set({ ...v, updatedAt: new Date() }).where(eq(orders.id, orderId));
  },
  async markSerious(tx: Tx, customerId: string) {
    await tx.update(customers).set({ seriousness: 'serious' }).where(eq(customers.id, customerId));
  },
  /** Open orders handed to this operations employee, or to operations with nobody named; newest hand-over first. */
  async forOps(staffId: string, limit = 20) {
    const db = await getDb();
    return db.select({
      id: orders.id, orderNo: orders.orderNo, type: orders.type, status: orders.status, customer: customers.fullName,
      dept: orders.handoffDept, note: orders.handoffNote, at: orders.handoffAt, assignedStaffId: orders.assignedStaffId,
    }).from(orders).innerJoin(customers, eq(customers.id, orders.customerId)).where(mine(staffId)).orderBy(desc(orders.handoffAt)).limit(limit);
  },
  async countForOps(staffId: string) {
    const db = await getDb();
    const [r] = await db.select({ n: count() }).from(orders).where(mine(staffId));
    return r.n;
  },
};
