import { eq } from 'drizzle-orm';
import type { PgliteDatabase } from 'drizzle-orm/pglite';
import * as s from './schema';
import { seedBillingDemo } from '@/modules/billing/demo';
import { seedNotifyDemo } from '@/modules/notify/demo';
import { seedOrdersDemo } from '@/modules/orders/demo';
import { seedQuotesDemo } from '@/modules/quotes/demo';
import { seedShipmentsDemo } from '@/modules/shipments/demo';
import { seedStaffDemo } from '@/modules/staff/demo';
import { seedSupportDemo } from '@/modules/support/demo';
import { seedSimpleDemo } from '@/modules/services/simple/demo';
import { seedWarehouseDemo } from '@/modules/warehouse/demo';

// Development only: a demo customer with orders in every main status, so the portal can be shown without typing data in.
// Sign in with DEMO.phone or DEMO.email; the code shows on the verify screen in development.
export const DEMO = { phone: '+966500000000', email: 'demo@fxl.test' };

const day = 86_400_000;
const ago = (d: number) => new Date(Date.now() - d * day);

export async function seedDemo(db: PgliteDatabase<typeof s>) {
  const found = await db.select({ id: s.customers.id }).from(s.customers).where(eq(s.customers.email, DEMO.email));
  if (found.length) return seedFxlServicesDemo(db, found[0].id); // newer demo parts reach an existing local database

  const cities = await db.select().from(s.cities);
  const ports = await db.select().from(s.ports);
  const city = (en: string) => cities.find((c) => c.nameEn === en)!.id;
  const port = (code: string) => ports.find((p) => p.code === code)!.id;

  const customerId = await db.transaction(async (tx) => {
    const [c] = await tx.insert(s.customers).values({
      accountCode: 'FXL-1001', fullName: 'محمد العتيبي', email: DEMO.email, phone: DEMO.phone, country: 'SA',
      companyName: 'مؤسسة الأفق للتجارة', otpChannel: 'whatsapp', phoneVerifiedAt: ago(40), emailVerifiedAt: ago(40), createdAt: ago(40),
    }).returning();

    await tx.insert(s.addresses).values([
      { customerId: c.id, country: 'SA', label: 'المستودع', recipientName: 'محمد العتيبي', phone: DEMO.phone, region: 'الرياض', cityId: city('Riyadh'),
        district: 'السلي', street: 'طريق الخرج', buildingNo: '7421', additionalNo: '3310', postalCode: '14322', shortAddress: 'RSAA7421', isDefault: true },
      { customerId: c.id, country: 'SD', label: 'فرع بورتسودان', recipientName: 'أحمد عثمان', phone: '+249912345678', cityId: city('Port Sudan'),
        addressText: 'حي الميناء، شارع الجمهورية، بجوار بنك الخرطوم' },
    ]);

    type O = { no: string; status: string; days: number; mode: 'sea' | 'air'; sea?: 'lcl' | 'fcl'; delivery: 'door' | 'port' | 'airport';
      from: string; to: string; port?: string; cargo: string; containers?: [string, number][]; supplier?: string; trail: [string, string, number, string?][];
      shipment?: { stage: string; tracking: string; container?: string; eta: number; events: [string, string, number][] } };

    const list: O[] = [
      { no: 'SH-2611-1001', status: 'draft', days: 1, mode: 'sea', sea: 'lcl', delivery: 'door', from: 'Yiwu', to: 'Riyadh', cargo: 'أدوات منزلية بلاستيكية',
        trail: [['', 'draft', 1]] },
      { no: 'SH-2611-1002', status: 'awaiting_pricing', days: 2, mode: 'sea', sea: 'fcl', delivery: 'port', from: 'Guangzhou', to: 'Jeddah', port: 'SAJED',
        cargo: 'أثاث مكتبي', containers: [['40HC', 2]], supplier: 'Foshan Hongye Furniture Co.',
        trail: [['', 'awaiting_pricing', 2]] },
      { no: 'SH-2611-1003', status: 'needs_action', days: 4, mode: 'air', delivery: 'door', from: 'Shenzhen', to: 'Dammam', cargo: 'إكسسوارات جوالات',
        trail: [['', 'awaiting_pricing', 4], ['awaiting_pricing', 'needs_action', 3, 'نحتاج قائمة التعبئة (الوزن والأبعاد) لكل كرتون']] },
      { no: 'SH-2611-1004', status: 'quote_ready', days: 6, mode: 'sea', sea: 'lcl', delivery: 'door', from: 'Yiwu', to: 'Riyadh', cargo: 'ملابس جاهزة',
        trail: [['', 'awaiting_pricing', 6], ['awaiting_pricing', 'under_review', 5], ['under_review', 'quote_ready', 4, 'عرض السعر جاهز']] },
      { no: 'SH-2610-1005', status: 'processing', days: 24, mode: 'sea', sea: 'fcl', delivery: 'door', from: 'Ningbo', to: 'Riyadh', port: 'SADMM',
        cargo: 'بلاط سيراميك', containers: [['20GP', 1]],
        trail: [['', 'awaiting_pricing', 24], ['awaiting_pricing', 'quote_ready', 22], ['quote_ready', 'accepted', 21], ['accepted', 'processing', 18]],
        shipment: { stage: 'in_transit', tracking: 'FXL-T-58102', container: 'MSKU7841203', eta: -9,
          events: [['picked_up', 'نينغبو', 16], ['warehouse', 'مستودع FXL - نينغبو', 14], ['in_transit', 'بحر العرب', 6]] } },
      { no: 'SH-2610-1006', status: 'processing', days: 30, mode: 'air', delivery: 'airport', from: 'Guangzhou', to: 'Jeddah', port: 'JED',
        cargo: 'قطع غيار سيارات',
        trail: [['', 'awaiting_pricing', 30], ['awaiting_pricing', 'quote_ready', 29], ['quote_ready', 'accepted', 28], ['accepted', 'processing', 27]],
        shipment: { stage: 'customs', tracking: 'FXL-T-58077', eta: -1,
          events: [['picked_up', 'قوانغتشو', 26], ['warehouse', 'مستودع FXL - قوانغتشو', 25], ['in_transit', 'رحلة CZ-6043', 3], ['customs', 'جمارك مطار جدة', 1]] } },
      { no: 'SH-2609-1007', status: 'completed', days: 60, mode: 'sea', sea: 'lcl', delivery: 'door', from: 'Yiwu', to: 'Port Sudan', cargo: 'مستلزمات مدرسية',
        trail: [['', 'awaiting_pricing', 60], ['awaiting_pricing', 'quote_ready', 58], ['quote_ready', 'accepted', 57], ['accepted', 'processing', 55], ['processing', 'completed', 20]] },
      { no: 'SH-2609-1008', status: 'cancelled', days: 45, mode: 'air', delivery: 'door', from: 'Shenzhen', to: 'Riyadh', cargo: 'سماعات لاسلكية',
        trail: [['', 'awaiting_pricing', 45], ['awaiting_pricing', 'cancelled', 44, 'ألغاه العميل']] },
    ];

    for (const o of list) {
      const toSudan = o.to === 'Port Sudan';
      const [order] = await tx.insert(s.orders).values({
        orderNo: o.no, customerId: c.id, type: 'shipping', status: o.status,
        submittedAt: o.status === 'draft' ? null : ago(o.days), createdAt: ago(o.days), updatedAt: ago(o.trail.at(-1)![2]),
      }).returning();
      await tx.insert(s.shippingDetails).values({
        orderId: order.id, cnCityId: city(o.from), destCountry: toSudan ? 'SD' : 'SA', destCityId: city(o.to), mode: o.mode,
        seaMethod: o.sea ?? null, delivery: o.delivery, portId: o.port ? port(o.port) : null,
        supplierCount: 1, packingMethod: o.supplier ? 'contact' : 'manual', cargoDescription: o.cargo,
      });
      if (o.containers) await tx.insert(s.orderContainers).values(o.containers.map(([type, qty]) => ({ orderId: order.id, type, qty })));
      if (o.supplier) await tx.insert(s.orderSuppliers).values({ orderId: order.id, name: o.supplier, phoneWechat: '+86 138 0000 0000' });
      await tx.insert(s.orderStatusHistory).values(o.trail.map(([from, to, d, note]) => ({
        orderId: order.id, fromStatus: from || null, toStatus: to, actor: to === 'cancelled' || to === 'accepted' || !from ? 'customer' : 'staff', note: note ?? null, createdAt: ago(d),
      })));
      if (o.status === 'quote_ready') await tx.insert(s.quotes).values({ orderId: order.id, total: '4850.00', validUntil: ago(-7), createdAt: ago(4) });
      if (o.shipment) {
        const [sh] = await tx.insert(s.shipments).values({
          orderId: order.id, trackingNo: o.shipment.tracking, containerNo: o.shipment.container ?? null, stage: o.shipment.stage,
          eta: ago(o.shipment.eta), carrier: o.mode === 'sea' ? 'Maersk' : 'China Southern Cargo', createdAt: ago(o.days - 6),
        }).returning();
        await tx.insert(s.shipmentEvents).values(o.shipment.events.map(([stage, location, d]) => ({ shipmentId: sh.id, stage, location, occurredAt: ago(d) })));
      }
    }

    return c.id;
  });

  // Module demo data (each module owns its own seed; order matters).
  const rows = await db.select({ id: s.orders.id, no: s.orders.orderNo }).from(s.orders).where(eq(s.orders.customerId, customerId));
  const ctx = { customerId, orderIds: Object.fromEntries(rows.map((r) => [r.no, r.id])) as Record<string, string> };
  await seedStaffDemo(db);
  await seedOrdersDemo(db, ctx);
  await seedQuotesDemo(db, ctx);
  await seedShipmentsDemo(db, ctx);
  await seedBillingDemo(db, ctx);
  await seedSupportDemo(db, ctx);
  await seedNotifyDemo(db, ctx);
  await seedFxlServicesDemo(db, customerId);
}

/** Demo data for the FXL-specific services (sourcing, car, China warehouse). Each seed skips rows that already exist. */
async function seedFxlServicesDemo(db: PgliteDatabase<typeof s>, customerId: string) {
  const rows = await db.select({ id: s.orders.id, no: s.orders.orderNo }).from(s.orders).where(eq(s.orders.customerId, customerId));
  const ctx = { customerId, orderIds: Object.fromEntries(rows.map((r) => [r.no, r.id])) as Record<string, string> };
  await seedSimpleDemo(db, ctx);
  await seedWarehouseDemo(db, ctx);
}
