import { eq } from 'drizzle-orm';
import type { PgliteDatabase } from 'drizzle-orm/pglite';
import * as s from '@/db/schema';
import { getStorage } from '@/modules/files/storage';

/**
 * Development demo for billing (idempotent: does nothing when the demo customer already has invoices):
 * - SH-2610-1005: invoice paid by card
 * - SH-2610-1006: unpaid invoice due in 2 days, with a pending bank transfer waiting for staff review
 * - SH-2609-1007: invoice paid by bank transfer (confirmed)
 */
const day = 86_400_000;
const ago = (d: number) => new Date(Date.now() - d * day);
const yymm = (d: Date) => d.toISOString().slice(2, 7).replace('-', '');

type L = [ar: string, en: string, qty: number, unit: number];

/** Tiny one-page PDF so the receipt preview link opens something real. */
function receiptPdf(lines: string[]) {
  const text = lines.map((l, i) => `BT /F1 12 Tf 60 ${760 - i * 22} Td (${l.replace(/[()\\]/g, '')}) Tj ET`).join('\n');
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const offs: number[] = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new TextEncoder().encode(out);
}

export async function seedBillingDemo(db: PgliteDatabase<typeof s>, ctx: { customerId: string; orderIds: Record<string, string> }) {
  const has = await db.select({ id: s.invoices.id }).from(s.invoices).where(eq(s.invoices.customerId, ctx.customerId)).limit(1);
  if (has.length) return;
  const [cust] = await db.select({ country: s.customers.country }).from(s.customers).where(eq(s.customers.id, ctx.customerId)).limit(1);
  if (!cust) return;

  // receipts are stored before the transaction (storage is not transactional)
  const receipts: Record<string, { id: string; key: string; size: number }> = {};
  for (const [tag, no] of [['1007', 'SH-2609-1007'], ['1006', 'SH-2610-1006']] as const) {
    if (!ctx.orderIds[no]) continue;
    const id = crypto.randomUUID();
    const key = `${ctx.customerId}/demo/${id}.pdf`;
    const bytes = receiptPdf(['Demo bank transfer receipt', `Reference: ${no}`, 'Beneficiary: FXL Trading & Import', 'Development data only']);
    try { await getStorage().put(key, bytes, 'application/pdf'); } catch { continue; }
    receipts[tag] = { id, key, size: bytes.byteLength };
  }

  await db.transaction(async (tx) => {
    const make = async (no: string, seq: string, o: { issued: number; due: number; lines: L[] }) => {
      const orderId = ctx.orderIds[no];
      if (!orderId) return null;
      const lines = o.lines.map(([labelAr, labelEn, qty, unit]) => ({ labelAr, labelEn, qty, unit, amount: Math.round(qty * unit * 100) / 100 }));
      const subtotal = lines.reduce((a, l) => a + l.amount, 0);
      const issuedAt = ago(o.issued);
      const [inv] = await tx.insert(s.invoices).values({
        invoiceNo: `INV-${yymm(issuedAt)}-${seq}`, orderId, customerId: ctx.customerId, currency: 'SAR',
        subtotal: subtotal.toFixed(2), vatRate: '0', vat: '0', total: subtotal.toFixed(2),
        dueDate: ago(-o.due), issuedAt, createdAt: issuedAt, // due: days from today (negative = in the past)
      }).returning();
      await tx.insert(s.invoiceLines).values(lines.map((l) => ({ invoiceId: inv.id, labelAr: l.labelAr, labelEn: l.labelEn, qty: l.qty.toFixed(3), unitPrice: l.unit.toFixed(2), amount: l.amount.toFixed(2) })));
      return inv;
    };
    const markPaid = async (inv: typeof s.invoices.$inferSelect, at: Date) =>
      tx.update(s.invoices).set({ amountPaid: inv.total, status: 'paid', paidAt: at }).where(eq(s.invoices.id, inv.id));

    // 1005 — FCL Ningbo → Riyadh, paid in full (recorded by staff)
    const a = await make('SH-2610-1005', '4105', { issued: 21, due: -14, lines: [
      ['شحن بحري حاوية كاملة 40HC من نينغبو إلى الدمام', 'Sea freight FCL 40HC Ningbo → Dammam', 1, 9800],
      ['تخليص جمركي ورسوم الميناء', 'Customs clearance and port fees', 1, 1450],
      ['نقل الحاوية من الدمام إلى الرياض', 'Container haulage Dammam → Riyadh', 1, 2200],
    ] });
    if (a) {
      await tx.insert(s.payments).values({ invoiceId: a.id, customerId: ctx.customerId, method: 'bank_transfer', provider: 'manual', amount: a.total, currency: 'SAR', status: 'paid', reviewNote: 'Transfer ref 88213', paidAt: ago(20), createdAt: ago(20) });
      await markPaid(a, ago(20));
    }

    // 1006 — air Guangzhou → Jeddah, unpaid and due in 2 days; customer sent a partial transfer that waits for review
    const b = await make('SH-2610-1006', '4106', { issued: 5, due: 2, lines: [
      ['شحن جوي من قوانغتشو إلى مطار جدة — 320 كجم', 'Air freight Guangzhou → Jeddah airport — 320 kg', 320, 14.5],
      ['تخليص جمركي في مطار جدة', 'Customs clearance at Jeddah airport', 1, 650],
    ] });
    if (b && receipts['1006']) {
      await tx.insert(s.files).values({ id: receipts['1006'].id, customerId: ctx.customerId, orderId: b.orderId, kind: 'receipt', storageKey: receipts['1006'].key, name: 'transfer-receipt-1006.pdf', mime: 'application/pdf', size: receipts['1006'].size, uploadedBy: 'customer', uploaderId: ctx.customerId, createdAt: ago(1) });
      await tx.insert(s.payments).values({ invoiceId: b.id, customerId: ctx.customerId, method: 'bank_transfer', provider: 'manual', amount: '2000.00', currency: 'SAR', status: 'pending', receiptFileId: receipts['1006'].id, paidAt: ago(1), createdAt: ago(1) });
      await tx.insert(s.outbox).values({ event: 'payment.receipt', channel: 'staff', payload: { invoiceId: b.id, invoiceNo: b.invoiceNo, orderNo: 'SH-2610-1006', amount: '2000.00', currency: 'SAR', customerId: ctx.customerId } });
    }

    // 1007 — LCL Yiwu → Port Sudan, paid by bank transfer (recorded by staff with the receipt)
    const c = await make('SH-2609-1007', '4107', { issued: 52, due: -45, lines: [
      ['شحن بحري جزئي (LCL) من ييوو إلى بورتسودان — 6 م³', 'Sea freight LCL Yiwu → Port Sudan — 6 CBM', 6, 780],
      ['تخليص جمركي في بورتسودان', 'Customs clearance in Port Sudan', 1, 1200],
    ] });
    if (c) {
      const r = receipts['1007'];
      if (r) await tx.insert(s.files).values({ id: r.id, customerId: ctx.customerId, orderId: c.orderId, kind: 'receipt', storageKey: r.key, name: 'transfer-receipt-1007.pdf', mime: 'application/pdf', size: r.size, uploadedBy: 'staff', createdAt: ago(50) });
      await tx.insert(s.payments).values({ invoiceId: c.id, customerId: ctx.customerId, method: 'bank_transfer', provider: 'manual', amount: c.total, currency: 'SAR', status: 'paid', receiptFileId: r?.id ?? null, reviewNote: 'Matched with bank statement', paidAt: ago(50), createdAt: ago(50) });
      await markPaid(c, ago(49));
    }

    await tx.insert(s.notifications).values([
      ...(b ? [{ customerId: ctx.customerId, type: 'invoice.issued', payload: { invoiceId: b.id, invoiceNo: b.invoiceNo, orderNo: 'SH-2610-1006' }, createdAt: ago(5) }] : []),
      ...(a ? [{ customerId: ctx.customerId, type: 'payment.received', payload: { invoiceId: a.id, invoiceNo: a.invoiceNo, orderNo: 'SH-2610-1005' }, createdAt: ago(20) }] : []),
    ]);
  });
}
