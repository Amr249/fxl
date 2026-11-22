import { eq } from 'drizzle-orm';
import type { PgliteDatabase } from 'drizzle-orm/pglite';
import * as s from '@/db/schema';

// Development only: two tickets for the demo customer (one waiting for the customer, one resolved).
type Db = PgliteDatabase<typeof s>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

const ago = (days: number, hours = 0) => new Date(Date.now() - days * 86_400_000 - hours * 3_600_000);

export async function seedSupportDemo(db: Db | Tx, ctx: { customerId: string; orderIds: Record<string, string> }) {
  const existing = await db.select({ id: s.tickets.id }).from(s.tickets).where(eq(s.tickets.customerId, ctx.customerId)).limit(1);
  if (existing.length) return;
  const [staff] = await db.select({ id: s.staffUsers.id }).from(s.staffUsers).limit(1);
  const staffId = staff?.id ?? null;
  const yymm = new Date().toISOString().slice(2, 7).replace('-', '');

  const [t1] = await db.insert(s.tickets).values({
    ticketNo: `TK-${yymm}-1001`, customerId: ctx.customerId, orderId: ctx.orderIds['SH-2611-1003'] ?? null,
    subject: 'متى يوصلني عرض السعر للشحنة الجوية؟', category: 'order', status: 'answered', assignedTo: staffId,
    lastMessageAt: ago(2, 20), createdAt: ago(3, 6),
  }).returning({ id: s.tickets.id });
  await db.insert(s.ticketMessages).values([
    { ticketId: t1.id, author: 'customer', authorId: ctx.customerId, createdAt: ago(3, 6),
      body: 'السلام عليكم، أرسلت طلب الشحن الجوي لإكسسوارات الجوالات من شنتشن إلى الدمام قبل يومين وما وصلني عرض السعر للحين. متى تتوقعون يجهز؟' },
    { ticketId: t1.id, author: 'staff', authorId: staffId, createdAt: ago(3, 2),
      body: 'وعليكم السلام أستاذ محمد، شكراً لتواصلك. عشان نحسب الوزن الحجمي بدقة نحتاج قائمة التعبئة (Packing List) من المورد: عدد الكراتين، وزن كل كرتون وأبعاده.' },
    { ticketId: t1.id, author: 'customer', authorId: ctx.customerId, createdAt: ago(2, 23),
      body: 'تمام، طلبتها من المورد. هل يكفي أرسل صور الكراتين مع الوزن التقريبي؟' },
    { ticketId: t1.id, author: 'staff', authorId: staffId, createdAt: ago(2, 20),
      body: 'الأفضل ملف قائمة التعبئة نفسه (Excel أو PDF). أول ما ترفعه في صفحة الطلب SH-2611-1003 نرسل لك عرض السعر خلال 24 ساعة.' },
  ]);

  const [t2] = await db.insert(s.tickets).values({
    ticketNo: `TK-${yymm}-1002`, customerId: ctx.customerId, orderId: ctx.orderIds['SH-2610-1005'] ?? null,
    subject: 'استفسار عن بنود فاتورة شحنة السيراميك', category: 'billing', status: 'resolved', assignedTo: staffId,
    lastMessageAt: ago(11), createdAt: ago(12, 4),
  }).returning({ id: s.tickets.id });
  await db.insert(s.ticketMessages).values([
    { ticketId: t2.id, author: 'customer', authorId: ctx.customerId, createdAt: ago(12, 4),
      body: 'مرحباً، في فاتورة شحنة السيراميك بند نقل الحاوية من الدمام إلى الرياض. هل هذا السعر يشمل التنزيل في المستودع؟' },
    { ticketId: t2.id, author: 'staff', authorId: staffId, createdAt: ago(12, 1),
      body: 'أهلاً بك. السعر يشمل التوصيل حتى باب المستودع، أما التنزيل فيتم بعمالة المستودع. وضّحنا ذلك في ملاحظة الفاتورة.' },
    { ticketId: t2.id, author: 'customer', authorId: ctx.customerId, createdAt: ago(11),
      body: 'وصلت، شكراً على سرعة التجاوب.' },
  ]);
}
