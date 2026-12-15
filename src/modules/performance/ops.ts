import 'server-only';
import { and, asc, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import { ksaDay } from '@/modules/crm/dates';
import { SHIPMENT_STAGES, stageIndex } from '@/modules/shipments/stages';
import { periodRange, type Range } from './period';

const { auditLog, containerEvents: ce, containers, staffUsers, warehouseConsolidations: wc, warehouseReceipts: wr } = s;

/** The operations indicators of one employee. No money here: operations never see amounts. */
export type OpsKpi = {
  received: number; prepared: number; consolidated: number;
  corrected: number; // of `received`
  containers: number; onTime: number; // onTime of `containers`
};
export const OPS_COUNTS = ['received', 'prepared', 'consolidated'] as const;
const emptyOps = (): OpsKpi => ({ received: 0, prepared: 0, consolidated: 0, corrected: 0, containers: 0, onTime: 0 });

/** Share in %, whole number; null when there is nothing to measure. */
export const pct = (part: number, of: number) => (of ? Math.round((part / of) * 100) : null);
export const errorRate = (k: OpsKpi) => pct(k.corrected, k.received);
export const onTimeRate = (k: OpsKpi) => pct(k.onTime, k.containers);

/**
 * Data error: a receipt whose recorded data had to be corrected later, by anyone. The audit log shows a correction as
 *  - 'warehouse.condition' that changed the condition (a note alone does not count), or
 *  - 'warehouse.for_order' that moved the receipt off an order it was linked to (it was booked on the wrong order), or
 *  - a second 'warehouse.lines' save (the first one is the item count itself, a later one rewrites it).
 * Cartons, weight and volume cannot be edited after recording, so they never show up here.
 */
const corrected = sql`(exists (
  select 1 from ${auditLog} where ${auditLog.entity} = 'warehouse_receipt' and ${auditLog.entityId} = ${wr.id}::text and (
    (${auditLog.action} = 'warehouse.condition' and ${auditLog.diff}->>'from' is distinct from ${auditLog.diff}->>'to')
    or (${auditLog.action} = 'warehouse.for_order' and ${auditLog.diff}->>'from' is not null and ${auditLog.diff}->>'from' is distinct from ${auditLog.diff}->>'to')
  )
) or (
  select count(*) from ${auditLog} where ${auditLog.entity} = 'warehouse_receipt' and ${auditLog.entityId} = ${wr.id}::text and ${auditLog.action} = 'warehouse.lines'
) > 1)`;

// Left China = in transit or any later stage.
const DEPARTED = SHIPMENT_STAGES.slice(stageIndex('in_transit')) as unknown as string[];
const departed = inArray(containers.status, DEPARTED);
// The Saudi day the container first left China: its first status update to a departed stage (else the departure date on its card).
const leftOn = sql`coalesce((((
  select min(${ce.createdAt}) from ${ce} where ${ce.containerId} = ${containers.id} and ${inArray(ce.stage, DEPARTED)}
) at time zone 'UTC') + interval '3 hours')::date, ${containers.departureOn})`;

const opsRepo = {
  /** Active operations employees. */
  async staff() {
    const db = await getDb();
    return db.select({ id: staffUsers.id, name: staffUsers.name }).from(staffUsers)
      .where(and(eq(staffUsers.role, 'ops'), eq(staffUsers.status, 'active'))).orderBy(asc(staffUsers.name));
  },
  /** Goods received = receipts the employee recorded in the period; `corrected` = those of them corrected afterwards. */
  async received(r: Range, ids: string[]) {
    const db = await getDb();
    return db.select({ staffId: wr.createdBy, n: sql<number>`count(*)::int`, corrected: sql<number>`(count(*) filter (where ${corrected}))::int` }).from(wr)
      .where(and(inArray(wr.createdBy, ids), gte(wr.createdAt, r.from), lt(wr.createdAt, r.to))).groupBy(wr.createdBy);
  },
  /** Goods prepared = receipts the employee marked ready to ship in the period (and that are still marked ready). */
  async prepared(r: Range, ids: string[]) {
    const db = await getDb();
    return db.select({ staffId: wr.readyBy, n: sql<number>`count(*)::int` }).from(wr)
      .where(and(inArray(wr.readyBy, ids), gte(wr.readyAt, r.from), lt(wr.readyAt, r.to))).groupBy(wr.readyBy);
  },
  /** Consolidated = consolidation batches the employee made in the period (a dissolved batch is deleted, so it is not counted). */
  async consolidated(r: Range, ids: string[]) {
    const db = await getDb();
    return db.select({ staffId: wc.createdBy, n: sql<number>`count(*)::int` }).from(wc)
      .where(and(inArray(wc.createdBy, ids), gte(wc.createdAt, r.from), lt(wc.createdAt, r.to))).groupBy(wc.createdBy);
  },
  /**
   * Container preparation on time. Measured: the containers the employee created whose preparation deadline (a Saudi
   * day) falls in the period and whose result is known: the container has left China, or the deadline has passed.
   * On time: it has left China and first left on or before the deadline day. A container still in China with a
   * deadline of today or later is not measured yet.
   */
  async containers(r: Range, ids: string[]) {
    const db = await getDb();
    const today = ksaDay(new Date());
    return db.select({
      staffId: containers.createdBy,
      n: sql<number>`(count(*) filter (where ${departed} or ${containers.prepDeadlineOn} < ${today}))::int`,
      onTime: sql<number>`(count(*) filter (where ${departed} and ${leftOn} <= ${containers.prepDeadlineOn}))::int`,
    }).from(containers)
      .where(and(inArray(containers.createdBy, ids), gte(containers.prepDeadlineOn, ksaDay(r.from)), lt(containers.prepDeadlineOn, ksaDay(r.to))))
      .groupBy(containers.createdBy);
  },
};

/** The indicators of each given employee for the period: four grouped queries, whatever the number of employees. */
export async function opsKpisFor(staffIds: string[], r: Range): Promise<Map<string, OpsKpi>> {
  const out = new Map(staffIds.map((id) => [id, emptyOps()]));
  if (!staffIds.length) return out;
  const [received, prepared, consolidated, cont] = await Promise.all([
    opsRepo.received(r, staffIds), opsRepo.prepared(r, staffIds), opsRepo.consolidated(r, staffIds), opsRepo.containers(r, staffIds),
  ]);
  const at = (id: string | null) => (id ? out.get(id) : undefined);
  for (const x of received) { const k = at(x.staffId); if (k) { k.received = x.n; k.corrected = x.corrected; } }
  for (const x of prepared) { const k = at(x.staffId); if (k) k.prepared = x.n; }
  for (const x of consolidated) { const k = at(x.staffId); if (k) k.consolidated = x.n; }
  for (const x of cont) { const k = at(x.staffId); if (k) { k.containers = x.n; k.onTime = x.onTime; } }
  return out;
}

export async function myOpsKpis(staffId: string, r: Range) {
  return (await opsKpisFor([staffId], r)).get(staffId)!;
}
export const todayOpsKpis = (staffId: string) => myOpsKpis(staffId, periodRange('today'));

/** One row per active operations employee, and the total of the team. */
export async function opsTeam(r: Range) {
  const staff = await opsRepo.staff();
  const kpis = await opsKpisFor(staff.map((u) => u.id), r);
  const rows = staff.map((u) => ({ id: u.id, name: u.name, kpi: kpis.get(u.id)! }));
  const total = emptyOps();
  for (const x of rows) for (const f of Object.keys(total) as (keyof OpsKpi)[]) total[f] += x.kpi[f];
  return { rows, total };
}
