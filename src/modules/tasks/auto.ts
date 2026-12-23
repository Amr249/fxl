import 'server-only';
import { notifyAssigned } from '@/modules/notify/staff-inbox';
import { and, asc, eq, inArray, ne } from 'drizzle-orm';
import { getDb, schema } from '@/db';
import { logCrm } from '@/modules/crm/auto';
import { ksaDay } from '@/modules/crm/dates';
import { crmRepo } from '@/modules/crm/repo';
import { audit } from '@/modules/notify';

const { customers, staffTasks } = schema;
type Tx = Parameters<Parameters<Awaited<ReturnType<typeof getDb>>['transaction']>[0]>[0];

/**
 * Keeps the customer's follow-up task in step with the customer file. Call it inside the transaction that changed
 * the follow-up date or the owner: a customer with both has exactly one open follow-up task (owner, follow-up day);
 * otherwise the open one is closed, by `by` (the employee who made the change).
 */
export async function syncFollowUpTask(tx: Tx, customerId: string, by: string | null) {
  const [c] = await tx.select({ ownerId: customers.ownerId, followUpAt: customers.followUpAt }).from(customers).where(eq(customers.id, customerId)).limit(1);
  const open = await tx.select({ id: staffTasks.id, assigneeId: staffTasks.assigneeId, dueOn: staffTasks.dueOn }).from(staffTasks)
    .where(and(eq(staffTasks.customerId, customerId), eq(staffTasks.kind, 'follow_up'), ne(staffTasks.status, 'done'))).orderBy(asc(staffTasks.createdAt));
  const want = c?.followUpAt && c.ownerId ? { assigneeId: c.ownerId, dueOn: ksaDay(c.followUpAt) } : null;
  const keep = want ? open[0] : undefined;
  const close = open.filter((t) => t !== keep).map((t) => t.id);
  if (close.length) await tx.update(staffTasks).set({ status: 'done', doneAt: new Date(), doneBy: by }).where(inArray(staffTasks.id, close));
  if (!want) return;
  if (!keep) {
    const tasks = await tx.insert(staffTasks).values({ title: '', kind: 'follow_up', customerId, ...want }).returning({ id: staffTasks.id, assigneeId: staffTasks.assigneeId });
    await notifyAssigned(tx, tasks);
  } else if (keep.assigneeId !== want.assigneeId || keep.dueOn !== want.dueOn) {
    await tx.update(staffTasks).set(want).where(eq(staffTasks.id, keep.id));
    if (keep.assigneeId !== want.assigneeId) await notifyAssigned(tx, [{ id: keep.id, assigneeId: want.assigneeId }]);
  }
}

/**
 * "Followed up": clears the customer's reminder without a new date, logs it, and closes the follow-up task.
 * The one place this happens, whether from the customer file or from the tasks page.
 */
export async function closeFollowUp(tx: Tx, customerId: string, staffId: string) {
  await crmRepo.update(tx, customerId, { followUpAt: null });
  await logCrm(tx, { customerId, staffId, kind: 'follow_up', value: 'done' });
  await audit(tx, { actorType: 'staff', actorId: staffId, action: 'customer.crm', entity: 'customer', entityId: customerId, diff: { followUpAt: null, done: true } });
  await syncFollowUpTask(tx, customerId, staffId);
}
