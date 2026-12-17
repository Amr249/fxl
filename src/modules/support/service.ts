import 'server-only';
import { eq } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import { randomDigits } from '@/lib/crypto';
import { err, ok, type Result } from '@/lib/result';
import { autoStage } from '@/modules/crm/auto';
import { audit, notify, notifyStaff } from '@/modules/notify';
import { ringStaff } from '@/modules/notify/staff-bell';
import { supportRepo } from './repo';
import type { NewTicketInput, ReplyInput, StaffReplyInput, TicketStatus } from './schema';

const { tickets, ticketMessages } = s;

async function newTicketNo() {
  const yymm = new Date().toISOString().slice(2, 7).replace('-', '');
  for (let i = 0; i < 20; i++) {
    const no = `TK-${yymm}-${randomDigits(i < 10 ? 4 : 6)}`;
    if (!(await supportRepo.ticketNoExists(no))) return no;
  }
  throw new Error('could not allocate a ticket number');
}

type Tx = Parameters<Parameters<Awaited<ReturnType<typeof getDb>>['transaction']>[0]>[0];

/** One reply = the text plus one row per extra attachment, all with the same timestamp (shown as one bubble). */
async function insertMessages(tx: Tx, m: { ticketId: string; author: 'customer' | 'staff'; authorId: string; body: string; files: string[]; at: Date }) {
  const rows = [{ body: m.body, fileId: m.files[0] ?? null }, ...m.files.slice(1).map((f) => ({ body: '', fileId: f }))];
  await tx.insert(ticketMessages).values(rows.map((r) => ({ ticketId: m.ticketId, author: m.author, authorId: m.authorId, body: r.body, fileId: r.fileId, createdAt: m.at })));
}

/** Files are uploaded under the customer with kind "ticket"; only the customer's own live files are accepted. */
async function checkFiles(ids: string[], customerId: string) {
  const valid = await supportRepo.validFiles(ids, customerId);
  return valid.length === ids.length ? valid : null;
}

// ---------------------------------------------------------------- customer side
/** `staff`: the employee who opens it for the customer; the first message then carries their name. */
/** `staffEvent`: tell the staff with this event in place of the usual "new ticket" (the AI assistant's hand-over). */
export async function createTicket(customer: { id: string; fullName: string }, v: NewTicketInput, staff?: { id: string }, staffEvent?: { type: string; payload: Record<string, unknown> }): Promise<Result<{ id: string; ticketNo: string }>> {
  let orderNo: string | null = null;
  if (v.orderId) {
    const o = await supportRepo.orderOwned(v.orderId, customer.id);
    if (!o) return err('order', undefined, 'orderId');
    orderNo = o.orderNo;
  }
  const fileIds = await checkFiles(v.files, customer.id);
  if (!fileIds) return err('files', undefined, 'files');
  const ticketNo = await newTicketNo();
  const at = new Date();
  const db = await getDb();
  const id = await db.transaction(async (tx) => {
    const [t] = await tx.insert(tickets).values({
      ticketNo, customerId: customer.id, orderId: v.orderId ?? null, subject: v.subject, category: v.category, status: 'open', lastMessageAt: at, createdAt: at,
    }).returning({ id: tickets.id });
    await insertMessages(tx, { ticketId: t.id, author: staff ? 'staff' : 'customer', authorId: staff?.id ?? customer.id, body: v.body, files: fileIds, at });
    if (staff) {
      await audit(tx, { actorType: 'staff', actorId: staff.id, action: 'ticket.create', entity: 'ticket', entityId: t.id, diff: { ticketNo, customerId: customer.id, onBehalf: true } });
      await notify(tx, customer.id, 'ticket.reply', { ticketId: t.id, ticketNo, subject: v.subject, orderId: v.orderId ?? null, orderNo });
    }
    if (staffEvent) await notifyStaff(tx, staffEvent.type, { ...staffEvent.payload, ticketId: t.id, ticketNo, customerId: customer.id, customerName: customer.fullName });
    else await notifyStaff(tx, 'ticket.message', {
      kind: 'new', ticketId: t.id, ticketNo, subject: v.subject, category: v.category, customerId: customer.id, customerName: customer.fullName,
      orderId: v.orderId ?? null, orderNo, preview: v.body.slice(0, 280),
    }, { by: staff?.id });
    return t.id;
  });
  return ok({ id, ticketNo });
}

/** Customer reply. Waiting for FXL again; a resolved ticket reopens. Closed tickets do not take replies. */
export async function customerReply(customer: { id: string; fullName: string }, v: ReplyInput): Promise<Result<{ id: string }>> {
  const r = await supportRepo.get(v.ticketId, customer.id);
  if (!r) return err('notFound');
  if (r.ticket.status === 'closed') return err('closed');
  const fileIds = await checkFiles(v.files, customer.id);
  if (!fileIds) return err('files', undefined, 'files');
  const at = new Date();
  const db = await getDb();
  // a chat the assistant handed over: staff were told once, at the hand-over; the conversation itself goes on without a ping per message
  const [fromAgent] = await db.select({ id: s.agentChats.id }).from(s.agentChats).where(eq(s.agentChats.ticketId, r.ticket.id)).limit(1);
  await db.transaction(async (tx) => {
    await insertMessages(tx, { ticketId: r.ticket.id, author: 'customer', authorId: customer.id, body: v.body, files: fileIds, at });
    await tx.update(tickets).set({ status: 'open', lastMessageAt: at }).where(eq(tickets.id, r.ticket.id));
    await notifyStaff(tx, 'ticket.message', {
      kind: r.ticket.status === 'resolved' ? 'reopened' : 'reply', ticketId: r.ticket.id, ticketNo: r.ticket.ticketNo, subject: r.ticket.subject,
      customerId: customer.id, customerName: customer.fullName, orderId: r.ticket.orderId, orderNo: r.orderNo, preview: v.body.slice(0, 280),
    }, { also: [r.ticket.assignedTo], bell: !fromAgent || r.ticket.status === 'resolved' });
  });
  return ok({ id: r.ticket.id });
}

/** Customer marks the ticket as resolved (from open or answered). */
export async function customerResolve(customerId: string, ticketId: string): Promise<Result<null>> {
  const r = await supportRepo.get(ticketId, customerId);
  if (!r) return err('notFound');
  if (r.ticket.status !== 'open' && r.ticket.status !== 'answered') return err('state');
  const db = await getDb();
  await db.transaction(async (tx) => {
    await tx.update(tickets).set({ status: 'resolved' }).where(eq(tickets.id, ticketId));
    await audit(tx, { actorType: 'customer', actorId: customerId, action: 'ticket.status', entity: 'ticket', entityId: ticketId, diff: { from: r.ticket.status, to: 'resolved' } });
  });
  return ok(null);
}

// ---------------------------------------------------------------- staff side
/** Staff reply: the customer is notified (bell + WhatsApp / email) and the ticket waits for the customer (or is resolved / closed). */
export async function staffReply(staff: { id: string }, v: StaffReplyInput): Promise<Result<{ id: string }>> {
  const r = await supportRepo.get(v.ticketId, null);
  if (!r) return err('notFound');
  const t = r.ticket;
  const fileIds = await checkFiles(v.files, t.customerId);
  if (!fileIds) return err('files', undefined, 'files');
  const at = new Date();
  const db = await getDb();
  await db.transaction(async (tx) => {
    await insertMessages(tx, { ticketId: t.id, author: 'staff', authorId: staff.id, body: v.body, files: fileIds, at });
    await tx.update(tickets).set({ status: v.after, lastMessageAt: at, assignedTo: t.assignedTo ?? staff.id }).where(eq(tickets.id, t.id));
    await autoStage(tx, t.customerId, 'replied', { staffId: staff.id });
    await notify(tx, t.customerId, 'ticket.reply', { ticketId: t.id, ticketNo: t.ticketNo, subject: t.subject, orderId: t.orderId, orderNo: r.orderNo });
    if (t.status !== v.after) await audit(tx, { actorType: 'staff', actorId: staff.id, action: 'ticket.status', entity: 'ticket', entityId: t.id, diff: { from: t.status, to: v.after, via: 'reply' } });
    if (!t.assignedTo) await audit(tx, { actorType: 'staff', actorId: staff.id, action: 'ticket.assign', entity: 'ticket', entityId: t.id, diff: { from: null, to: staff.id } });
  });
  return ok({ id: t.id });
}

export async function staffSetStatus(staff: { id: string }, ticketId: string, status: TicketStatus): Promise<Result<null>> {
  const r = await supportRepo.get(ticketId, null);
  if (!r) return err('notFound');
  if (r.ticket.status === status) return ok(null);
  const db = await getDb();
  await db.transaction(async (tx) => {
    await tx.update(tickets).set({ status }).where(eq(tickets.id, ticketId));
    await audit(tx, { actorType: 'staff', actorId: staff.id, action: 'ticket.status', entity: 'ticket', entityId: ticketId, diff: { from: r.ticket.status, to: status } });
  });
  return ok(null);
}

export async function staffAssignToMe(staff: { id: string }, ticketId: string): Promise<Result<null>> {
  const r = await supportRepo.get(ticketId, null);
  if (!r) return err('notFound');
  if (r.ticket.assignedTo === staff.id) return ok(null);
  const db = await getDb();
  await db.transaction(async (tx) => {
    await tx.update(tickets).set({ assignedTo: staff.id }).where(eq(tickets.id, ticketId));
    await audit(tx, { actorType: 'staff', actorId: staff.id, action: 'ticket.assign', entity: 'ticket', entityId: ticketId, diff: { from: r.ticket.assignedTo, to: staff.id } });
  });
  return ok(null);
}

/** Management hands a ticket to another employee (or takes it away: `to` null). The new employee is told on their bell. */
export async function staffSetAssignee(admin: { id: string }, ticketId: string, to: string | null): Promise<Result<null>> {
  const r = await supportRepo.get(ticketId, null);
  if (!r) return err('notFound');
  if (r.ticket.assignedTo === to) return ok(null);
  const db = await getDb();
  if (to) {
    const [u] = await db.select({ id: s.staffUsers.id }).from(s.staffUsers).where(eq(s.staffUsers.id, to)).limit(1);
    if (!u) return err('notFound');
  }
  await db.transaction(async (tx) => {
    await tx.update(tickets).set({ assignedTo: to }).where(eq(tickets.id, ticketId));
    await audit(tx, { actorType: 'staff', actorId: admin.id, action: 'ticket.assign', entity: 'ticket', entityId: ticketId, diff: { from: r.ticket.assignedTo, to } });
    if (to && to !== admin.id) await ringStaff(tx, 'ticket.assigned', { staffId: to, ticketId, ticketNo: r.ticket.ticketNo, customerId: r.ticket.customerId });
  });
  return ok(null);
}
