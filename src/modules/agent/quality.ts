import 'server-only';
import { and, count, desc, eq, gte, isNotNull, sql } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import { costUsd, sideCostUsd } from './model';
import { MONTHLY_BUDGET } from './repo';

// The figures of the management dashboard (staff/agent-chats/quality): cost and use of the customer assistant, the
// messages the safety check stopped, failures, and the last automatic test.

const ksaDay = (d = new Date()) => { const k = new Date(d.getTime() + 3 * 3_600_000); return new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate()) - 3 * 3_600_000); };
const monthStart = () => { const d = new Date(); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)); };
const tok = (m: typeof s.agentMessages) => ({
  inputTokens: sql<number>`coalesce(sum(${m.inputTokens}), 0)::int`, outputTokens: sql<number>`coalesce(sum(${m.outputTokens}), 0)::int`,
  cacheReadTokens: sql<number>`coalesce(sum(${m.cacheReadTokens}), 0)::int`, cacheWriteTokens: sql<number>`coalesce(sum(${m.cacheWriteTokens}), 0)::int`,
});

export async function agentQuality() {
  const db = await getDb();
  const m = s.agentMessages, e = s.agentEvents, c = s.agentChats;
  const today = ksaDay(), month = monthStart(), since = new Date(today.getTime() - 13 * 86_400_000);
  const typed = and(eq(m.role, 'user'), sql`${m.text} <> ''`);
  const kaDay = sql<string>`to_char(${m.createdAt} at time zone 'Asia/Riyadh', 'YYYY-MM-DD')`;
  const evDay = sql<string>`to_char(${e.createdAt} at time zone 'Asia/Riyadh', 'YYYY-MM-DD')`;

  const [mainMonth, mainToday, sideMonth, sideToday, msgsMonth, msgsToday, chatsMonth, sentMonth, handedMonth, kinds, daysMain, daysSide, daysMsgs, top, blocked, errors, lastEval] = await Promise.all([
    db.select(tok(m)).from(m).where(gte(m.createdAt, month)),
    db.select(tok(m)).from(m).where(gte(m.createdAt, today)),
    db.select({ model: e.model, i: sql<number>`sum(${e.inputTokens})::int`, o: sql<number>`sum(${e.outputTokens})::int` }).from(e).where(and(eq(e.kind, 'helper'), gte(e.createdAt, month))).groupBy(e.model),
    db.select({ model: e.model, i: sql<number>`sum(${e.inputTokens})::int`, o: sql<number>`sum(${e.outputTokens})::int` }).from(e).where(and(eq(e.kind, 'helper'), gte(e.createdAt, today))).groupBy(e.model),
    db.select({ n: count() }).from(m).where(and(typed, gte(m.createdAt, month))),
    db.select({ n: count() }).from(m).where(and(typed, gte(m.createdAt, today))),
    db.select({ n: count() }).from(c).where(gte(c.createdAt, month)),
    db.select({ n: count() }).from(c).where(and(isNotNull(c.orderId), gte(c.updatedAt, month))),
    db.select({ n: count() }).from(c).where(and(isNotNull(c.ticketId), gte(c.updatedAt, month))),
    db.select({ kind: e.kind, n: count() }).from(e).where(gte(e.createdAt, month)).groupBy(e.kind),
    db.select({ day: kaDay, ...tok(m) }).from(m).where(gte(m.createdAt, since)).groupBy(kaDay),
    db.select({ day: evDay, model: e.model, i: sql<number>`sum(${e.inputTokens})::int`, o: sql<number>`sum(${e.outputTokens})::int` }).from(e).where(and(eq(e.kind, 'helper'), gte(e.createdAt, since))).groupBy(evDay, e.model),
    db.select({ day: kaDay, n: count() }).from(m).where(and(typed, gte(m.createdAt, since))).groupBy(kaDay),
    db.select({ name: s.customers.fullName, code: s.customers.accountCode, chats: sql<number>`count(distinct ${c.id})::int`, ...tok(m) })
      .from(m).innerJoin(c, eq(c.id, m.chatId)).innerJoin(s.customers, eq(s.customers.id, c.customerId))
      .where(gte(m.createdAt, month)).groupBy(s.customers.id, s.customers.fullName, s.customers.accountCode),
    db.select({ id: e.id, chatId: e.chatId, note: e.note, at: e.createdAt }).from(e).where(eq(e.kind, 'blocked')).orderBy(desc(e.createdAt)).limit(10),
    db.select({ id: e.id, chatId: e.chatId, note: e.note, at: e.createdAt }).from(e).where(eq(e.kind, 'error')).orderBy(desc(e.createdAt)).limit(10),
    db.select({ note: e.note, at: e.createdAt }).from(e).where(eq(e.kind, 'eval')).orderBy(desc(e.createdAt)).limit(1),
  ]);
  const side = (rows: { model: string | null; i: number; o: number }[]) => rows.reduce((a, r) => a + sideCostUsd(r.model, r.i ?? 0, r.o ?? 0), 0);
  const kind = (k: string) => kinds.find((x) => x.kind === k)?.n ?? 0;
  const days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(today.getTime() + 3 * 3_600_000 - i * 86_400_000).toISOString().slice(0, 10);
    const main = daysMain.find((x) => x.day === d);
    return { day: d, messages: daysMsgs.find((x) => x.day === d)?.n ?? 0, cost: (main ? costUsd(main) : 0) + side(daysSide.filter((x) => x.day === d)) };
  });
  const monthSide = side(sideMonth);
  const monthCost = costUsd(mainMonth[0]) + monthSide;
  return {
    today: { cost: costUsd(mainToday[0]) + side(sideToday), messages: msgsToday[0].n },
    month: { cost: monthCost, side: monthSide, budget: MONTHLY_BUDGET, messages: msgsMonth[0].n, chats: chatsMonth[0].n, sent: sentMonth[0].n, handed: handedMonth[0].n, blocked: kind('blocked'), errors: kind('error') },
    days,
    top: top.map((x) => ({ name: x.name, code: x.code, chats: x.chats, cost: costUsd(x) })).sort((a, b) => b.cost - a.cost).slice(0, 20),
    blocked, errors, lastEval: lastEval[0] ?? null,
  };
}
