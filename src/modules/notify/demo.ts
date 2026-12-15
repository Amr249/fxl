import { and, eq, inArray } from 'drizzle-orm';
import type { PgliteDatabase } from 'drizzle-orm/pglite';
import * as s from '@/db/schema';

// Development only: a handful of read / unread notifications across event types for the demo customer.
// Run it after seedSupportDemo so the ticket reply can link to the demo ticket.
type Db = PgliteDatabase<typeof s>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

const ago = (days: number, hours = 0) => new Date(Date.now() - days * 86_400_000 - hours * 3_600_000);

export async function seedNotifyDemo(db: Db | Tx, ctx: { customerId: string; orderIds: Record<string, string> }) {
  const types = ['order.submitted', 'order.needs_action', 'quote.sent', 'shipment.stage', 'ticket.reply', 'payment.received', 'order.status'];
  const done = await db.select({ id: s.notifications.id }).from(s.notifications)
    .where(and(eq(s.notifications.customerId, ctx.customerId), inArray(s.notifications.type, types))).limit(1);
  if (done.length) return;

  const o = (no: string) => ({ orderNo: no, ...(ctx.orderIds[no] ? { orderId: ctx.orderIds[no] } : {}) });
  const [ticket] = await db.select({ id: s.tickets.id, ticketNo: s.tickets.ticketNo, subject: s.tickets.subject }).from(s.tickets)
    .where(and(eq(s.tickets.customerId, ctx.customerId), eq(s.tickets.status, 'answered'))).limit(1);
  const ships = await db.select({ id: s.shipments.id, trackingNo: s.shipments.trackingNo, stage: s.shipments.stage, orderId: s.shipments.orderId }).from(s.shipments);
  const ship = (no: string) => ships.find((x) => x.orderId === ctx.orderIds[no]);
  const sh1006 = ship('SH-2610-1006');
  const sh1005 = ship('SH-2610-1005');

  const rows: Omit<typeof s.notifications.$inferInsert, 'customerId'>[] = [
    { type: 'order.submitted', payload: { ...o('SH-2611-1002') }, readAt: ago(2), createdAt: ago(2, 1) },
    { type: 'order.needs_action', payload: { ...o('SH-2611-1003'), note: 'نحتاج قائمة التعبئة (الوزن والأبعاد) لكل كرتون' }, createdAt: ago(3) },
    { type: 'quote.sent', payload: { ...o('SH-2611-1004'), total: '4850.00', currency: 'SAR' }, createdAt: ago(4) },
    ...(ticket ? [{ type: 'ticket.reply', payload: { ticketId: ticket.id, ticketNo: ticket.ticketNo, subject: ticket.subject, ...o('SH-2611-1003') }, createdAt: ago(2, 20) }] : []),
    { type: 'shipment.stage', payload: { ...o('SH-2610-1006'), shipmentId: sh1006?.id, trackingNo: sh1006?.trackingNo ?? 'FXL-T-58077', stage: 'in_transit' }, createdAt: ago(1) },
    { type: 'shipment.stage', payload: { ...o('SH-2610-1005'), shipmentId: sh1005?.id, trackingNo: sh1005?.trackingNo ?? 'FXL-T-58102', stage: 'in_transit' }, readAt: ago(5), createdAt: ago(6) },
    { type: 'order.status', payload: { ...o('SH-2610-1005'), status: 'processing' }, readAt: ago(17), createdAt: ago(18) },
    { type: 'payment.received', payload: { ...o('SH-2610-1005'), invoiceNo: 'INV-2610-0412', total: '12650.00', currency: 'SAR' }, readAt: ago(19), createdAt: ago(20) },
  ];
  await db.insert(s.notifications).values(rows.map((r) => ({ ...r, customerId: ctx.customerId })));
}
