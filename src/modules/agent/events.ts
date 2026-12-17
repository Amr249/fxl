import 'server-only';
import { getDb, schema as s } from '@/db';

// Records what happens around the agent's answers (blocked messages, failures, side calls with their tokens) for the
// management dashboard. Never lets a failure here stop an answer.
export type AgentEventKind = 'blocked' | 'error' | 'helper' | 'eval';

export async function logEvent(e: { kind: AgentEventKind; chatId?: string | null; note?: string; model?: string | null; inputTokens?: number; outputTokens?: number }) {
  try {
    const db = await getDb();
    await db.insert(s.agentEvents).values({
      kind: e.kind, chatId: e.chatId ?? null, note: (e.note ?? '').slice(0, 1000), model: e.model ?? null,
      inputTokens: e.inputTokens ?? 0, outputTokens: e.outputTokens ?? 0,
    });
  } catch (err) {
    console.error('[agent event]', err instanceof Error ? err.message : err);
  }
}
