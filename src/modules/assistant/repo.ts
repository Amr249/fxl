import 'server-only';
import { and, asc, count, desc, eq, gte } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';

const { assistantChats: chats, assistantMessages: msgs } = s;

export const DAILY_LIMIT = Number(process.env.ASSISTANT_DAILY_LIMIT) || 60; // questions per employee per Saudi day

/** Start of the current Saudi day (UTC+3) as a UTC date. */
const ksaDayStart = () => {
  const d = new Date(Date.now() + 3 * 3_600_000);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - 3 * 3_600_000);
};

/** Every query is tied to the employee: nobody reads another employee's conversations. */
export const assistantRepo = {
  async chats(staffId: string) {
    const db = await getDb();
    return db.select({ id: chats.id, title: chats.title, updatedAt: chats.updatedAt }).from(chats)
      .where(eq(chats.staffId, staffId)).orderBy(desc(chats.updatedAt)).limit(100);
  },
  async chat(staffId: string, id: string) {
    const db = await getDb();
    const [c] = await db.select({ id: chats.id }).from(chats).where(and(eq(chats.id, id), eq(chats.staffId, staffId))).limit(1);
    return c ?? null;
  },
  /** Oldest first. `last` keeps only the newest N (what the model is given). */
  async messages(chatId: string, last?: number) {
    const db = await getDb();
    const rows = await db.select({ role: msgs.role, content: msgs.content }).from(msgs)
      .where(eq(msgs.chatId, chatId)).orderBy(last ? desc(msgs.createdAt) : asc(msgs.createdAt)).limit(last ?? 400);
    return last ? rows.reverse() : rows;
  },
  async askedToday(staffId: string) {
    const db = await getDb();
    const [r] = await db.select({ n: count() }).from(msgs).where(and(eq(msgs.staffId, staffId), eq(msgs.role, 'user'), gte(msgs.createdAt, ksaDayStart())));
    return r.n;
  },
  async createChat(staffId: string, title: string) {
    const db = await getDb();
    const [c] = await db.insert(chats).values({ staffId, title }).returning({ id: chats.id });
    return c.id;
  },
  async add(chatId: string, staffId: string, role: 'user' | 'assistant', content: string, model?: string | null) {
    const db = await getDb();
    await db.insert(msgs).values({ chatId, staffId, role, content, model: model ?? null });
    await db.update(chats).set({ updatedAt: new Date() }).where(eq(chats.id, chatId));
  },
};
