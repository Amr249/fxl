import 'server-only';
import { and, desc, eq, sql } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import { costUsd } from './model';

// What staff see of the customer agent: every conversation, one conversation in full, and the questions it could not answer.
const { agentChats: c, agentMessages: m, agentGaps: g, customers: cu } = s;

export const agentStaff = {
  async chats() {
    const db = await getDb();
    return db.select({
      id: c.id, title: c.title, status: c.status, updatedAt: c.updatedAt, orderId: c.orderId, ticketId: c.ticketId,
      customer: cu.fullName, accountCode: cu.accountCode, orderNo: s.orders.orderNo,
      messages: sql<number>`(select count(*)::int from ${m} where ${m.chatId} = ${c.id} and ${m.role} = 'user' and ${m.text} <> '')`,
    }).from(c).innerJoin(cu, eq(cu.id, c.customerId)).leftJoin(s.orders, eq(s.orders.id, c.orderId)).orderBy(desc(c.updatedAt)).limit(2000);
  },
  async chat(id: string) {
    const db = await getDb();
    const [r] = await db.select({ chat: c, customer: cu.fullName, accountCode: cu.accountCode, customerId: cu.id, orderNo: s.orders.orderNo, ticketNo: s.tickets.ticketNo })
      .from(c).innerJoin(cu, eq(cu.id, c.customerId)).leftJoin(s.orders, eq(s.orders.id, c.orderId)).leftJoin(s.tickets, eq(s.tickets.id, c.ticketId))
      .where(eq(c.id, id)).limit(1);
    if (!r) return null;
    const rows = await db.select().from(m).where(eq(m.chatId, id)).orderBy(m.id).limit(400);
    const cost = costUsd(rows.reduce((a, x) => ({ inputTokens: a.inputTokens + x.inputTokens, outputTokens: a.outputTokens + x.outputTokens, cacheReadTokens: a.cacheReadTokens + x.cacheReadTokens, cacheWriteTokens: a.cacheWriteTokens + x.cacheWriteTokens }), { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 }));
    // what the assistant looked up, in order: shows staff why it answered as it did
    const steps = rows.map((x) => {
      const blocks = Array.isArray(x.content) ? (x.content as { type?: string; name?: string; input?: unknown }[]) : [];
      return { id: x.id, role: x.role, text: x.text, at: x.createdAt, tools: blocks.filter((b) => b.type === 'tool_use').map((b) => `${b.name}(${JSON.stringify(b.input ?? {}).slice(0, 160)})`) };
    }).filter((x) => x.text.trim() || x.tools.length);
    return { ...r, steps, cost };
  },
  async gaps(open = true) {
    const db = await getDb();
    return db.select({ id: g.id, question: g.question, status: g.status, createdAt: g.createdAt, chatId: g.chatId }).from(g)
      .where(open ? eq(g.status, 'open') : undefined).orderBy(desc(g.id)).limit(1000);
  },
  async closeGap(id: number) {
    const db = await getDb();
    await db.update(g).set({ status: 'done' }).where(and(eq(g.id, id), eq(g.status, 'open')));
  },
};
