import 'server-only';
import { eq, inArray } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';

export const simpleRepo = {
  /** The order row fields the details card needs. The caller has checked access. */
  async order(id: string) {
    const db = await getDb();
    const [r] = await db.select({ id: s.orders.id, type: s.orders.type, notes: s.orders.notes, details: s.orders.details }).from(s.orders).where(eq(s.orders.id, id)).limit(1);
    return r ?? null;
  },
  /** Names of the referenced cities and ports. */
  async names(cityIds: number[], portIds: number[]) {
    const db = await getDb();
    const [c, p] = await Promise.all([
      cityIds.length ? db.select({ id: s.cities.id, nameAr: s.cities.nameAr, nameEn: s.cities.nameEn }).from(s.cities).where(inArray(s.cities.id, cityIds)) : [],
      portIds.length ? db.select({ id: s.ports.id, nameAr: s.ports.nameAr, nameEn: s.ports.nameEn, code: s.ports.code }).from(s.ports).where(inArray(s.ports.id, portIds)) : [],
    ]);
    return { cities: new Map(c.map((r) => [r.id, r])), ports: new Map(p.map((r) => [r.id, r])) };
  },
};
