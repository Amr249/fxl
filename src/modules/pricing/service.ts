import 'server-only';
import { and, eq, gte, inArray } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import { err, ok, type Result } from '@/lib/result';
import { audit } from '@/modules/notify';
import { FlowError, type Tx } from '@/modules/quotes/service';
import { MONEY_FIELDS } from './parse';
import { pricingToday } from './repo';
import type { TripValues } from './schema';

const { priceTrips } = s;
type Me = { id: string };
type Trip = typeof priceTrips.$inferSelect;

async function run<T>(fn: (tx: Tx) => Promise<T>): Promise<Result<T>> {
  const db = await getDb();
  try {
    return ok(await db.transaction(fn));
  } catch (e) {
    if (e instanceof FlowError) return err(e.code);
    console.error('[pricing]', e);
    return err('generic');
  }
}

// What the history shows. An amount and its currency are one value ("6700.00 USD"), so a currency change reads as a price change.
/** Enough of a trip to name it in the history, also after it is deleted. */
const label = (t: Pick<Trip, 'destPort' | 'loadPort' | 'carrier' | 'departOn'>) => ({ destPort: t.destPort, loadPort: t.loadPort, carrier: t.carrier, departOn: t.departOn });
const flat = (t: TripValues | Trip): Record<string, string | null> => ({
  destPort: t.destPort, loadPort: t.loadPort, carrier: t.carrier, departOn: t.departOn, arriveOn: t.arriveOn ?? null,
  ...Object.fromEntries(MONEY_FIELDS.map(([f, c]) => [f, t[f] == null ? null : `${Number(t[f]).toFixed(2)} ${t[c]}`])),
  note: t.note ?? null,
});
const stamp = (me: Me) => ({ updatedAt: new Date(), updatedBy: me.id });
const log = (tx: Tx, me: Me, action: string, entityId: string, diff: unknown) => audit(tx, { actorType: 'staff', actorId: me.id, action: `price_trip.${action}`, entity: 'price_trip', entityId, diff });

export const createTrip = (me: Me, v: TripValues) => run(async (tx) => {
  const [row] = await tx.insert(priceTrips).values({ ...v, ...stamp(me) }).returning({ id: priceTrips.id });
  await log(tx, me, 'create', row.id, { trip: label(v), values: flat(v) });
  return row;
});

/** Direct edit of one row. The audit row carries only the fields that changed: { field: [old, new] }. */
export const updateTrip = (me: Me, id: string, v: TripValues) => run(async (tx) => {
  const [old] = await tx.select().from(priceTrips).where(eq(priceTrips.id, id)).for('update');
  if (!old) throw new FlowError('notFound');
  const a = flat(old), b = flat(v);
  const changes = Object.fromEntries(Object.keys(b).filter((k) => a[k] !== b[k]).map((k) => [k, [a[k], b[k]]]));
  if (!Object.keys(changes).length) return { changed: 0 };
  await tx.update(priceTrips).set({ ...v, ...stamp(me) }).where(eq(priceTrips.id, id));
  await log(tx, me, 'update', id, { trip: label(old), changes });
  return { changed: Object.keys(changes).length };
});

export const setTripHidden = (me: Me, id: string, hidden: boolean) => run(async (tx) => {
  const [old] = await tx.select().from(priceTrips).where(eq(priceTrips.id, id)).for('update');
  if (!old) throw new FlowError('notFound');
  if (old.hidden === hidden) return null;
  await tx.update(priceTrips).set({ hidden, ...stamp(me) }).where(eq(priceTrips.id, id));
  await log(tx, me, hidden ? 'hide' : 'show', id, { trip: label(old) });
  return null;
});

export const deleteTrip = (me: Me, id: string) => run(async (tx) => {
  const [old] = await tx.delete(priceTrips).where(eq(priceTrips.id, id)).returning();
  if (!old) throw new FlowError('notFound');
  await log(tx, me, 'delete', id, { trip: label(old), values: flat(old) });
  return null;
});

/**
 * Publishes the rows of a price sheet in one transaction. `replace` first hides every trip that is still available
 * (not hidden, sailing today or later) for the destinations present in the file; `add` only inserts.
 * One audit row per inserted trip and per hidden trip would flood the history, so the import writes a single row
 * that lists what was added and what was hidden.
 */
export const importTrips = (me: Me, rows: TripValues[], mode: 'add' | 'replace') => run(async (tx) => {
  let hidden: Trip[] = [];
  if (mode === 'replace') {
    const dests = [...new Set(rows.map((r) => r.destPort))];
    hidden = await tx.update(priceTrips).set({ hidden: true, ...stamp(me) })
      .where(and(eq(priceTrips.hidden, false), gte(priceTrips.departOn, pricingToday()), inArray(priceTrips.destPort, dests))).returning();
  }
  const added = await tx.insert(priceTrips).values(rows.map((r) => ({ ...r, ...stamp(me) }))).returning({ id: priceTrips.id });
  await log(tx, me, 'import', added[0].id, { mode, added: rows.length, hidden: hidden.length, trips: rows.map((r) => ({ ...label(r), price20: flat(r).price20, price40: flat(r).price40 })), hiddenTrips: hidden.map((h) => ({ id: h.id, ...label(h) })) });
  return { added: added.length, hidden: hidden.length };
});
