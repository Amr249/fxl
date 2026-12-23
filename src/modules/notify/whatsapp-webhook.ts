import { createHmac } from 'node:crypto';
import 'server-only';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { auditLog } from '@/db/schema/support';
import { sameHash, sha256 } from '@/lib/crypto';

const envelope = z.object({
  object: z.literal('whatsapp_business_account'),
  entry: z.array(z.object({
    changes: z.array(z.object({ field: z.string(), value: z.unknown() })),
  })),
});
const item = z.object({
  id: z.string().min(1),
  timestamp: z.string().regex(/^\d{1,13}$/).optional(),
});
const messages = z.object({
  messaging_product: z.literal('whatsapp'),
  metadata: z.object({ phone_number_id: z.string().min(1) }),
  messages: z.array(item.extend({ type: z.string().min(1) })).optional(),
  statuses: z.array(item.extend({ status: z.string().min(1) })).optional(),
});
const types = new Set(['text','image','video','audio','document','sticker','location','contacts','interactive','button','reaction','system','order']);
const statuses = new Set(['sent','delivered','read','failed','deleted']);
type Receipt = { entityId: string; action: string; diff: { timestamp?: string; type?: string } };

// Keep only receipt metadata. Never retain message contents, contact details or raw Meta IDs.
export function parseEvents(payload: unknown, phoneId: string) {
  const receipts = new Map<string, Receipt>();
  for (const entry of envelope.parse(payload).entry) {
    for (const change of entry.changes) {
      if (change.field !== 'messages') continue;
      const data = messages.parse(change.value);
      if (data.metadata.phone_number_id !== phoneId) continue;
      const add = (id: string, action: string, diff: Receipt['diff']) => {
        const entityId = sha256(JSON.stringify([phoneId, id]));
        receipts.set(entityId + action, { entityId, action, diff });
      };
      for (const m of data.messages ?? []) {
        add(m.id, 'whatsapp.inbound', { timestamp: m.timestamp, type: types.has(m.type) ? m.type : 'other' });
      }
      for (const m of data.statuses ?? []) {
        add(m.id, 'whatsapp.' + (statuses.has(m.status) ? m.status : 'unknown'), { timestamp: m.timestamp });
      }
    }
  }
  return [...receipts.values()];
}

type Database = Awaited<ReturnType<typeof import('@/db').getDb>> | import('drizzle-orm/node-postgres').NodePgDatabase;
async function recordEvents(events: Receipt[], db: Database) {

  const a = auditLog;
  await db.transaction(async tx => {
    // Serialize receipt batches across workers so overlapping retries cannot insert twice.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('fxl.whatsapp.receipts'))`);
    for (let i = 0; i < events.length; i += 500) {
      const batch = events.slice(i, i + 500);
      const existing = await tx.select({ id: a.entityId, action: a.action }).from(a)
        .where(and(eq(a.entity, 'whatsapp'), inArray(a.entityId, batch.map(e => e.entityId))));
      const seen = new Set(existing.map(e => e.id + e.action));
      const rows = batch.filter(e => !seen.has(e.entityId + e.action));
      if (rows.length) await tx.insert(a).values(rows.map(e => ({ ...e, actorType: 'system', entity: 'whatsapp' })));
    }
  });
}
const maxBytes = 3 * 1024 * 1024;
const reply = (status: number, body = '') => new Response(body, {
  status,
  headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' },
});

export async function GET(request: Request) {
  const expected = process.env.WHATSAPP_VERIFY_TOKEN;
  if (!expected?.trim()) return reply(503);
  const params = new URL(request.url).searchParams;
  const challenge = params.get('hub.challenge');
  const supplied = params.get('hub.verify_token');
  if (!challenge || params.get('hub.mode') !== 'subscribe' ||
      ['hub.mode', 'hub.challenge', 'hub.verify_token'].some(k => params.getAll(k).length !== 1)) return reply(400);
  if (!supplied || !sameHash(sha256(supplied), sha256(expected))) return reply(403);
  return reply(200, challenge);
}

export async function receive(request: Request, connect: () => Promise<Database>) {
  const secret = process.env.META_APP_SECRET;
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!secret?.trim() || !phoneId?.trim()) return reply(503);
  const signature = /^sha256=([0-9a-f]{64})$/i.exec(request.headers.get('x-hub-signature-256') ?? '');
  if (!signature) return reply(403);
  if (Number(request.headers.get('content-length')) > maxBytes) return reply(413);
  if (!request.body) return reply(400);

  // Verify the exact bytes, including whitespace, before decoding or parsing JSON.
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  const mac = createHmac('sha256', secret);
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return reply(413);
      }
      mac.update(value);
      chunks.push(value);
    }
  } catch {
    return reply(400);
  } finally {
    reader.releaseLock();
  }
  if (!sameHash(mac.digest('hex'), signature[1])) return reply(403);

  let events;
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks));
    events = parseEvents(JSON.parse(text), phoneId);
  } catch {
    return reply(400);
  }
  try {
    if (events.length) await recordEvents(events, await connect());
  } catch {
    // Ask Meta to retry. Avoid logging signed payloads, query strings or database errors.
    return reply(503);
  }
  return reply(200, 'EVENT_RECEIVED');
}

