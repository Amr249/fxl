import { inArray } from 'drizzle-orm';
import type { PgliteDatabase } from 'drizzle-orm/pglite';
import * as s from '@/db/schema';

/** Development demo: goods in the China warehouse for the demo customer (2 in stock, 1 reserved, 1 shipped). Idempotent. */
export async function seedWarehouseDemo(db: PgliteDatabase<typeof s>, ctx: { customerId: string; orderIds: Record<string, string> }) {
  const day = (n: number) => new Date(Date.now() - n * 86_400_000);
  const rows: Omit<typeof s.warehouseReceipts.$inferInsert, 'customerId'>[] = [
    { receiptNo: 'WR-2611-2001', supplierName: 'Yiwu Hongda Toys Co.', courierTrackingNo: 'SF1428877320515', description: 'ألعاب أطفال بلاستيكية في كراتين مغلقة', cartons: 12, weightKg: '186.40', cbm: '1.420', condition: 'ok', status: 'in_stock', receivedAt: day(3) },
    { receiptNo: 'WR-2611-2002', supplierName: 'Guangzhou Meilan Textile', courierTrackingNo: 'YT7781203364412', description: 'عبايات وأقمشة', cartons: 6, weightKg: '94.00', cbm: '0.780', condition: 'damaged', notes: 'كرتون واحد ممزق من الخارج، المحتوى سليم وتم تصويره.', status: 'in_stock', receivedAt: day(1) },
    { receiptNo: 'WR-2611-2003', supplierName: 'Shenzhen Aoke Electronics', courierTrackingNo: 'ZTO75310288841', description: 'سماعات لاسلكية مع الشواحن', cartons: 4, weightKg: '38.50', cbm: '0.310', condition: 'ok', status: 'reserved', orderId: ctx.orderIds['SH-2611-1004'] ?? null, receivedAt: day(8) },
    { receiptNo: 'WR-2609-2004', supplierName: 'Yiwu Jinxin Home', description: 'أدوات منزلية', cartons: 20, weightKg: '410.00', cbm: '3.600', condition: 'ok', status: 'shipped', orderId: ctx.orderIds['SH-2609-1007'] ?? null, receivedAt: day(70) },
  ];
  const have = new Set((await db.select({ no: s.warehouseReceipts.receiptNo }).from(s.warehouseReceipts)
    .where(inArray(s.warehouseReceipts.receiptNo, rows.map((r) => r.receiptNo)))).map((r) => r.no));
  const add = rows.filter((r) => !have.has(r.receiptNo)).map((r) => ({ ...r, customerId: ctx.customerId, status: r.orderId || r.status === 'in_stock' ? r.status : 'in_stock' }));
  if (add.length) await db.insert(s.warehouseReceipts).values(add);
}
