import 'server-only';
import { eq } from 'drizzle-orm';
import { getDb, schema } from '@/db';

const { customers, crmEvents } = schema;
type Tx = Parameters<Parameters<Awaited<ReturnType<typeof getDb>>['transaction']>[0]>[0];
export type CrmEventKind = 'stage' | 'serious' | 'follow_up' | 'assigned' | 'created';

/** One line in the CRM event log. Call it inside the transaction that made the change. */
export async function logCrm(tx: Tx, e: { customerId: string; staffId?: string | null; kind: CrmEventKind; value?: string | null }) {
  await tx.insert(crmEvents).values({ customerId: e.customerId, staffId: e.staffId ?? null, kind: e.kind, value: e.value ?? null });
}

// A stage set by the system never pulls a customer back: quote_sent applies before a quote was sent, confirmed always.
const BEFORE: Record<'replied' | 'quote_sent' | 'confirmed', string[]> = {
  replied: ['new'],
  quote_sent: ['new', 'replied', 'not_serious'],
  confirmed: ['new', 'replied', 'quote_sent', 'follow_up', 'not_serious'],
};

/**
 * Moves the customer's stage when something happens in the system (a reply, a quote sent, a quote accepted).
 * `staffId` is the sales employee who caused it; a customer with no owner becomes theirs when `claim` is set.
 */
export async function autoStage(tx: Tx, customerId: string, to: 'replied' | 'quote_sent' | 'confirmed', by?: { staffId?: string | null; claim?: boolean }) {
  const [c] = await tx.select({ stage: customers.stage, ownerId: customers.ownerId }).from(customers).where(eq(customers.id, customerId)).limit(1);
  if (!c) return;
  const set: Partial<typeof customers.$inferInsert> = {};
  if (BEFORE[to].includes(c.stage)) set.stage = to;
  if (!c.ownerId && by?.claim && by.staffId) set.ownerId = by.staffId;
  if (!Object.keys(set).length) return;
  await tx.update(customers).set(set).where(eq(customers.id, customerId));
  if (set.stage) await logCrm(tx, { customerId, staffId: by?.staffId ?? c.ownerId, kind: 'stage', value: to });
  if (set.ownerId) await logCrm(tx, { customerId, staffId: by?.staffId, kind: 'assigned', value: set.ownerId });
}
