import { and, eq, inArray } from 'drizzle-orm';
import type { PgliteDatabase } from 'drizzle-orm/pglite';
import * as s from '@/db/schema';

// Development only: one customs, one buy-on-behalf and one domestic transport request for the demo customer,
// plus a filled packing list on SH-2611-1002. Idempotent (skips orders that already exist).
type Db = PgliteDatabase<typeof s>;
const day = 86_400_000;
const ago = (d: number) => new Date(Date.now() - d * day);

export async function seedOrdersDemo(db: Db, ctx: { customerId: string; orderIds: Record<string, string> }) {
  const nos = ['CU-2611-1009', 'PU-2611-1010', 'TR-2611-1011'];
  const found = await db.select({ orderNo: s.orders.orderNo }).from(s.orders).where(inArray(s.orders.orderNo, nos));
  const has = new Set(found.map((r) => r.orderNo));
  const cities = await db.select().from(s.cities);
  const ports = await db.select().from(s.ports);
  const city = (en: string) => cities.find((c) => c.nameEn === en)?.id ?? null;
  const port = (code: string) => ports.find((p) => p.code === code)?.id ?? null;
  const [address] = await db.select({ id: s.addresses.id }).from(s.addresses)
    .where(and(eq(s.addresses.customerId, ctx.customerId), eq(s.addresses.country, 'SA'), eq(s.addresses.isDefault, true))).limit(1);

  await db.transaction(async (tx) => {
    const order = async (no: string, type: string, status: string, days: number, trail: [string, string, number, string?][], extra: Partial<typeof s.orders.$inferInsert> = {}) => {
      const [o] = await tx.insert(s.orders).values({
        orderNo: no, customerId: ctx.customerId, type, status, submittedAt: ago(days), createdAt: ago(days), updatedAt: ago(trail.at(-1)![2]), ...extra,
      }).returning({ id: s.orders.id });
      await tx.insert(s.orderStatusHistory).values(trail.map(([from, to, d, note]) => ({
        orderId: o.id, fromStatus: from || null, toStatus: to, actor: !from || to === 'accepted' ? 'customer' : 'staff', actorId: !from || to === 'accepted' ? ctx.customerId : null, note: note ?? null, createdAt: ago(d),
      })));
      ctx.orderIds[no] = o.id;
      return o.id;
    };

    // Customs clearance: goods already on the water to Jeddah, waiting for FXL's price
    if (!has.has('CU-2611-1009')) {
      const id = await order('CU-2611-1009', 'customs', 'awaiting_pricing', 1, [['', 'draft', 1], ['draft', 'awaiting_pricing', 1]],
        { addressId: address?.id ?? null, notes: 'البضاعة تحتاج شهادة سابر للمطابقة قبل الفسح.' });
      await tx.insert(s.customsDetails).values({
        orderId: id, commercialName: 'مؤسسة الأفق للتجارة', crNumber: '1010456789', taxNumber: '310456789000003', exportCountry: 'CN', importCountry: 'SA',
        mode: 'sea', portId: port('SAJED'), blNo: 'COSU6284310570', arrivalDate: ago(-12), goodsDescription: 'إضاءة LED مكتبية وكيابل USB، 240 كرتوناً',
        goodsValue: '18400.00', currency: 'USD', needsDelivery: true,
      });
    }

    // Buy on behalf: FXL found the products and sent a quote
    if (!has.has('PU-2611-1010')) {
      const id = await order('PU-2611-1010', 'purchase', 'quote_ready', 5, [['', 'draft', 5], ['draft', 'awaiting_pricing', 5], ['awaiting_pricing', 'under_review', 4], ['under_review', 'quote_ready', 2, 'وجدنا المورّدين وتفاوضنا على السعر']]);
      await tx.insert(s.purchaseDetails).values({ orderId: id, destCountry: 'SA', destCityId: city('Riyadh'), budget: '12000.00', currency: 'SAR', needShipping: true, inspection: true });
      await tx.insert(s.purchaseItems).values([
        { orderId: id, name: 'كراسي مكتب شبكية', description: 'لون أسود، مسند رأس، قاعدة ألمنيوم', productUrl: 'https://detail.1688.com/offer/658812345678.html', qty: 40, targetPrice: '145.00' },
        { orderId: id, name: 'مكاتب قابلة لتعديل الارتفاع', description: '140×70 سم، محرك واحد، سطح خشبي بلون الجوز', productUrl: 'https://www.alibaba.com/product-detail/electric-standing-desk_1600123456789.html', qty: 20, targetPrice: '520.00' },
      ]);
      const [q] = await tx.insert(s.quotes).values({ orderId: id, total: '11650.00', currency: 'SAR', validUntil: ago(-5), createdAt: ago(2), notes: 'يشمل سعر المنتجات وعمولة الشراء وفحص الجودة. الشحن يُسعَّر في طلب منفصل.' }).returning({ id: s.quotes.id });
      await tx.insert(s.quoteLines).values([
        { quoteId: q.id, labelAr: 'كراسي مكتب شبكية × 40', labelEn: 'Mesh office chairs × 40', qty: '40', unitPrice: '138.00', amount: '5520.00' },
        { quoteId: q.id, labelAr: 'مكاتب قابلة لتعديل الارتفاع × 20', labelEn: 'Height-adjustable desks × 20', qty: '20', unitPrice: '255.00', amount: '5100.00' },
        { quoteId: q.id, labelAr: 'عمولة الشراء وفحص الجودة', labelEn: 'Purchase fee and quality inspection', qty: '1', unitPrice: '1030.00', amount: '1030.00' },
      ]);
    }

    // Domestic transport: accepted and on the road between Jeddah and Riyadh
    if (!has.has('TR-2611-1011')) {
      const id = await order('TR-2611-1011', 'transport', 'processing', 6, [
        ['', 'draft', 6], ['draft', 'awaiting_pricing', 6], ['awaiting_pricing', 'quote_ready', 5], ['quote_ready', 'accepted', 5], ['accepted', 'processing', 1, 'تم تحميل الشحنة'],
      ]);
      await tx.insert(s.transportDetails).values({
        orderId: id, country: 'SA', fromCityId: city('Jeddah'), toCityId: city('Riyadh'), pickupAddress: 'ميناء جدة الإسلامي، بوابة 5، ساحة الحاويات',
        dropoffAddressId: address?.id ?? null, dropoffText: address ? null : 'الرياض، حي السلي، طريق الخرج', vehicleType: 'trailer',
        cargoDescription: 'بلاط سيراميك على طبليات', pieces: 22, weightKg: '19800.00', cbm: '28.500', pickupDate: ago(1),
      });
      await tx.insert(s.quotes).values({ orderId: id, total: '3200.00', currency: 'SAR', status: 'accepted', respondedAt: ago(5), createdAt: ago(5) });
    }

    // Packing list for the FCL furniture order
    const sh = ctx.orderIds['SH-2611-1002'];
    if (sh) {
      const [exists] = await tx.select({ id: s.packingLists.id }).from(s.packingLists).where(eq(s.packingLists.orderId, sh)).limit(1);
      if (!exists) {
        const rows = [
          { cartons: 60, grossKg: 32, l: 120, w: 65, h: 55, items: [{ name: 'Office chair (knock-down)', hs: '9401.31', qty: 1, price: '310.00' }] },
          { cartons: 45, grossKg: 48, l: 150, w: 80, h: 18, items: [{ name: 'Desk top 140×70', hs: '9403.30', qty: 1, price: '420.00' }, { name: 'Desk frame kit', hs: '9403.90', qty: 1, price: '180.00' }] },
          { cartons: 20, grossKg: 26, l: 90, w: 50, h: 60, items: [{ name: 'Filing cabinet, 3 drawers', hs: '9403.10', qty: 1, price: '260.00' }] },
        ];
        const totalCartons = rows.reduce((a, r) => a + r.cartons, 0);
        const totalCbm = rows.reduce((a, r) => a + (r.cartons * r.l * r.w * r.h) / 1_000_000, 0);
        const totalKg = rows.reduce((a, r) => a + r.cartons * r.grossKg, 0);
        const [list] = await tx.insert(s.packingLists).values({
          orderId: sh, invoiceNo: 'HY-2026-1187', invoiceDate: ago(3), shipper: 'Foshan Hongye Furniture Co., Ltd.', consignee: 'مؤسسة الأفق للتجارة', consigneeVat: '310456789000003',
          totalCartons, totalCbm: totalCbm.toFixed(3), totalKg: totalKg.toFixed(2), updatedAt: ago(2),
        }).returning({ id: s.packingLists.id });
        for (const [i, r] of rows.entries()) {
          const [c] = await tx.insert(s.packingCartons).values({
            packingListId: list.id, position: i, cartons: r.cartons, grossKg: r.grossKg.toFixed(2), lCm: r.l.toFixed(1), wCm: r.w.toFixed(1), hCm: r.h.toFixed(1),
          }).returning({ id: s.packingCartons.id });
          await tx.insert(s.packingItems).values(r.items.map((it) => ({ cartonId: c.id, name: it.name, hsCode: it.hs, qty: it.qty, unitPriceCny: it.price })));
        }
      }
    }
  });
}
