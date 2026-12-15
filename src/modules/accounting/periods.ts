import 'server-only';
import { eq } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';

type Db = Awaited<ReturnType<typeof getDb>>;
type Conn = Db | Parameters<Parameters<Db['transaction']>[0]>[0];

/** True when the month of this day (YYYY-MM-DD) was closed by the accountant: nothing dated in it may be added or changed. */
export async function isClosed(day: string, db?: Conn): Promise<boolean> {
  const d = db ?? (await getDb());
  const [row] = await d.select({ month: s.finPeriods.month }).from(s.finPeriods).where(eq(s.finPeriods.month, day.slice(0, 7))).limit(1);
  return !!row;
}

/** All closed months (YYYY-MM), for code that checks many days at once. */
export async function closedMonths(db?: Conn): Promise<Set<string>> {
  const d = db ?? (await getDb());
  const rows = await d.select({ month: s.finPeriods.month }).from(s.finPeriods);
  return new Set(rows.map((r) => r.month));
}
