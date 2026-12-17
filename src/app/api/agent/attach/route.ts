import { and, eq, isNull } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getDb, schema as s } from '@/db';
import { UPLOAD_KINDS, type Draft, type UploadKind } from '@/modules/agent/draft';
import { agentRepo } from '@/modules/agent/repo';
import { currentCustomer } from '@/modules/auth/session';

// A file the customer uploaded in the chat (POST /api/files first) is added to the request being prepared.
// Only the customer's own file, not yet part of a request. The chat then tells the agent with an "[upload]" message.
export async function POST(req: Request) {
  const me = await currentCustomer();
  if (!me) return NextResponse.json({ error: 'auth' }, { status: 401 });
  const b = (await req.json().catch(() => null)) as { chatId?: unknown; kind?: unknown; fileId?: unknown } | null;
  const auto = b?.kind === 'auto'; // the clip button: several files of any kind, sorted when the assistant reads them
  const kind = (UPLOAD_KINDS as readonly string[]).includes(String(b?.kind)) ? (String(b?.kind) as UploadKind) : null;
  const ok = (v: unknown) => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v);
  if ((!kind && !auto) || !ok(b?.chatId) || !ok(b?.fileId)) return NextResponse.json({ error: 'invalid' }, { status: 400 });
  const chat = await agentRepo.chat(me.id, b!.chatId as string);
  if (!chat || (chat.orderId && !auto)) return NextResponse.json({ error: 'invalid' }, { status: 400 });
  const db = await getDb();
  const [f] = await db.select({ id: s.files.id, name: s.files.name }).from(s.files)
    .where(and(eq(s.files.id, b!.fileId as string), eq(s.files.customerId, me.id), isNull(s.files.orderId), isNull(s.files.deletedAt))).limit(1);
  if (!f) return NextResponse.json({ error: 'invalid' }, { status: 400 });
  const d = chat.draft as Draft;
  if (auto) {
    await agentRepo.setDraft(chat.id, { ...d, inbox: [...(d.inbox ?? []).filter((x) => x.id !== f.id), { id: f.id, name: f.name }].slice(-10) });
    return NextResponse.json({ ok: true, name: f.name });
  }
  const files = { ...(d.files ?? {}) };
  files[kind!] = [...(files[kind!] ?? []).filter((x) => x.id !== f.id), { id: f.id, name: f.name }].slice(-5);
  await agentRepo.setDraft(chat.id, { ...d, files });
  return NextResponse.json({ ok: true, name: f.name });
}
