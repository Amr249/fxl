import { inArray } from 'drizzle-orm';
import type { PgliteDatabase } from 'drizzle-orm/pglite';
import * as s from '@/db/schema';
import type { CarDetails, SourcingDetails } from './schema';

// Development only: one sourcing request awaiting pricing and one car import draft for the demo customer.
// Idempotent (skips orders that already exist). Not wired yet; the lead calls it from demo-seed.ts.
type Db = PgliteDatabase<typeof s>;
const day = 86_400_000;
const ago = (d: number) => new Date(Date.now() - d * day);

export async function seedSimpleDemo(db: Db, ctx: { customerId: string; orderIds: Record<string, string> }) {
  const nos = ['SO-2611-1012', 'CA-2611-1013'];
  const found = await db.select({ orderNo: s.orders.orderNo }).from(s.orders).where(inArray(s.orders.orderNo, nos));
  const has = new Set(found.map((r) => r.orderNo));
  const cities = await db.select().from(s.cities);
  const ports = await db.select().from(s.ports);
  const city = (en: string) => cities.find((c) => c.nameEn === en)?.id;
  const port = (code: string) => ports.find((p) => p.code === code)?.id;

  const sourcing: SourcingDetails = {
    productName: 'كراسي مكتب دوّارة بشبك', specs: 'ظهر شبك أسود، قاعدة ألمنيوم، مسند رأس قابل للتعديل، يتحمل 120 كغ.',
    qty: 300, unit: 'piece', targetPrice: 28, currency: 'USD', manufacturing: 'custom', customisation: 'شعار الشركة على الظهر وكرتون مطبوع.',
    certificates: 'SASO / SABER', links: ['https://detail.1688.com/offer/000000000000.html'], samples: 'yes',
    destCountry: 'SA', destCityId: city('Riyadh'), neededBy: ago(-45).toISOString().slice(0, 10),
  };
  const car: CarDetails = {
    condition: 'new', make: 'BYD', model: 'Song Plus', year: new Date().getUTCFullYear(), qty: 2, vin: undefined,
    purchase: 'fxl', sellerName: undefined, sellerContact: undefined, shipMethod: 'roro', destCountry: 'SA', portId: port('SAJED'),
    customs: 'yes', budget: 60000, currency: 'USD',
  };

  await db.transaction(async (tx) => {
    const add = async (no: string, type: string, status: string, d: number, details: unknown, notes?: string) => {
      const submitted = status !== 'draft';
      const [o] = await tx.insert(s.orders).values({
        orderNo: no, customerId: ctx.customerId, type, status, details, notes: notes ?? null, prohibitedAck: submitted,
        submittedAt: submitted ? ago(d) : null, createdAt: ago(d), updatedAt: ago(d),
      }).returning({ id: s.orders.id });
      await tx.insert(s.orderStatusHistory).values([
        { orderId: o.id, fromStatus: null, toStatus: 'draft', actor: 'customer', actorId: ctx.customerId, createdAt: ago(d) },
        ...(submitted ? [{ orderId: o.id, fromStatus: 'draft', toStatus: status, actor: 'customer', actorId: ctx.customerId, createdAt: ago(d) }] : []),
      ]);
      ctx.orderIds[no] = o.id;
    };
    if (!has.has('SO-2611-1012')) await add('SO-2611-1012', 'sourcing', 'awaiting_pricing', 2, sourcing, 'نفضّل مصانع في فوشان.');
    if (!has.has('CA-2611-1013')) await add('CA-2611-1013', 'car', 'draft', 1, car);
  });
}
