import 'server-only';
import { asc, eq } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import { audit } from '@/modules/notify';

const { assistantArticles: a, staffUsers: u } = s;
export type ArticleValues = { title: string; body: string; active: boolean; audience?: 'staff' | 'both' };

/** Every article, by title. There are a few dozen at most. */
export async function listArticles() {
  const db = await getDb();
  return db.select({ id: a.id, title: a.title, body: a.body, active: a.active, audience: a.audience, updatedAt: a.updatedAt, updatedBy: u.name }).from(a).leftJoin(u, eq(u.id, a.updatedBy)).orderBy(asc(a.title)).limit(500);
}
export async function getArticle(id: string) {
  const db = await getDb();
  const [r] = await db.select().from(a).where(eq(a.id, id)).limit(1);
  return r ?? null;
}
/** Titles of the active ones, for the assistant's instructions. Never stops a question: no articles if they cannot be read. */
export async function articleTitles(): Promise<string[]> {
  try {
    const db = await getDb();
    return (await db.select({ title: a.title }).from(a).where(eq(a.active, true)).orderBy(asc(a.title)).limit(100)).map((r) => r.title);
  } catch (e) {
    console.error('[assistant] articles', e);
    return [];
  }
}
export async function saveArticle(me: { id: string }, id: string | null, v: ArticleValues): Promise<string | null> {
  const db = await getDb();
  return db.transaction(async (tx) => {
    const row = { ...v, updatedBy: me.id, updatedAt: new Date() };
    const [r] = id ? await tx.update(a).set(row).where(eq(a.id, id)).returning({ id: a.id }) : await tx.insert(a).values(row).returning({ id: a.id });
    if (!r) return null;
    await audit(tx, { actorType: 'staff', actorId: me.id, action: id ? 'article.update' : 'article.create', entity: 'article', entityId: r.id, diff: { name: v.title } });
    return r.id;
  });
}
export async function deleteArticle(me: { id: string }, id: string): Promise<boolean> {
  const db = await getDb();
  return db.transaction(async (tx) => {
    const [r] = await tx.delete(a).where(eq(a.id, id)).returning({ title: a.title });
    if (!r) return false;
    await audit(tx, { actorType: 'staff', actorId: me.id, action: 'article.delete', entity: 'article', entityId: id, diff: { name: r.title } });
    return true;
  });
}
