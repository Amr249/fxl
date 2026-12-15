import 'server-only';
import { and, asc, count, desc, eq, gte, inArray, lt, or, type SQL } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import { matches } from '@/lib/search';
import { qWhere } from '@/lib/search-sql';
import { ksaDay } from '@/modules/crm/dates';
import { PRICE_PORTS } from './ports';
import type { TripFilterStatus } from './schema';

const { priceTrips, staffUsers, auditLog } = s;

/** Today as a day in Saudi Arabia: a trip that sailed before it is expired. */
export const pricingToday = () => ksaDay(new Date());
export type TripRow = Awaited<ReturnType<typeof pricingRepo.list>>[number];
export type HistoryRow = Awaited<ReturnType<typeof pricingRepo.history>>[number];

type TripFilter = { q?: string; dest?: string; load?: string; status: TripFilterStatus };
/** The board's filters. `q`: carrier, note, or a port by its code or its name in any language (ports are stored as codes). */
function tripWhere(f: TripFilter, today: string) {
  const codes = f.q ? PRICE_PORTS.filter((p) => matches(f.q, p.code, p.ar, p.zh, p.en)).map((p) => p.code as string) : [];
  return and(
    f.dest ? eq(priceTrips.destPort, f.dest) : undefined, f.load ? eq(priceTrips.loadPort, f.load) : undefined, statusWhere(f.status, today),
    f.q ? or(qWhere(f.q, [priceTrips.carrier, priceTrips.note, priceTrips.destPort, priceTrips.loadPort]), codes.length ? or(inArray(priceTrips.destPort, codes), inArray(priceTrips.loadPort, codes)) : undefined) : undefined,
  );
}

const statusWhere = (status: TripFilterStatus, today: string): SQL | undefined =>
  status === 'available' ? and(eq(priceTrips.hidden, false), gte(priceTrips.departOn, today))
    : status === 'expired' ? and(eq(priceTrips.hidden, false), lt(priceTrips.departOn, today))
      : status === 'hidden' ? eq(priceTrips.hidden, true) : undefined;

export const pricingRepo = {
  /** Trips by sailing date. Filters: destination, loading port (stored values) and status. */
  /** `page` cuts one page of the board; without it every matching trip comes back (the public price list). */
  async list(f: TripFilter, today = pricingToday(), page?: { page: number; size: number }) {
    const db = await getDb();
    return db.select({
      id: priceTrips.id, destPort: priceTrips.destPort, loadPort: priceTrips.loadPort, carrier: priceTrips.carrier, departOn: priceTrips.departOn, arriveOn: priceTrips.arriveOn,
      price20: priceTrips.price20, price20Cur: priceTrips.price20Cur, price40: priceTrips.price40, price40Cur: priceTrips.price40Cur,
      acdFee: priceTrips.acdFee, acdCur: priceTrips.acdCur, truckingFee: priceTrips.truckingFee, truckingCur: priceTrips.truckingCur, portFee: priceTrips.portFee, portCur: priceTrips.portCur,
      hidden: priceTrips.hidden, note: priceTrips.note, updatedAt: priceTrips.updatedAt, updatedByName: staffUsers.name,
    }).from(priceTrips).leftJoin(staffUsers, eq(staffUsers.id, priceTrips.updatedBy))
      .where(tripWhere(f, today))
      .orderBy(asc(priceTrips.departOn), asc(priceTrips.loadPort), asc(priceTrips.carrier), asc(priceTrips.id))
      .limit(page ? page.size : 1000).offset(page ? (page.page - 1) * page.size : 0);
  },
  async trip(id: string) {
    const db = await getDb();
    const [r] = await db.select().from(priceTrips).where(eq(priceTrips.id, id)).limit(1);
    return r ?? null;
  },
  /** How many trips match the board's filters. */
  async count(f: TripFilter, today = pricingToday()) {
    const db = await getDb();
    const [r] = await db.select({ n: count() }).from(priceTrips)
      .where(tripWhere(f, today));
    return r?.n ?? 0;
  },
  /** Every trip's ports, carrier, sailing day and visibility: the tiles, the filter lists and the typing suggestions. */
  async outline() {
    const db = await getDb();
    return db.select({ destPort: priceTrips.destPort, loadPort: priceTrips.loadPort, carrier: priceTrips.carrier, departOn: priceTrips.departOn, hidden: priceTrips.hidden }).from(priceTrips).limit(5000);
  },
  /** The last changes of the board, newest first, from the audit trail. */
  async history(limit = 30) {
    const db = await getDb();
    return db.select({ id: auditLog.id, action: auditLog.action, diff: auditLog.diff, createdAt: auditLog.createdAt, staffName: staffUsers.name, staffRole: staffUsers.role }).from(auditLog)
      .leftJoin(staffUsers, and(eq(auditLog.actorType, 'staff'), eq(staffUsers.id, auditLog.actorId)))
      .where(eq(auditLog.entity, 'price_trip')).orderBy(desc(auditLog.createdAt), desc(auditLog.id)).limit(limit);
  },
};
