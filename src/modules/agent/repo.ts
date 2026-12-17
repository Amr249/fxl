import 'server-only';
import { and, asc, count, desc, eq, gte, sql } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import type { Draft } from './draft';
import { costUsd } from './model';

const { agentChats: chats, agentMessages: msgs } = s;

/** Messages a customer may send the agent per Saudi day, and the most the agent may cost the company per month (USD). */
export const DAILY_LIMIT = Number(process.env.AGENT_DAILY_LIMIT) || 400;
export const MONTHLY_BUDGET = Number(process.env.AGENT_MONTHLY_USD) || 100;

const ksaDayStart = () => {
  const d = new Date(Date.now() + 3 * 3_600_000);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - 3 * 3_600_000);
};
const monthStart = () => { const d = new Date(); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)); };

/** Where staff open a conversation: the staff address in production, this address on staging. */
export const staffLink = (req: Request, chatId: string) =>
  `${process.env.STAFF_HOST ? `https://${process.env.STAFF_HOST}` : new URL(req.url).origin}/ar/staff/agent-chats/${chatId}`;

export type AgentUi = {
  choices?: string[];
  upload?: string[];
  products?: { slug: string; name: string; summary: string; image: string | null; category: string }[];
  confirm?: { label: string; value: string }[];
  /** The upload buttons add files straight to this existing request (not to the one being prepared). */
  uploadOrder?: { id: string; orderNo: string };
  /** A quote answer waiting for the customer's press (app/api/agent/quote). */
  quote?: QuoteCard;
};
export type QuoteCard = {
  orderId: string; orderNo: string; quoteId: number; total: number; currency: string; validUntil: string | null;
  decision: 'accept' | 'reject'; reason?: string; details?: string;
};
export type ChatRow = typeof chats.$inferSelect;
export type Usage = { inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number };

/** Every customer-side query is tied to the customer: nobody reads another customer's conversation. */
export const agentRepo = {
  async chats(customerId: string) {
    const db = await getDb();
    return db.select({ id: chats.id, title: chats.title, status: chats.status, updatedAt: chats.updatedAt }).from(chats)
      .where(eq(chats.customerId, customerId)).orderBy(desc(chats.updatedAt)).limit(50);
  },
  async chat(customerId: string, id: string): Promise<ChatRow | null> {
    const db = await getDb();
    const [c] = await db.select().from(chats).where(and(eq(chats.id, id), eq(chats.customerId, customerId))).limit(1);
    return c ?? null;
  },
  async create(customerId: string, title: string) {
    const db = await getDb();
    const [c] = await db.insert(chats).values({ customerId, title, draft: { key: crypto.randomUUID() } }).returning();
    return c;
  },
  async update(id: string, v: Partial<Pick<ChatRow, 'status' | 'draft' | 'ui' | 'orderId' | 'ticketId' | 'title'>>) {
    const db = await getDb();
    await db.update(chats).set({ ...v, updatedAt: new Date() }).where(eq(chats.id, id));
  },
  async setDraft(id: string, draft: Draft) { await agentRepo.update(id, { draft: draft as Record<string, unknown> }); },
  async setUi(id: string, ui: AgentUi) { await agentRepo.update(id, { ui: ui as Record<string, unknown> }); },
  /** The whole conversation as the model saw it (oldest first). */
  async history(chatId: string) {
    const db = await getDb();
    return db.select({ id: msgs.id, role: msgs.role, content: msgs.content, text: msgs.text, createdAt: msgs.createdAt }).from(msgs)
      .where(eq(msgs.chatId, chatId)).orderBy(asc(msgs.id)).limit(400);
  },
  /** blocked = a customer message stopped by the check, guard = the assistant's fixed reply to it; neither reaches the model. */
  async add(chatId: string, role: 'user' | 'assistant' | 'note' | 'blocked' | 'guard', content: unknown, text: string, extra: Partial<Usage> & { model?: string | null } = {}) {
    const db = await getDb();
    await db.insert(msgs).values({ chatId, role, content, text, model: extra.model ?? null, inputTokens: extra.inputTokens ?? 0, outputTokens: extra.outputTokens ?? 0, cacheReadTokens: extra.cacheReadTokens ?? 0, cacheWriteTokens: extra.cacheWriteTokens ?? 0 });
    await db.update(chats).set({ updatedAt: new Date() }).where(eq(chats.id, chatId));
  },
  async askedToday(customerId: string) {
    const db = await getDb();
    const [r] = await db.select({ n: count() }).from(msgs).innerJoin(chats, eq(chats.id, msgs.chatId))
      .where(and(eq(chats.customerId, customerId), eq(msgs.role, 'user'), sql`${msgs.text} <> ''`, gte(msgs.createdAt, ksaDayStart())));
    return r.n;
  },
  /** What the agent has cost this calendar month (UTC), in USD. */
  async spentThisMonth() {
    const db = await getDb();
    const [r] = await db.select({
      inputTokens: sql<number>`coalesce(sum(${msgs.inputTokens}), 0)::int`, outputTokens: sql<number>`coalesce(sum(${msgs.outputTokens}), 0)::int`,
      cacheReadTokens: sql<number>`coalesce(sum(${msgs.cacheReadTokens}), 0)::int`, cacheWriteTokens: sql<number>`coalesce(sum(${msgs.cacheWriteTokens}), 0)::int`,
    }).from(msgs).where(gte(msgs.createdAt, monthStart()));
    return costUsd(r);
  },
  async addGap(chatId: string, question: string) {
    const db = await getDb();
    await db.insert(s.agentGaps).values({ chatId, question: question.slice(0, 1000) });
  },
};
